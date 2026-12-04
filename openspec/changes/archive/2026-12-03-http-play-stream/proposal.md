# Proposal

## Why

`POST /play` already plays WAV bytes as they arrive, but the HTTP server reads the body only up to `Content-Length`. A generator that does not know the clip length (live speech, a streamed encoder) must buffer the whole utterance before the speaker can start. The parser already accepts a `data` chunk of unknown length. The missing piece is an HTTP body whose end is the end of the stream, not a size declared up front.

## What Changes

- `POST /play` and `POST /play/{name}` accept `Transfer-Encoding: chunked` with no `Content-Length`. PCM is written to the speaker as HTTP chunks arrive. The clip ends when the client sends the terminating chunk.
- The WAV contract stays 16-bit mono PCM at 22050 Hz. A streamed body uses a `data` chunk length of `0` or `0xFFFFFFFF`.
- A request that still sends `Content-Length` keeps today's path: the server reads exactly that many bytes, and `tiny-engineer play <file>` does not change.
- A chunked body that stalls past the play-body idle limit ends the clip. Other HTTP routes keep their existing read timeout.
- Push-to-talk, the busy lock, animation names, and error statuses stay as they are for a body that is still arriving.

No **BREAKING** route, query param, or `Content-Length` behavior. No serial-play change. No microphone, CLI, or OpenAI work in this change.

## Capabilities

### New Capabilities

- `http-play`: HTTP playback of a 22050 Hz WAV on `POST /play`, including a chunked body whose length is not known until the client finishes.

### Modified Capabilities

## Impact

- **Firmware**: `POST /play` body handling in `src/http/play_handlers.cpp`. The Arduino `WebServer` raw loop ignores chunked requests, so this route reads chunked framing from the current client when `Content-Length` is absent. Collect `Transfer-Encoding` on the HTTP server. The existing WAV parser and play session stay the playback path.
- **Docs**: `docs/api.md` and the web UI API page (`ui/src/views/ApiReference.tsx`) describe the chunked body. README does not list play body parameters.
- **Tests**: native coverage for chunked-frame decoding. `pio run` after the firmware change.
