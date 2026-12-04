# Design

## Context

See proposal.md for why. The ESP32-C3 has one I2S controller. Firmware already installs it in `setup` as speaker TX: `I2S.setPins(GP2, GP3, GP4)` and `I2S.begin` at `SAMPLE_RATE` 22050, 16-bit, stereo (`src/main.cpp`, `I2SClass I2S` in `src/audio/audio.cpp`). Extension port J4 pins 9 and 11 are those same BCLK and LRC nets. The Arduino `I2SClass` in use is TX. Play holds `apiBusy` and pumps samples from `PlaySession::onPcm` (`src/http/play_handlers.cpp`) and the serial play loop; both already call `pushButtonPoll()` per chunk, and `onPcm` writes the speaker **before** that poll. The event hub is one `WebSocketsServer` on port 81 that accepts `/events` and sends JSON text only (`src/events/hub.cpp`). Serial stream kinds today are play data, credit, end, and error (`packages/tiny-engineer-cli/src/robot/serial/protocol.js`). Daemon IPC subscriptions are UTF-8 lines on `serial.events` and `serial.logs`.

Specs: `specs/mic/spec.md`, `specs/cli-record/spec.md`, `specs/serial-protocol/spec.md`.

## Goals / Non-Goals

**Goals:**

- Microphone code lives under `src/extensions/mic/`. Core grows a narrow I2S lease and a play-abort check, not an extension framework.
- Speaker format while the extension is idle stays the current `begin` call.
- PCM and `mic.down` / `mic.up` leave on the paths the specs name.

**Non-Goals:**

- Full-duplex, a second sample rate, or a settings field for rate or slot width.
- Gesture events, an HTTP body upload of audio, or PCM on `/events`.
- Speech-to-text, host AEC, or resuming a clip cut off by push-to-talk.
- Refactoring `wav_stream` into a generic audio engine.

## Decisions

### 1. Half-duplex by reinstalling the one controller

Push-to-talk stops the Arduino TX driver and installs an ESP-IDF RX channel on `I2S_NUM_0`. Release does the reverse and calls one speaker restore function that is the current `setPins` + `begin` moved out of `setup` (same arguments). Only one driver is installed at a time.

Mic RX, only while held: 22050 Hz, stereo clocks, **32-bit slots**, data width 16-bit in the high half of the slot, mono from the selected channel (SEL wired to ground, left). BCLK is 1.4112 MHz. GP4 (amp DIN) is driven low for the hold so the amplifier data pin does not float. Clocks stay on GP2/GP3.

Alternative considered: full-duplex with shared clocks and digital silence on the amp. Rejected. The product rule is one owner, and separate formats are the reason to switch rather than share a slot layout with WAV playback.

### 2. Extension boundary

| Piece | Where |
| --- | --- |
| Button, debounce, RX task, ring, sequence numbers | `src/extensions/mic/` |
| `/mic` binary send | extension, called from the hub path hook |
| Serial uplink frame | extension calls one new `serial` try-send |
| Speaker restore, "who owns I2S", play abort flag | `src/audio/` and the two play pumps |
| `mic`, `mic_data_pin`, `mic_ptt_pin` | existing settings / NVS checklist. NVS keys `ext_mic`, `ext_mic_sd`, `ext_mic_ptt`. Serial `settings.get` / `settings.set` carry the same three fields so USB-only can enable the extension |
| Claims | `pinClaimMic` writes both pins, id `mic` |

`main` only calls `micApplyFromSettings()` and `micPoll()`, same pattern as push-button. `micPoll()` also runs at the **start** of each play chunk, before any speaker write, so a press preempts that chunk.

No function-pointer bus. The next extension that needs I2S can reuse the same lease; this change does not build that for anyone else.

### 3. Preempt, then busy

`micPoll` on a new stable press sets a play-abort flag and stops WAV playback. It does **not** take `apiBusy` while a play still holds it. The play pump sees the flag, stops writing, releases busy, and completes with `preempted` (HTTP 409 `{"ok":false,"error":"preempted"}`, serial error `preempted`). Then `micPoll` takes busy, installs RX, publishes `mic.down`, and captures. A press with no play skips straight to the take.

Busy held for the whole capture makes the existing Actions rule skip sound clips ("skip when `/play` holds the speaker"). Anim Actions still run; `wavStreamStart` no-ops while the lease is Mic, so motion can change and the speaker stays quiet. A new play sees busy and returns the existing busy error. Release restores speaker mode, publishes `mic.up`, and drops busy. The cut clip is not restarted.

