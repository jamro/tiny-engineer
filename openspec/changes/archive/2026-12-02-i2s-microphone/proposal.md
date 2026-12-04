# Proposal

## Why

The robot can play sound and publish button events, but it cannot hear. A push-to-talk microphone on the Extension port should stream speech to the host while the person holds the button, without recording the robot's own speaker and without a second I2S controller (the ESP32-C3 has one, already used by the MAX98357A).

## What Changes

- Add an **I2S microphone extension**, off by default. It uses the Extension port clocks (BCLK / LRC, the same nets as the amplifier) plus two configurable GPIOs: microphone data and a push-to-talk button. Defaults **GP6** (data) and **GP7** (button), allowlist **6 / 7 / 20 / 21**, so they do not overlap the push-button default GP20. Save applies immediately. Factory reset turns the extension off and restores the default pins.
- **Half-duplex is mandatory.** The speaker and the microphone never run at once. Push-to-talk takes the I2S controller, stops in-progress speaker audio (including a blocking `POST /play` or serial play), and streams microphone PCM until release. Playback requested during a hold is rejected with the existing busy error. Releasing the button restores the stock speaker format. Servo motion, eyes, and short HTTP requests such as `GET /health` keep running. A cut-off clip does not resume.
- Microphone format is fixed in firmware: **22050 Hz**, mono, signed 16-bit, taken from the top of a 32-bit I2S slot (BCLK 1.4112 MHz) so the MSM261 (DFRobot SEN0526) stays inside its normal-mode clock range. The speaker path stays 22050 Hz, 16-bit stereo while it owns I2S.
- Push-to-talk edges publish `mic.down` and `mic.up` on the existing JSON event hub (WebSocket `/events` and serial `Evt`). PCM does **not** go on that hub. Audio is binary: a separate WebSocket while HTTP is up, and device-to-host serial stream frames when the link is serial. Chunks the link cannot accept are dropped (oldest), and the device does not block.
- Add CLI `tiny-engineer record <file>` (and `record -` for raw PCM on stdout). It follows the same transport selection as `watch`, writes a WAV the host can open, and stays up until Ctrl+C. `--once` stops after one button hold.

No **BREAKING** HTTP route or query-param changes. New settings fields are additive and default off. An in-progress play can now end early because push-to-talk took the speaker; the client gets an error instead of a successful completion.

## Capabilities

### New Capabilities

- `mic`: Optional Extension-port microphone. Push-to-talk captures I2S exclusively, publishes down/up events, and streams 22050 Hz mono PCM over a binary WebSocket and serial.
- `cli-record`: CLI that follows host transport and writes that PCM stream to a WAV file or to stdout.

### Modified Capabilities

- `serial-protocol`: Host-to-device play keeps credit-based flow control. Device-to-host microphone PCM is a separate stream kind with raw binary payloads, no credit window, and drop-when-full so a slow host cannot stall the robot. Serial `settings.get` / `settings.set` include the microphone fields so a USB-only device can turn the extension on.

## Impact

- **Firmware**: `src/extensions/mic/` (button, RX task, PCM sinks). A small I2S ownership gate and speaker-mode restore next to the existing amplifier init. Play loops (HTTP and serial) observe push-to-talk and abort. Settings / NVS for `mic`, `mic_data_pin`, `mic_ptt_pin`. Pin claims for both GPIOs while enabled. No new HTTP route for the audio itself.
- **Web UI**: Extensions page section, same gated pattern as push-button (hidden until the draft toggle is on). Config page does not grow a microphone control.
- **CLI**: `record` in `packages/tiny-engineer-cli`. HTTP opens the microphone socket directly. Serial subscribes through the host daemon on a new audio channel (base64 on the existing JSON IPC) and does not open the tty. `watch` stays JSON-only.
- **Docs**: `docs/api.md`, `docs/settings.md`, `docs/serial.md`, UI API reference for the new settings fields, Extension-port wiring (3.3 V, SEL to ground, data and button pins).
