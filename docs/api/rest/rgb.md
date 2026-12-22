## RGB LED

Onboard WS2812 on **GPIO10** (`RGB_LED_PIN`). Byte order is the saved `rgb_order` setting (default **GRB**). Animation-driven colors are handled in [`src/hardware/rgb.cpp`](../../src/hardware/rgb.cpp) and switch when `POST /anim` applies a new state (same 1s minimum hold as servos/eyes).

| Animation | LED color |
| --- | --- |
| `typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`, `welcome`, `ring`, `wakeup` | White (full intensity) |
| `attention`, `error`, `dead` | Red pulse: 500 ms 10%→100%, 500 ms hold 100%, 500 ms 100%→10%, repeat |
| `abort` | Red (full intensity, solid) |
| `none`, `sleep` | Off |

Transitions take **1 s** with smooth fade in/out (pulse modes start immediately, no enter fade):

- **Off ↔ color** — single 1 s fade (e.g. idle → typing fades in white; ring → `none` fades out).
- **White ↔ solid red** — fade out to black (500 ms), then fade in to the new color (500 ms).
- **Leaving pulse** — 1 s fade from the current pulse brightness to the new target.

Switching between animations that share the same color (e.g. `typing` → `reading`) does not restart a fade.

Boot uses dim green `(0, 32, 0)` as a status indicator during init. After `ROBOT READY`, the LED fades to white if `welcome` runs (Wi-Fi OK) or off if idle. Fatal PCA9685 / I2S errors hang and blink the LED red (1 = PCA9685 missing, 2 = I2S failed) — not animation-driven. See [boot-failure blink codes](../hardware/testing.md#boot-failure-blink-codes).

`POST /test/led` runs a hardware colour cycle and then restores the current animation LED state.
