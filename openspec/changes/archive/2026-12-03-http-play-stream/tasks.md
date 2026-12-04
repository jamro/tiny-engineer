# Tasks

## 1. Chunked body decoder

- [x] 1.1 Add an incremental HTTP chunked reader under `src/http/` that emits payload slices, ignores a chunk extension after `;`, requires CRLF, consumes trailers after a size of `0`, and rejects a non-hex size as a bad frame. Add its `.cpp` to the native `build_src_filter` beside `audio/wav_parser.cpp`. Verify `pio test -e native` covers a two-chunk body split on odd boundaries, a chunk extension, trailers, a non-hex size, and a terminating chunk.
- [x] 1.2 Add a pure check that selects the stream path only when the `Content-Length` header is absent and `Transfer-Encoding` is exactly `chunked` (trimmed, case-insensitive). Verify a native test that `chunked` with no length streams, `Content-Length: 0` does not, both headers do not, and `gzip` with no length does not.

## 2. Play route

- [x] 2.1 Collect `Content-Length` and `Transfer-Encoding` in `kCollectHeaders` in `src/http/server.cpp`. Verify `pio run` still builds.
- [x] 2.2 On `RAW_START` for `POST /play` and `POST /play/{name}`, when the check from 1.2 says stream, set that client's read timeout to 30 seconds and feed payload slices into the existing `PlaySession`. Map a 30-second gap to **400** `stream stalled`, bad framing to **400** `bad chunked body`, client disconnect to stop-and-release without a success body, and push-to-talk to the existing **409** `preempted`. Stop the client when the read did not reach the terminating chunk. A request with `Content-Length` must stay on the library's exact read. Verify `pio run` succeeds and `pio test -e native` still passes.
- [x] 2.3 Document the chunked body in `docs/api.md` and `ui/src/views/ApiReference.tsx`: `Transfer-Encoding: chunked` without `Content-Length`, WAV `data` size `0` or `0xFFFFFFFF`, 30-second stall, `bad chunked body`, and the unchanged `Content-Length` path. Leave `README.md` and `docs/hardware/testing.md` unless they start stating a body length. Verify the API page text matches `docs/api.md`.

## 3. Integration

- [x] 3.1 Run `pio run` and `pio test -e native` and fix failures from this change.

## Workflow follow-up

- Archive the change after review with `/opsx-archive`.
- On hardware, a chunked `POST /play` should speak before the terminating chunk, and `tiny-engineer play <file.wav>` should sound the same as before. Do not flash unless asked.
