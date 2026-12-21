## Provisioning and behaviour

While unprovisioned or in setup AP, only `ping` / `sync` and `servos_park` are accepted. Full API after a connection mode is chosen (Wi‑Fi or USB-only). Serial does **not** use Bearer auth.

Long play holds a global busy lock shared with HTTP and WebSocket; a second play gets `busy`. If the speaker I2S driver failed to restart after the microphone, `play` returns `speaker failed` with status **503** and does not take the busy lock. HTTP `POST /play` uses the same error.
