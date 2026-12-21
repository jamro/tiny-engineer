# USB serial protocol

Part of the [API index](../api.md). Host CLI, port selection, and the daemon that holds the USB port: [serial.md](../serial.md).

Tiny Engineer can be driven over USB CDC (same port used for flash) with a framed protocol. Use this when corporate Wi-Fi blocks the robot, or when the device is provisioned as **USB-only**.

## Serial `Evt` frames

Same JSON payload as the WebSocket text frame ([Outbound events](websocket.md#outbound-events)), packed as a typed serial message (`Evt`). No Bearer. Best-effort: if the CDC transmit buffer cannot take the frame, that serial copy is dropped and WebSocket delivery is unaffected. Host CLI and the daemon that holds the port: [serial.md](../serial.md).

CLI: `tiny-engineer watch` (`http:` base → WebSocket; `--transport serial` → `Evt` frames).

## Protocol overview

- **Framing:** COBS with `0x00` delimiter (vendored nanocobs on device).
- **Message header (7 bytes):** `type`, `ver`, `id` (u16 LE), `flags`, `len` (u16 LE), then payload.
- **Types:** req / res / log / evt / stream / sync. Control payloads are JSON; WAV play uses binary **stream** frames with a credit window.
- **Stream kinds:** data / credit / end / error / mic. Kind **5** (`mic`) is device-to-host PCM: the 4-byte stream header, then the same chunk as WebSocket `/mic` (`uint16` LE sequence, then s16le samples). No credit. A full CDC TX buffer drops that frame. Kind 5 does not complete a play credit wait. Play still uses data / credit / end / error. A play cut off by push-to-talk returns stream **error** text `preempted`. Rejected play chunks send **error** (reason text) instead of leaving the host blocked on credit wait. Firmware raises USB CDC RX/TX buffers so ~1 KB stream frames fit.
- **Provisioning:** while unprovisioned or in setup AP, only sync/ping and `servos_park`. Full API after a connection mode is chosen (Wi‑Fi or USB-only). Serial does **not** use Bearer auth.
- **Busy:** long play holds a global busy lock; a second play (HTTP or serial) gets `busy`.
- **Speaker:** if the speaker I2S driver failed to restart after the microphone, `play` returns `speaker failed` with status **503** and does not take the busy lock. HTTP `POST /play` uses the same error.

Ops (JSON `op`): `ping`/`sync`, `servos_park`, `anim`, `settings.get`/`settings.set`, `ext`, `test`, `servo`, `health`, `factory_reset`, `play` / `play_end`, plus stream data/credit/error frames.

`settings.get` / `settings.set` over serial include `mic`, `mic_data_pin`, and `mic_ptt_pin` (defaults false / 6 / 7; pins 6, 7, 20, or 21 and not equal) and a **LCD slice** (`lcd1602`, `lcd1602_backlight_sleep`, `lcd1602_welcome_hello`, `lcd1602_boot`, `lcd1602_line1`, `lcd1602_line2`) so USB-only hosts can enable those extensions. Other HTTP settings fields (wifi list, actions, push_button, …) may still be missing on serial — full GET `/settings` parity is a follow-up.

`ext` mirrors HTTP `/extensions/<id>/<suffix>`: `{ "op":"ext", "id":"lcd1602", "suffix":"text"|"brightness"|"color", "method":"GET"|"POST"|"DELETE", ...body }`. Same disabled/validation/hardware errors as HTTP. CLI: `tiny-engineer ext lcd1602 text|brightness|color …`.

## Related

- API index: [api.md](../api.md)
- REST: [rest.md](rest.md)
- WebSocket events: [websocket.md](websocket.md#outbound-events)
- Host CLI and daemon: [serial.md](../serial.md)
- IDE hooks: [integration.md](../integration.md)
- Settings / `link_mode`: [settings.md](../settings.md)
