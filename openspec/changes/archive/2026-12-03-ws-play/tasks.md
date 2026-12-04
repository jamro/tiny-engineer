# Tasks

## 1. Play-socket session

- [x] 1.1 Add a clip session the native tests can compile without the WebSocket library. It accepts a name frame, even-length s16le PCM, `{"end":true}`, an odd-length frame, a disconnect, a 30 second stall, busy, and preempt. A missing `name` is `talking`. An unknown name or a pose with its own sound returns the HTTP name error and writes no samples. The pose starts on the first PCM slice. `talking` feeds motion from that PCM. End and drop restore the pose and release the busy lock. Verify `pio test -e native` covers default name, unknown name, binary before a name, two samples played, odd length, clean end with `played_ms`, a second clip on the same session, busy while the lock is held, busy while the button is held, preempt, and stall without sleeping 30 seconds.

## 2. Port 81 role

- [x] 2.1 Add `WsRole::Play` for path `/play` on the existing port 81 server, with the same token check as `/events`. Ignore client payloads on `/events`. On a play client, parse text and binary frames into the session from task 1.1. Copy PCM into a fixed queue in the callback and write about 512 samples per `eventsHubPoll()` through the existing speaker path, checking `playWriteDecision()` so a microphone press preempts the clip. A disconnect mid-clip releases the lock. Set `WEBSOCKETS_SERVER_CLIENT_MAX` and `kMaxClients` to 6. Verify `pio run` succeeds. If the build fails for RAM, stop and report the heap instead of lowering the cap.
- [x] 2.2 Document `ws://<host>:81/play` in `docs/api.md` beside `/mic`: token query, name frame, raw PCM, `end`, text status frames, busy, preempt, stall, and that HTTP keeps answering during the clip. Change the outbound-events sentence that says every WebSocket client payload is ignored so it applies to `/events`. Mention the socket in the `ui/src/views/ApiReference.tsx` sentence that already names port 81. Update `README.md` and `docs/hardware/testing.md` only if those pages list port 81 paths. Verify the UI sentence matches `docs/api.md` and `npm run lint --prefix ui` passes. Do not add an HTTP route to `kRoutes`.

## 3. Live example

- [x] 3.1 Change `examples/gpt-live-mic-extension` so reply audio opens `ws://<host>:81/play` with the same token query as `/mic`, sends `{"name":"talking"}` once, writes raw PCM frames, and sends `{"end":true}` after the idle gap. Treat a `preempted` text frame as a completed turn. Do not open `POST /play`. Keep the turn state machine. Verify `npm test` in that directory passes on a fake socket with no API key and no robot, including a reply that writes PCM and never opens HTTP play.
- [x] 3.2 Update the example `README.md`: reply audio uses `/play`, port 81 accepts 6 clients, and the robot firmware must serve that path. Keep the notes that the program is not part of `tiny-engineer` and does not use the host daemon. Verify the README says those facts and the existing readme test still passes.
- [x] 3.3 Update `openspec/changes/gpt-live-mic-extension/specs/gpt-live-mic-extension/spec.md` so the robot I/O, reply, idle gap, interrupt, and SIGINT requirements describe the play socket instead of chunked `POST /play`. The token goes on the play socket query, not as a Bearer header for that audio. Verify `openspec validate gpt-live-mic-extension --strict --type change --no-interactive` passes. Do not archive that change.

## Workflow follow-up

- Implement with `/opsx-apply`. Do not flash unless asked.
- Archive `ws-play` after the firmware, docs, and example match the specs.
