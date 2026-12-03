# Proposal

## Why

The microphone extension and chunked `POST /play` already move 22050 Hz speech on and off the robot, but nothing in the tree shows a host program that turns one button hold into a spoken model reply. Putting that bridge inside `tiny-engineer` would tie the published CLI to OpenAI's voice protocol. One private example can show the direct HTTP and WebSocket path for a later voice integration to copy.

## What Changes

- Add `examples/gpt-live-mic-extension/`, a private Node program. It is not an npm package, not a CLI command, and not installed by `tiny-engineer setup`.
- While the microphone button is held, stream extension PCM to a GPT-Live session. When the model speaks back, play that audio on the robot with chunked `POST /play`.
- Talk to the robot only over the public HTTP API and port 81 sockets. Do not open the host daemon, the serial port, or CLI internals.
- Keep the conversation half-duplex: the speaker is quiet during a hold, and a new press cuts playback.
- Cover the bridge with local tests that use fake sockets. No API key and no robot in those tests.

No firmware, CLI, daemon, or HTTP route change. No second voice provider. No USB-only path. No **BREAKING** change.

## Capabilities

### New Capabilities

- `gpt-live-mic-extension`: Host example that streams the microphone extension into GPT-Live and plays the spoken reply on the robot over HTTP.

### Modified Capabilities

## Impact

- **New tree**: `examples/gpt-live-mic-extension/` (Node 18, dependency `ws` only). Reads `OPENAI_API_KEY`, `TINY_ENGINEER_URL`, and `TINY_ENGINEER_TOKEN` from the environment.
- **Unchanged**: firmware, `packages/tiny-engineer-cli`, the host daemon, `docs/api.md`, and the web UI. The example consumes `ws://<host>:81/mic`, `mic.down` / `mic.up` on `:81/events`, and chunked `POST /play` as they already work.
- **License**: MIT, same as the CLI. Add a `REUSE.toml` annotation for the new tree if reuse lint covers it.
- **Tests**: `node --test` inside the example. Not part of `pio run` or the CLI package tests.
