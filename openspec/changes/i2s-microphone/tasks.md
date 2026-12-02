# Tasks

## 1. Settings and pin claims

- [x] 1.1 Add `mic`, `mic_data_pin`, and `mic_ptt_pin` through the settings checklist (defaults false / 6 / 7, NVS `ext_mic`, `ext_mic_sd`, `ext_mic_ptt`, allowlist 6/7/20/21, reject equal pins) and verify `pio test -e native` covers defaults, reject, and factory-reset values in `test/test_settings_validate`.
- [x] 1.2 Expose the three fields on `GET`/`POST /settings` and on serial `settings.get` / `settings.set`, including pin-conflict 400 with nothing saved, and verify a native or serial test rejects pin 8, equal pins, and a clash with an enabled push-button pin.
- [x] 1.3 Add `pinClaimMic` (both pins, id `mic`) and verify `test/test_pin_claims` shows a conflict message naming `mic` and the other extension. Run `pio test -e native`.

## 2. I2S lease and play preempt

- [x] 2.1 Move the existing speaker `I2S.setPins` + `begin` into one restore function used by `setup`, and add a Speaker/Mic lease that blocks speaker writes while Mic owns the controller. Verify a native test of the lease: Mic rejects a speaker write, restore returns Speaker, and the restore arguments match today's 22050 Hz 16-bit stereo begin.
- [x] 2.2 Call `micPoll` and the abort check before speaker writes in HTTP `PlaySession::onPcm` and the serial play pump. A press must stop the clip, release busy, and complete with `preempted` (HTTP 409 `{"ok":false,"error":"preempted"}`, serial error `preempted`) without resuming the clip. Verify a play-path test or native fake of the pump.

## 3. Microphone extension

- [x] 3.1 Add `src/extensions/mic/` button logic (active-low, internal pull-up, one `mic.down` / `mic.up`, no gesture events, ignore a hold that was already down at enable) and verify a native test for press, bounce, and enable-while-held.
- [x] 3.2 Add the RX task, 441-sample chunking, sequence from 0 per hold, and per-sink drop that does not renumber. Verify a native test for chunk size, the short final chunk, and a dropped sequence gap.
- [x] 3.3 On press, after play releases busy, take the lease, hold GP4 low, install I2S RX at 22050 Hz with 32-bit slots, and publish `mic.down` before PCM. On release, stop RX, restore the speaker, publish `mic.up`, and drop busy. While held, new play returns busy and animation audio does not start. Verify `pio run` succeeds and a host-free test covers the busy/silent rules that do not need the codec.
- [x] 3.4 Route WebSocket path `/mic` on the existing port 81 server (token rules of `/events`, binary sequence + s16le, ignore client data, no PCM on `/events`) and add serial stream kind 5 with try-send drop. Verify a protocol test that kind 5 does not complete a play credit wait, and that a `/events` frame stays JSON.

## 4. Web UI and docs

- [x] 4.1 Add the Extensions-page microphone section (gated like push-button, Extension port wording, 3.3 V, SEL to ground, fixed clocks, both pin selectors) and keep it off the Config page. Verify `npm run lint --prefix ui` and `npm test --prefix ui`.
- [x] 4.2 Document the settings fields, preempted play, `/mic`, and serial kind in `docs/api.md`, `docs/settings.md`, `docs/serial.md`, and `ui/src/views/ApiReference.tsx`. Update `README.md` and `docs/hardware/testing.md` only if those pages list settings or routes. Verify the API page param list matches `docs/api.md`.

## 5. CLI record

- [x] 5.1 Add daemon channel `serial.audio` (base64 of the binary chunk on the existing JSON IPC) and leave `serial.events` text-only. Verify a daemon test that `watch` still prints JSON and a subscriber receives the decoded chunk without opening the tty.
- [x] 5.2 Add `tiny-engineer record` (transport order as `watch`, `ws://host:81/mic` plus events, reject `https:`, token not printed, stderr diagnostics). Verify CLI tests for missing path, https rejection, and serial-through-daemon.
- [x] 5.3 Add the WAV/raw sink: create the file on the first sample, 22050 Hz mono s16le, patch sizes on SIGINT, `--once`, and link drop; `-` is raw PCM; gaps in one hold are 441-sample silence; a new hold is not a gap. Verify unit tests for those cases and `npm test --prefix packages/tiny-engineer-cli`.

## 6. Integration

- [x] 6.1 Run `pio run`, `pio test -e native`, `npm test --prefix packages/tiny-engineer-cli`, `npm run lint --prefix ui`, and `npm test --prefix ui`, and fix failures from this change.

## Workflow follow-up

- Archive the change after review with `/opsx-archive`.
- On hardware: confirm the speaker is silent during a hold, a following play still sounds normal, and `record take.wav` produces a playable 22050 Hz mono file. Do not flash unless asked.
