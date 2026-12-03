# Design

## Context

See proposal.md for why this is an example and not a CLI command. The robot side already exists: microphone PCM is 22050 Hz mono s16le in 441-sample chunks on `ws://<host>:81/mic`, with `mic.down` / `mic.up` on `:81/events` (`openspec/specs/mic`). Chunked `POST /play` plays a 22050 Hz WAV as bytes arrive when the `data` chunk size is `0` or `0xFFFFFFFF` (`openspec/specs/http-play`, `src/audio/wav_parser.cpp`). The host daemon is the USB owner. An HTTP command must not go through it (`openspec/specs/cli-host-daemon`). `tiny-engineer` has no `exports` map, and `postPlay` sends a finished buffer with `Content-Length`.

GPT-Live (docs as of this change) is `wss://api.openai.com/v1/live/sessions`. Audio is raw PCM in JSON, one format for input and output. This example uses `{"type":"audio/pcm","rate":24000}`. The session expects a paced stream. `session.input_audio.mute` stops input without cutting speech already being generated. Output arrives as `session.output_audio.delta` with no end event.

## Goals / Non-Goals

**Goals:**

- One private program at `examples/gpt-live-mic-extension/` that meets the delta spec.
- A turn loop a later voice example can copy by replacing the live-session module.
- Tests on fake sockets, run with `node --test` from that directory.

**Non-Goals:**

- A shared `examples/voice/` library or a second provider.
- Publishing the example, adding a CLI command, or importing `packages/tiny-engineer-cli/src`.
- USB serial, the host daemon, firmware, or HTTP route changes.
- Full-duplex talk-over. The board has one I2S controller.

## Decisions

### 1. One folder, live session isolated

```
examples/gpt-live-mic-extension/
  package.json          private, "type": "module", engines node >= 18
  README.md
  src/mic.js            :81/mic + events, gap silence, hold boundaries
  src/resample.js       22050 <-> 24000
  src/play.js           chunked POST /play
  src/turn.js           half-duplex states, no live-protocol knowledge
  src/live.js           GPT-Live WebSocket only
  src/main.js           wires the pieces, reads env
  test/                 node:test, injected sockets
```

`package.json` depends on `ws` only. The OpenAI SDK's live client wants Node 22.6 and a moving import path. Raw WebSocket keeps the example on Node 18 and shows the events a copy would reimplement.

Alternative: shell out to `tiny-engineer record` and `play`. Rejected. `play` is a whole file, and one process must own the mic socket and the play body.

Alternative: extract a voice library now. Rejected. One consumer. The split above is the template. A second provider copies `mic.js`, `play.js`, `resample.js`, and `turn.js` and replaces `live.js`.

### 2. Direct HTTP, never the daemon

`main.js` opens `ws://<host>:81/mic`, `ws://<host>:81/events`, and `POST http://<host>/play`. Token query and Bearer header come from `TINY_ENGINEER_TOKEN`. An `https:` URL exits before connect, same rule as `tiny-engineer record`. No read of `~/.config/tiny-engineer/env`.

`node src/main.js` also reads `examples/gpt-live-mic-extension/.env` (same three keys, dotenv syntax). Process environment wins, including an empty value. A missing file is ignored. `.env.example` is the committed template. The file is not loaded when tests call `runSession` with an explicit env.

### 3. Rational resample, phase kept across chunks

22050 / 24000 = 147 / 160. Linear interpolation in both directions, fractional phase stored on the resampler so chunk edges do not click. A hold's gap fill happens at 22050 Hz (441 silent samples per missing sequence) before the upsampler. Live output is downsampled to 22050 Hz before `play.js`.

Alternative: 16000 Hz live format. Rejected. The speaker already runs at 22050 Hz. 24 kHz keeps more speech band.

### 4. Turn states

```
IDLE --mic.down--> LISTEN --mic.up--> TAIL --tail done--> IDLE
                                   \--reply sample, button up--> SPEAK
SPEAK --idle gap or reply end--> IDLE
SPEAK --mic.down--> LISTEN   (stop writing, 409 preempted is success)
```

