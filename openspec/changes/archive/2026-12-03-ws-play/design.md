# Design

## Context

See proposal.md for why. `POST /play` reads the body inside `server.handleClient()` and does not return until the clip ends. Port 81 already runs `WebSocketsServer` in `eventsHubPoll()`, which `loop()` calls after `handleClient()`. Roles today are `/events` and `/mic`. `WEBSOCKETS_SERVER_CLIENT_MAX` and `kMaxClients` are both 4. Speaker writes, the busy lock, talking motion, and push-to-talk preempt already live on the HTTP play path (`apiBusy`, `writeMonoToSpeaker`, `audioMotionFeed`, `micPoll`).

## Goals / Non-Goals

**Goals:**

- A `/play` role whose speaker work yields back to `loop()` so the next `handleClient()` can run.
- One clip at a time, same lock and preempt as HTTP and serial play.
- The live example keeps its turn state machine and only changes the play transport.

**Non-Goals:**

- Replacing `WebServer` with an async HTTP server.
- Moving `tiny-engineer play <file>` or serial play onto the socket.
- Full duplex. One I2S owner stays as it is.

## Decisions

### 1. Raw PCM on a new role

The first client text frame is JSON `{"name":"talking"}` (`name` optional). Later frames are raw s16le mono 22050, not a WAV container. An `{"end":true}` text frame finishes the clip. Status back to the client is JSON text.

`/events` stays outbound-only. `/mic` still ignores client payloads. A new `WsRole::Play` matches the mic role instead of mixing PCM into the event socket.

Alternative: reuse `WavStreamParser` on the socket. Rejected. The example already has PCM, and a header does not make the HTTP server free.

Alternative: accept PCM on `/events`. Rejected. That socket's contract is that client payloads do not change robot state.

### 2. Queue the frame, play a short slice each loop

The WebSocket callback only copies PCM into a fixed queue. `eventsHubPoll()` writes a bounded slice (about 512 samples, the same order as the HTTP chunk buffer) through the existing speaker and motion path, then returns. `loop()` can call `handleClient()` before the next slice. Preempt, the 30 s stall, and disconnect are checked on that poll, not inside a blocking read.

The name frame takes the busy lock only after the name is accepted. The pose starts on the first PCM slice, matching HTTP play. `talking` calls `audioMotionFeed`. End, drop, stall, odd length, and preempt restore the pose the way HTTP play does and release `apiBusy`.

A second `/play` client may stay connected. Its name frame gets `busy` until the lock is free. A held microphone button gets the same answer.

Alternative: write the whole binary frame inside the callback. Rejected. A large frame would stall HTTP the same way a chunked `POST /play` does.

### 3. Client cap is 6

Set `WEBSOCKETS_SERVER_CLIENT_MAX` and `kMaxClients` to 6. The example holds `/events`, `/mic`, and `/play`. A daemon reaction listener holds one more `/events`. Two slots remain.

Alternative: leave the cap at 4. Rejected. The example plus the reaction listener already fills it, so the play socket would be refused.

### 4. Example keeps `write` / `finish`

`turn.js` still opens a play on the first downsampled sample, writes PCM, and finishes after the idle gap. `startPlay` becomes a WebSocket to `ws://<host>:81/play` with the same token query as `/mic`. `write` sends a binary frame. `finish` sends `{"end":true}` and resolves on `{"ok":true}` or on `preempted`. `preempted` stays a success for the turn. Tests inject a fake socket. No OpenAI call and no robot.

The open change `gpt-live-mic-extension` still requires chunked `POST /play`. Update that delta in the same work so the two specs agree. Do not archive it here.

## Risks / Trade-offs

- [Six WebSocket clients on the ESP32-C3] → Raise the cap by two, not higher. If the firmware no longer links or boots, stop and report the heap instead of dropping the socket.
- [One speaker slice still runs inside `loop()`] → Keep the slice near 512 samples so a panel request waits about one slice, not the whole utterance.
- [A dead client holds the lock] → The 30 s stall releases it, same window as chunked HTTP.
- [New example against old firmware] → The hub disconnects an unknown path. The example README states that the socket must exist.
- [File `POST /play` still blocks] → Documented. Out of scope for this change.

## Migration Plan

Ship the firmware socket, the docs, and the example together. No NVS key and no HTTP route change. Rollback is reverting the change. An old example still works against new firmware because `POST /play` remains.

## Open Questions

None. The file-play path staying on HTTP is an assumption recorded in the proposal, not a leftover decision.
