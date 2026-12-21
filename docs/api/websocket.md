# WebSocket API

Part of the [API index](../api.md). Sockets listen on **port 81** while the HTTP server is running (STA Wi-Fi or setup AP). USB-only mode does not listen. The device has **no TLS** on this port.

## Outbound events

The default build does not emit events. The WebSocket and serial paths stay up so an extension or a mod can publish. Built-in producers are the push-button extension (`push_button`) and the microphone extension (`mic`), each off until enabled. Mods such as the [bell button](../../mods/bell_button/README.md) use the push-button extension.

Producers publish a versioned JSON envelope to `/events` clients and as one serial `Evt` frame. REST stays inbound-only. Client payloads on `/events` are ignored. There is no replay of past events. Microphone PCM is binary on `/mic` only, never on `/events`. Speaker PCM from the host is binary on `/play`.

```json
{"v":1,"type":"button.down","source":"push-button","ms":123456}
```

| Field | Meaning |
| --- | --- |
| `v` | Envelope version; currently **1** |
| `type` | Event name (e.g. `button.down`, `button.up`, `button.click`) |
| `source` | Producer id (e.g. `push-button`) |
| `ms` | `millis()` since boot |

Push-button producer (`source` `push-button`) publishes:

| `type` | When |
| --- | --- |
| `button.down` / `button.up` | Immediate on debounced press / release |
| `button.click` | **350 ms** after a short release if no second press in that window |
| `button.double_click` | Second short press whose down falls within 350 ms of the first short up (no `button.click` for that pair) |
| `button.long_click` | Still held after **800 ms**; later release is `button.up` only (no click / double_click) |

Microphone producer (`source` `mic`) publishes only:

| `type` | When |
| --- | --- |
| `mic.down` / `mic.up` | Debounced press / release. No click, double-click, or long-click |

PCM for that hold is a separate binary stream (below), not a JSON event.

### WebSocket `ws://<host>:81/events`

Starts and stops with the HTTP server (Wi‑Fi or setup AP). USB-only mode does not listen. Cap is **6** clients. The device has **no TLS** on port 81 — use `ws://` from an `http:` robot base URL only. `tiny-engineer watch` rejects `https:` bases (no `wss://` and no plain `ws://` fallback).

When an access token is set, append `?token=<access_token>` (same secret as Bearer). When no token is configured, connect without a query. The device does not log the token. Setting or rotating a non-empty `access_token` disconnects current WebSocket subscribers; they must reconnect with the new `?token=…`. Clearing the token does not disconnect.

```bash
websocat "ws://tiny-engineer.local:81/events"
# with auth:
websocat "ws://tiny-engineer.local:81/events?token=YOUR_TOKEN"
```

The same JSON is a serial `Evt` frame. Framing and drop behavior: [Serial `Evt` frames](serial.md#serial-evt-frames).

### WebSocket `ws://<host>:81/mic`

Same port, token rule, and lifetime as `/events`. USB-only mode does not listen. Binary frames are `uint16` little-endian sequence, then signed 16-bit little-endian mono samples at 22050 Hz. Sequence starts at 0 on each press. Client payloads are ignored. `tiny-engineer record <file>` writes a WAV from this socket plus `mic.down` / `mic.up` on `/events`. `https:` bases are rejected.

```bash
websocat -b "ws://tiny-engineer.local:81/mic"
```

Serial carries the same chunk as stream kind **5** (no credit). A full transmit buffer drops that copy.

### WebSocket `ws://<host>:81/play`

Same port, token rule, lifetime, and client cap as `/events`. USB-only mode does not listen. The device does not log the token.

A clip starts with one JSON text frame. `name` is `talking` (the default when it is omitted), `typing`, `reading`, `thinking`, `waiting`, or `none`. An unknown name, or a pose that has its own sound, answers `{"ok":false,"error":"name must be talking, typing, reading, thinking, waiting or none"}` and does not move the robot. Binary frames before that text frame are ignored.

Later frames are raw PCM: 22050 Hz, mono, signed 16-bit little-endian. Not a WAV. The device plays them as they arrive. One binary frame must be at most 15 KiB; a larger frame drops the socket. The device holds 8192 samples (about 370 ms). Send only a little ahead of playback, or the clip stops with `{"ok":false,"error":"bad audio"}`. An odd number of bytes stops the clip with that same error.

`{"end":true}` finishes samples already accepted, restores the pose, and answers `{"ok":true,"played_ms":N}`. The socket stays open, so a later name frame can start another clip. Closing the socket mid-clip stops the speaker and does not resume the clip.

The clip uses the same busy lock as `POST /play` and serial play. A second clip, or a new clip while the microphone button is held, answers `{"ok":false,"error":"busy"}` and writes no samples. A press during the clip answers `{"ok":false,"error":"preempted"}`, releases the lock, and does not resume. No further frame for 30 seconds answers `{"ok":false,"error":"stream stalled"}` and releases the lock. Status frames are JSON text. The device sends no binary frames on `/play`.

`talking` drives motion from the PCM energy, the same way `POST /play` does. The pose starts when the first PCM frame is played, not when the name is rejected.

HTTP keeps answering during a socket clip. `GET /health` and the panel do not wait for that clip to end. `POST /play` of a whole file still holds its own HTTP connection until the file ends.

```bash
websocat "ws://tiny-engineer.local:81/play"
# with auth:
websocat "ws://tiny-engineer.local:81/play?token=YOUR_TOKEN"
```

### Play cut off by push-to-talk

A press during `POST /play` stops the speaker immediately. The play response is **409** `{"ok":false,"error":"preempted"}`. A press during a `/play` socket clip sends `{"ok":false,"error":"preempted"}` on that socket. The cut clip does not resume. A new play while the button is held is **503** `busy` on HTTP, or `{"ok":false,"error":"busy"}` on the socket. `GET /health` still answers once an HTTP play handler has returned, and it answers during a socket clip without waiting for the clip to end.
