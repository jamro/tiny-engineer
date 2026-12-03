# Tasks

## 1. Package

- [x] 1.1 Add `examples/gpt-live-mic-extension/package.json` with `"private": true`, `"type": "module"`, `engines.node` `>=18`, and dependency `ws` only. Verify `npm install` in that directory succeeds and the file has no `publishConfig`.

## 2. Resample

- [x] 2.1 Add `src/resample.js`: linear interpolation at 147/160 both ways, phase kept across calls. Verify `node --test` covers 147 samples at 22050 Hz becoming 160 at 24000 Hz, and 160 samples at 24000 Hz becoming 147 at 22050 Hz.

## 3. Microphone frames

- [x] 3.1 Add `src/mic.js` to parse a `/mic` frame (`uint16` LE sequence plus s16le samples), insert 441 silent samples at 22050 Hz for each missing sequence inside a hold, and treat a sequence less than or equal to the previous one as a new hold. Verify a test that feeds sequence 0 then sequence 2 observes the silence between them and does not treat that gap as a new hold.

## 4. Play body

- [x] 4.1 Add `src/play.js` to `POST /play` with `Transfer-Encoding: chunked`, no `Content-Length`, a 44-byte WAV header (16-bit mono PCM, 22050 Hz, `data` size `0xFFFFFFFF`), and a terminating chunk on finish. Send `Authorization: Bearer` when a token is given. Verify a local stub records the header before PCM, the chunked framing, the bearer header, and the zero-size chunk at finish.

## 5. Turn loop

- [x] 5.1 Add `src/turn.js` for LISTEN and TAIL. On `mic.down`, unmute and forward resampled audio as chunks arrive. On `mic.up`, append about 400 ms of 24 kHz silence, then mute. Do not open play in these states. Verify tests: a chunk is handed to the live input before `mic.up`, and `mic.up` is followed by the silence tail and then mute.

- [x] 5.2 Add SPEAK to `src/turn.js`. Open play on the first reply sample only when the button is up. Write later samples as they arrive. After 1 second without a reply sample, finish the play body. A later sample opens a new play. On `mic.down` during play, stop writing and treat HTTP 409 `preempted` as success, then stream the new hold. Do not append played samples to live input. A second hold must not send a second session start. Verify tests for each of those cases against a fake play request and a fake live session.

## 6. Live session

- [x] 6.1 Add `src/live.js` for `wss://api.openai.com/v1/live/sessions`: `session.start` with model `gpt-live-1.1`, PCM at 24000 Hz, and voice `marin`, then `session.input_audio.append`, mute, and unmute. Decode `session.output_audio.delta` to PCM. Verify a fake WebSocket test that `session.start` is the first sent event and that a delta becomes PCM bytes.

## 7. Process entry

- [x] 7.1 Add `src/main.js` to read `TINY_ENGINEER_URL`, `TINY_ENGINEER_TOKEN`, and `OPENAI_API_KEY`, and to wire mic, turn, live, and play. A missing URL or key, or an `https:` URL, exits non-zero before any socket. Print neither secret. Verify tests for the missing key, the `https:` URL, and that stdout and stderr do not contain the token or the key.

- [x] 7.2 On SIGINT, close the live session and any open play and exit 0. If the live socket closes by itself, end play and exit non-zero. Verify both cases with the fake sockets from 7.1.

- [x] 7.3 Add `README.md`: enable the `mic` extension, set the three environment variables, run `node src/main.js`, hold the button to talk, press again to interrupt. State the 4-client cap on port 81 and that this program is not part of `tiny-engineer` and does not use the host daemon. Verify the file contains those steps and does not instruct the reader to call the daemon.

## 8. Suite

- [x] 8.1 Run `npm test` in `examples/gpt-live-mic-extension` and confirm every test from groups 2–7 passes. Confirm `git diff` does not touch `packages/tiny-engineer-cli`, `src/`, or `include/`.

## Workflow follow-up

- Implement with `/opsx-apply` after this plan is accepted.
- Archive the change after the example matches the spec and the suite is green.