- **LISTEN**: unmute, append resampled mic audio as it arrives. Do not open `POST /play`.
- **TAIL**: append about 400 ms of 24 kHz silence so the model hears the end of the utterance, then `session.input_audio.mute`.
- **SPEAK**: mute stays on. First sample opens play. Further deltas are written as they arrive. Played bytes are not appended to live input.
- Reply audio that arrives during LISTEN or TAIL waits until `mic.up` and the tail have finished, then opens play. The spec forbids play while the button is held. The firmware would answer 503 `busy` anyway.
- **Idle gap**: 1 second with no output delta finishes the chunked body (terminating chunk). A later delta opens a new `POST /play`. 1 second is under the robot's 30 second `stream stalled` limit, including tool-call pauses.
- SIGINT closes the live session (`session.close`), ends the play body, exits 0. A live socket that closes by itself ends play and exits non-zero.
- One session for the process. Holds are more `session.input_audio.append` traffic, not new `session.start` calls.

### 5. Live session contents

`live.js` sends `session.start` first and waits for `session.started`. Session fields:

- model `gpt-live-1.1`
- audio format PCM 24000 Hz for input and output
- voice `marin`
- short instructions: concise spoken replies, no mention of being a demo

Audio append is base64 of even-length PCM16. Output is `session.output_audio.delta`. Mute and unmute are `session.input_audio.mute` and `session.input_audio.unmute`. No WAV headers on this socket.

### 6. Chunked play body

`play.js` uses Node `http.request` with `Transfer-Encoding: chunked` and no `Content-Length`, and writes each chunk as samples arrive. The first bytes are a 44-byte WAV header: PCM, mono, 16-bit, 22050 Hz, `data` size `0xFFFFFFFF`. The firmware treats that size as unknown length and plays until the HTTP body ends. The terminating chunk is sent on idle gap, reply end, preempt, or process exit.

`POST /play` (no extra name) runs the `talking` pose. Motion follows PCM energy. No separate `/anim` call. The HTTP server is blocked for the life of the body. Mic and events stay on port 81, so a press still arrives.

A 409 body whose error is `preempted` completes the turn. Any other play error is a failure and is printed without secrets.

### 7. Tests

Inject the mic frames, the events messages, the live socket, and the play request. Assert:

- missing key or `https:` URL does not connect
- sequence gap inserts 441 silent samples before resample
- 147 input samples become 160 output samples at the upsampler boundary, and the reverse path returns the rate
- a chunk is appended before `mic.up`
- after `mic.up`, a silence tail is appended and then mute is sent
- the play body starts with the WAV header only after the first reply sample, uses chunked encoding, and ends with a zero chunk after the idle gap
- `mic.down` during play stops writes and does not treat 409 `preempted` as failure
- reply PCM is absent from live input
- a second hold does not send a second `session.start`
- stdout and stderr fixtures do not contain the token or the key

No test opens a public network or requires a robot.

### 8. README and license

README states: enable the `mic` extension first, set the three environment variables, run `node src/main.js`, hold the button to talk, press again to interrupt. It states the 4-client cap on port 81 (a daemon reaction listener may already hold one) and that this program is not part of `tiny-engineer`.

The repo `REUSE.toml` default is MIT and there is no reuse lint in CI. No extra annotation.

## Risks / Trade-offs

- [Live event names or the model id change] → only `live.js` and its tests know them. README names the model it was written against.
- [Linear resample sounds thin on the small speaker] → acceptable for speech. A better filter can replace `resample.js` without touching the turn loop.
- [Node buffers the play body] → `http.request` writes each chunk immediately. Do not use a fetched `Uint8Array` or a stream that buffers until end.
- [Idle gap cuts a slow tool-using reply into several plays] → the talking pose restarts per play. Preferred over a 30 second stall that drops the lock with an error.
- [Continuous silence would meter voice time] → mute after the 400 ms tail. Do not clock silence for the whole idle period.
- [Another client already holds `/play`] → the example surfaces `busy` and waits for the next hold. It does not retry in a loop.
- [Late joiner misses PCM] → the example must be connected before the hold. README says to start it, then press.

## Migration Plan

Add the directory. Nothing to deploy on the robot and nothing to remove from the CLI. Rollback is deleting `examples/gpt-live-mic-extension/`.

## Open Questions

None. Voice, tail length, and idle gap are local constants in the example. Changing them does not change the spec.
