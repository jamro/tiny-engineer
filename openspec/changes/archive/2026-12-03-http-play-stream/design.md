# Design

## Context

See proposal.md for why. `POST /play` already streams speaker audio from body slices: `handlePlayBody` feeds `WavStreamParser`, and the parser plays 16-bit mono PCM as soon as `fmt ` is valid, including a `data` chunk whose size is `0` or `0xFFFFFFFF` (`src/audio/wav_parser.cpp`). The Arduino `WebServer` raw loop does not do that for an open-ended body. In `Parsing.cpp` it reads until `_clientContentLength` and never looks at `Transfer-Encoding`. `_clientContentLength` is `0` both when the header is absent and when the client sent `Content-Length: 0`. `hasHeader` only sees headers listed in `kCollectHeaders` (`src/http/server.cpp` collects `Authorization` and `Origin`). The play session, busy lock, animation start on the first sample, and push-to-talk preempt in `PlaySession::onPcm` stay as they are. Spec: `specs/http-play/spec.md`.

## Goals / Non-Goals

**Goals:**

- Chunked `POST /play` is decoded on this route and fed to the existing play session.
- The decoder is pure enough for a native test: no Arduino types, arbitrary split points.
- `Content-Length` present, including `0`, still means the library reads exactly that many raw bytes.

**Non-Goals:**

- Patching or vendoring `WebServer`.
- Chunked bodies on any other route.
- Serial play, `/mic`, pumping port 81 during play, the voice CLI, resampling.
- Raising `HTTP_MAX_SEND_WAIT` for ordinary requests.

## Decisions

### 1. Read chunked bytes inside the play handler

On `RAW_START`, headers are already consumed and the body is still on `server.client()`. When `Content-Length` is absent and `Transfer-Encoding` is `chunked`, the handler reads the body there and calls `PlaySession::feed` for each payload slice. `clientContentLength()` is then `0`, so the library's raw loop does not run, and `RAW_END` still calls `PlaySession::end`.

Stream only when `hasHeader("Content-Length")` is false and the collected `Transfer-Encoding` value, trimmed, equals `chunked` ignoring case. Any other transfer encoding with no `Content-Length` is `400` `bad chunked body`, and the handler does not wait on the socket. `Content-Length` present keeps today's path, so a request that sends both headers is not decoded as chunked.

Add `Content-Length` and `Transfer-Encoding` to `kCollectHeaders`. Nothing in `src/` calls `hasHeader` today, so other routes keep their current reads.

Alternative considered: fork `Parsing.cpp` so every raw route understands chunked requests. Rejected. One route needs it, and a framework fork drifts on every Arduino-ESP32 update.

Alternative considered: a WebSocket on port 81. Rejected for this change. The contract is `POST /play` with a WAV body.

### 2. Incremental decoder, separate from the socket

A small reader under `src/http/` takes bytes and reports payload, end, or `bad chunked body`. It accepts a hex chunk size, ignores a chunk extension after `;`, requires CRLF, emits payload without buffering the whole chunk, and after a size of `0` consumes trailer lines until the blank line. Those trailers do not affect playback. The socket loop is the only piece that blocks: set that client's read timeout to **30 seconds** for the chunked read, matching the spec. `read` returning no bytes while `connected()` is still true is `400` `stream stalled`. `connected()` false is the disconnect case: stop the speaker, release busy, do not answer success.

The play handler owns the mapping from those signals onto `PlaySession`. A stall or bad frame is a refusal the session's `respond` sends even when the WAV parser would also fail. Disconnect skips a success body. Push-to-talk still preempts inside `onPcm`. On preempt, or on any end that did not consume through the terminating chunk, stop the client after the response so leftover body bytes are not parsed as the next request.

Cap: none on chunk size. Payload is pulled through the existing read buffer, so a large chunk does not need a matching allocation. A live client sends small chunks.

Alternative considered: `readBytes` of each chunk into one buffer sized from the chunk header. Rejected. A hostile size would allocate before any audio check.

### 3. WAV path stays the parser

No change to `WavStreamParser`. The client sends a normal WAV header with `data` size `0` or `0xFFFFFFFF`, then PCM, then the HTTP chunk `0`. Format errors stay the parser's `415` strings. The first `onPcm` still starts the animation, so a bad header never moves the robot. `played_ms` stays `samplesDelivered * 1000 / SAMPLE_RATE`.

### 4. Tests

Native test for the decoder, same environment as `test/test_wav_parser`: split a two-chunk body on odd boundaries, a chunk extension, trailers, a non-hex size, and a terminating chunk. Add the new `.cpp` to the native `build_src_filter` beside `audio/wav_parser.cpp`. Do not add a device HTTP test. `pio run` covers the firmware compile.

## Risks / Trade-offs

- [Chunked read runs inside `handleClient`, so other HTTP requests and `eventsHubPoll` wait, same as a `Content-Length` play] → Accepted. A long live clip holds the server for the whole clip. Port 81 is not pumped from `tickRobot`.
- [`Content-Length` missing and `Content-Length: 0` both look like length 0] → Gate on `hasHeader("Content-Length")`, which requires collecting that header. Do not use `clientContentLength() == 0` as the stream signal.
- [30 s of silence blocks the HTTP loop] → The limit is per read, not a cap on clip length. A generator must send the next byte within 30 s. Ordinary routes stay at 5 s because the longer timeout is set on this client for this read.
- [Unread body after 409 or 400 desynchronizes a keep-alive connection] → Stop the client when the handler did not read through the terminating chunk.
- [Trailers left on the socket] → The decoder consumes them before reporting end.

## Migration Plan

No NVS keys, no new route, no client change for `Content-Length` uploads. Rollback is a firmware revert. Docs ship in the same change: `docs/api.md` and `ui/src/views/ApiReference.tsx`.

## Open Questions

None.