### 4. Capture task and sinks

An extension task blocks on I2S RX so OLED time in `loop` cannot overflow the microphone DMA. It writes 441-sample chunks (last chunk of a hold may be short) with a capture sequence into a ring. `micPoll` drains the ring without blocking: each chunk is offered to `/mic` and to serial. A sink that cannot take it drops that copy; the sequence is not renumbered. WebSocket clients that connected late are not backfilled.

Debounce is a stable level in the extension, not the push-button gesture FSM. Enable-while-held arms on the next press, matching the spec.

### 5. Port 81 path hook, not a second server

`WebSocketsServer` already binds port 81. A second listener on that port will fail. The hub gains a path check: `/events` stays the JSON broadcaster and still refuses to send binary; `/mic` handshakes with the same token rule and the mic extension sends binary frames. Client data on `/mic` is ignored. The socket exists only while the HTTP server is up (`eventsHubBegin` / `eventsHubEnd`).

Binary layout, both transports: `uint16` LE sequence, then `s16le` samples.

### 6. Serial kind

Add stream kind **5** (`Mic`) beside data/credit/end/error. Payload is the binary chunk, no COBS-level Base64 (COBS framing only). No credit. `SerialRobotClient` ignores kind 5 in the play credit waiter and hands it to a mic handler. Device send is try-enqueue; failure drops the frame and returns. Maximum chunk on the wire is 2 + 882 bytes, inside `kSerialMaxPayload` (2048).

### 7. CLI

`record` mirrors `watch` for transport, https rejection, token redaction, and daemon lifetime (release and yield leave it up; disable and uninstall end it).

- HTTP: `ws://<host>:81/mic` plus the existing `/events` socket for `mic.down` / `mic.up`.
- Serial: daemon channel `serial.audio`. The link fans out chunks; IPC `data` is base64 of the binary frame. `record` does not open the tty. `serial.events` stays text, so `watch` is unchanged.
- Shared sink (`src/audio/wav-sink.js`): WAV at 22050 Hz mono s16le for a file path; raw s16le for `-`. Diagnostics on stderr. Create the file on the first sample. Patch RIFF sizes on `--once`, SIGINT, and link drop. Sequence restart or `mic.down` starts a hold; gaps inside a hold become 441-sample silence. `--once` exits after `mic.up`.

### 8. UI and docs

Extensions page only, gated like push-button. Copy says Extension port, 3.3 V, SEL to ground, fixed BCLK/LRC, the two chosen GPIOs. API reference lists the three settings fields. No new REST route, so the route table does not grow. `docs/api.md`, `docs/settings.md`, and `docs/serial.md` follow the settings and serial behavior. Pinout keeps J4 as the board name; user-facing text does not.

## Risks / Trade-offs

- [Arduino `I2S.end` and an IDF channel on the same controller disagree] → Install one driver only; restore through the single speaker `begin`. If `end` does not release the controller, do the speaker side with the same IDF driver and keep `writeMonoToSpeaker` as the only WAV entry. Do not leave both installed.
- [Format switch clicks the amplifier] → Accepted. GP4 held low during the hold limits hash, not the edge click.
- [Press during `POST /play` is invisible if the pump writes first] → `micPoll` and the abort check run before `writeMonoToSpeaker` and before the serial play write.
- [409 can be sent only when the HTTP body handler finishes] → Speaker silence is immediate; the status line is `preempted` when that play completes. Busy is released before capture so a second client is busy against the mic, not against a zombie play.
- [RX task vs Wi-Fi memory] → One ring of a few 20 ms chunks. Drop on the sink, not in the task, unless the ring itself is full; then drop the oldest captured chunk and keep its sequence unused so the host still sees a gap.
- [Extension cable at 1.4 MHz] → Short desk lead is the supported wiring. No long-cable equalizer in this change.
- [Actions `anim` during a hold starts a mode whose clip is skipped] → Motion runs, audio does not. Document on the Extensions page that speaker clips wait until release.

## Migration Plan

Additive settings, default off. No NVS migration. Devices that never enable `mic` keep today's I2S `begin`. Rollback is a firmware revert; stored `ext_mic*` keys are ignored by older firmware. No HTTP route removal.

## Open Questions

None. Debounce time and ring depth can match the push-button's stable-edge behavior without a spec change, as long as one press produces one `mic.down` and bounce does not.
