# Proposal

## Why

A long `POST /play` holds the only HTTP client until the clip ends, so the web panel and `GET /health` stop answering for the whole utterance. The GPT-Live example opens that request as soon as the model speaks, which freezes the panel for every reply. The microphone socket already streams on port 81 without holding HTTP. Playback of a live stream needs the same shape.

## What Changes

- Add `ws://<host>:81/play` on the existing port 81 server. A text frame names the pose, later binary frames are 22050 Hz mono s16le PCM, and an end frame finishes the clip. The socket uses the same token query as `/events` and `/mic`.
- Socket playback uses the same speaker path, motion-from-energy, and busy lock as `POST /play`. A microphone press preempts it and does not resume the clip. A new clip during a hold or during another play is busy.
- While a socket clip is playing, the HTTP server keeps answering. `GET /health` and the panel do not wait for the clip to end.
- Raise the port 81 client cap so `/events`, `/mic`, `/play`, and one reaction listener can be connected together.
- The example `examples/gpt-live-mic-extension` sends reply audio on this socket and stops opening chunked `POST /play`.
- `POST /play` for a whole file stays, including `tiny-engineer play <file>`. That request still holds HTTP until the file ends. This change does not move file play onto the socket.
- USB-only mode still has no port 81 listener. Serial play is unchanged.

## Capabilities

### New Capabilities

- `ws-play`: stream one speaker clip over WebSocket `/play` without holding the HTTP server, and point the live example at that socket.

### Modified Capabilities

- `mic`: a press preempts an in-progress socket play, and a new socket clip during a hold is busy.
- `outbound-events`: client payloads on `/events` stay ignored. The hub-wide rule must not forbid a `/play` client from changing playback.

## Impact

- Firmware: `src/events/hub.cpp` (new role, higher client cap), a play-socket session beside `src/http/play_handlers.cpp`, shared busy lock and push-to-talk preempt. `pio run` on apply. No flash unless asked.
- Docs: `docs/api.md` next to the `/mic` socket. The web UI API page sentence that already names port 81. No new HTTP route, so `kRoutes` stays as it is.
- Example: `examples/gpt-live-mic-extension` play path and its tests. The still-open change `gpt-live-mic-extension` still requires chunked `POST /play`; this change updates that delta so the two do not contradict.
- CLI file play, the host daemon, and serial play are unchanged.
