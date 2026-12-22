# Hardware testing

A produced main control board is checked with the [PCBA session](pcba-test.md), not this product boot. The golden module stays with the tester.

Firmware is [`src/main.cpp`](../../src/main.cpp). Boot **inits** hardware and starts HTTP. Demos (OLED, tones, servo sweep) run on demand via REST. Helpers:

- [`src/hardware/rgb.cpp`](../../src/hardware/rgb.cpp)
- [`src/display/oled.cpp`](../../src/display/oled.cpp) (init/boot/test: `oled_init.cpp`, `oled_boot.cpp`, `oled_test.cpp`)
- [`src/network/wifi_connect.cpp`](../../src/network/wifi_connect.cpp)
- [`src/audio/audio.cpp`](../../src/audio/audio.cpp)
- [`src/hardware/pca9685_servos.cpp`](../../src/hardware/pca9685_servos.cpp)
- [`src/http/routes.cpp`](../../src/http/routes.cpp), [`src/http/test_handlers.cpp`](../../src/http/test_handlers.cpp)

Constants: [`include/pins.h`](../../include/pins.h). Wi-Fi credentials are saved in NVS and configured only in setup AP mode (first boot, or after factory reset + power-cycle). Servo min/max, RGB LED mapping (`rgb_order`), and OLED rotation (`oled_rotate_180`) are also setup-AP-only; factory reset keeps them.

Stock flash: **[Web flash](https://tinyengineer.dev/build/flash/)**. Build from source / serial (115200): [flash.md](../flash.md) (Advanced: PlatformIO — `pio run`, `pio run -t upload`). Physical board is **Waveshare ESP32-C3-Zero**; PlatformIO env name is `esp32-c3-devkitm-1`.

## What boot covers

| Subsystem | How |
| --- | --- |
| Built-in WS2812 | Green ready (GPIO10) |
| I2C init | `Wire.begin` on GPIO0/GPIO1 |
| PCA9685 | Probe `0x40` early; OE HIGH during init, restore last pose (or mid), then OE LOW (`PCA9685_OE_WIRED`) |
| OLED | Probe `0x3C`, init (optional) |
| Wi-Fi | STA connect from saved NVS credentials, or setup AP `TinyEngineer-XXXX` when unset/failed; mDNS `{hostname}.local` after STA connect |
| MAX98357A / I2S | `I2S.begin` 22.05 kHz 16-bit stereo |
| Servos | Smooth move to mid (or sleep pose) at 35°/s |
| HTTP | Port 80 when STA connected, or on setup AP at `192.168.4.1` |
| Success | Dim green RGB during init; then animation LED (see below) |
| Fatal init failure | Red blink code on the WS2812 (see below) |

## Boot-failure blink codes

A fatal init failure halts boot and blinks the onboard WS2812 red. The number of
flashes before the long gap identifies the subsystem:

| Blinks | Meaning |
| --- | --- |
| 1 | PCA9685 not found on I2C `0x40` |
| 2 | MAX98357A / I2S init failed |

Each flash is 300 ms on, 300 ms off; the gap between repeats is 3 s, so the start of a
cycle is easy to find. Before blinking, firmware always prints `HALT: …` and
`LED blinks: N` on USB serial (115200), even when `serial_log` is off. The blink
code remains the no-cable signal.

## Expected boot sequence

1. Serial banner `TINY ENGINEER`, then the firmware version string (`v0.1.0`, or a `git describe` form such as `v0.1.0-82-g7c79b83`)
2. `Starting I2C` / `SDA = GP0` / `SCL = GP1`
3. `Checking PCA9685 at 0x40...` → **must** succeed; all channels parked at mid
4. `Checking OLED at 0x3C...` → found or `ERROR: OLED not found` (continues)
5. Settings load from NVS (`loading` = `progress` or `sleep_inertia`)
6. **Progress loading (default):** OLED progress steps (Display → WiFi → Servos → Audio → Storage → Ready), then large full-width IP (or `No IP`) for 3 s, then idle eyes
7. **Sleep inertia loading:** wakeup frame 0 during init (classic: closed lids; cover: black halves; kaomoji: Sleepy; dots: no circles; kawaii: `‿` lids with a yawn). Smooth move to sleep pose if `welcome` is on. After init, wake plays from t=0: slow eye open + blinks (~5.5 s). Head/neck wave only if `welcome` is on; otherwise eyes only
8. `WIFI SETUP` on serial — connect OK + IP, open setup AP, or saved credentials failed (setup AP for reconfiguration)
9. `Starting MAX98357A` → `I2S OK`
10. `Centering servos` — smooth move to per-channel mid (progress path only; skipped if sleep pose already applied)
11. `ROBOT READY`
12. RGB fades to white over 1 s if `welcome` runs (Wi-Fi OK and setting enabled), or fades off if idle
13. If Wi-Fi OK: `HTTP: http://<ip>/`, `HTTP: http://tiny-engineer.local/`, and `/health` URLs on serial
14. If setup AP active: `HTTP setup: http://192.168.4.1/config` on serial; OLED rotates setup instructions

`loop()` pumps the HTTP server and updates animation RGB fades. No audio/OLED/servo/LED demos until a POST.

## Animation RGB

During normal operation the onboard WS2812 tracks the active animation (not boot green):

| Animation | LED |
| --- | --- |
| `typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`, `welcome`, `ring`, `wakeup` | White |
| `attention`, `error`, `dead` | Pulsing red (10%↔100%, 1.5 s cycle) |
| `abort` | Solid red |
| `none`, `sleep` | Off |

State changes fade over **1 s** (see [`docs/api/rest.md`](../api/rest.md#rgb-led)). Trigger via `POST /anim?name=…` or agent hooks / CLIs.

OLED shows matching status strings when the panel is present (progress loading: WiFi step labels; sleep inertia: eyes only).

## HTTP tests

API reference: [`docs/api/rest.md`](../api/rest.md). Map: [`docs/api.md`](../api.md).

Base URL is the board IP or `http://tiny-engineer.local` (2.4 GHz STA). Tests have side effects — use **POST**, not GET.

```bash
# Health
curl http://tiny-engineer.local/health

# Tones 500 / 700 / 1000 Hz
curl -X POST http://tiny-engineer.local/test/audio

# OLED title / HELLO / X in a box
curl -X POST http://tiny-engineer.local/test/screen

# Servos mid → +0.5 → −0.5 → mid of saved range (channels 0–4)
curl -X POST http://tiny-engineer.local/test/movement

# Onboard WS2812 R → G → B → white → off, then back to current animation LED
curl -X POST http://tiny-engineer.local/test/led

# One servo smooth move to angle (~140°/s; index 0–4, angle 0–180)
curl -X POST "http://tiny-engineer.local/test/servo" -H "Content-Type: application/json" -d '{"index":0,"angle":90}'
```

| Method | Path | Body |
| --- | --- | --- |
| `GET` | `/` | Web control panel |
| `GET` | `/auth` | Auth status (`ok`, `version`, `required`, `wifi_configured`, `provisioning`) — always public |
| `GET` | `/health` | Health JSON — full field list in [rest.md](../api/rest.md#get-health) |
| `GET` / `POST` | `/anim` | Current animation / start one (`name`, optional `interrupt`) — full params in [rest.md](../api/rest.md#post-anim) |
| `POST` | `/play` | Stream a WAV while `talking` (or `/play/{name}`) runs; answers when the clip ends. Push-to-talk returns **409** `preempted` — full params in [rest.md](../api/rest.md#post-play) |
| `GET` | `/settings` | Persistent settings (`sleep_timeout`, `hostname`, `volume`, `welcome`, `serial_log`, `push_button`, `push_button_pin`, `mic`, `mic_data_pin`, `mic_ptt_pin`, `lcd1602`, `lcd1602_backlight_sleep`, `lcd1602_welcome_hello`, `lcd1602_boot`, `lcd1602_line1`, `lcd1602_line2`, `continuous_timeout`, `loading`, `eyes_style`, `access_token_set`, `wifi_configured`, `servo_mins`, `servo_maxs`, `rgb_order`, `oled_rotate_180`, `face_pose`, `wifi_networks`) |
| `GET` / `POST` / `DELETE` | `/extensions/lcd1602/text` | LCD 1602 text (extension off → 503) |
| `GET` / `POST` | `/extensions/lcd1602/brightness` | LCD 1602 backlight 0–100 |
| `GET` / `POST` | `/extensions/lcd1602/color` | LCD 1602 RGB base color (PCA9633 only) |
| `GET` / `PUT` | `/settings/actions` | On-device Actions list (event patterns → sound / anim) |
| `POST` | `/actions/test` | Simulate an event type for Actions (no outbound publish) |
| `POST` | `/settings` | Update NVS settings from a JSON object; the reply carries `reboot_required`, true once `hostname`, `loading` or the WiFi networks differ from what the robot booted with. `servo_mins` / `servo_maxs` (integer arrays), `rgb_order` and `oled_rotate_180` (boolean) are setup-AP-only. `face_pose` (`[head, neck, body]` in -1..1, `[]` clears) works in both modes |
| `PUT` | `/settings/wifi` | Replace the saved WiFi networks (JSON array of 1 to 5); first one tested in setup AP mode |
| `POST` | `/settings/reset` | Factory reset settings to defaults (clears WiFi, keeps servo ranges, face me pose, RGB mapping, and screen rotation); power-cycle to reopen setup AP |
| `POST` | `/servos/park` | Center all servos at mid, flush pose NVS, hold PWM until reboot |
| `POST` | `/test/audio` | `{"ok":true,"test":"audio"}` after `runSoundTest()` |
| `POST` | `/test/audio/bell` | `{"ok":true,"test":"bell"}` after `playBell()` |
| `POST` | `/test/screen` | `{"ok":true,"test":"screen"}` after `runOledTest()` |
| `POST` | `/test/movement` | `{"ok":true,"test":"movement"}` after `runServoTest()` |
| `POST` | `/test/led` | `{"ok":true,"test":"led"}` after `runRgbTest()` |
| `POST` | `/test/servo` `{"index","angle"}` | `{"ok":true,"test":"servo","index":N,"angle":A}` after `moveServoSmooth()` |
| `POST` | `/setup/servo` `{"all":90}` or `{"index","angle"}` | Setup AP only; slow 0–180° move (`SERVO_CALIB_SPEED_DEG_S`) |
| `POST` | `/setup/led` `{"color":"R"}` / `G` / `B` or `{"byte":0}` / `1` / `2` | Setup AP only; light logical RGB or one WS2812 wire byte; an empty body releases the hold |
| `POST` | `/setup/audio` | Setup AP only; play `welcome.wav` (`playWelcome()`) |
| `POST` | `/setup/oled` `{"rotate_180":true}` / `false` | Setup AP only; preview OLED 180° rotation (`THIS WAY UP`); an empty body restores the provisioning text |

GET on a test path returns `405`. A bad JSON body or field on `/test/servo`, `/setup/*`, or `/settings` returns `400`. Missing/wrong Bearer when auth enabled returns `401`. Control APIs return `503` when WiFi credentials are not saved (`/setup/servo`, `/setup/led`, `/setup/audio`, and `/setup/oled` stay available). Unknown path returns `404`. JSON `Content-Type`. Handlers block until the test finishes; the OLED returns to `ROBOT READY` after.

HTTP runs on STA when connected, or on setup AP at `192.168.4.1` during provisioning.

## Failures

| Serial / OLED | Meaning | Check |
| --- | --- | --- |
| OLED `ERROR: OLED not found` then rest of boot runs | Nothing ACK’d at `0x3C` | OLED **VCC=3V3**, GND, SDA=GP0, **SCL**=GP1, common ground, address jumper still 0x3C |
| OLED found but `ERROR: OLED initialization failed` | ACK then `display.begin` failed | Wiring/power glitch, wrong size module, I2C noise |
| OLED found but `ERROR: OLED setup failed; retrying after boot` | ACK, but a setup transfer failed | Retries by itself: an `[i2c] oled FAULT` and `recovered` line follow. Repeats point at wiring, power or I2C noise |
| OLED shows `Join this WiFi` / AP name, then `Then open` / `192.168.4.1` | Setup AP mode active | Connect to the shown AP, open `http://192.168.4.1/config`, finish the servo + screen + LED + speaker + WiFi wizard |
| OLED `WiFi failed` then setup AP | No saved network connected | Join setup AP, open `http://192.168.4.1/config`, enter home WiFi again |
| `ERROR: PCA9685 not found` + red RGB + **hang** | Nothing ACK’d at `0x40` | PCA9685 **VCC=3V3** (not V+), GND, SDA/SCL, I2C address pads, +5V not required for the ACK but needed later for motion |
| `ERROR: I2S initialization failed` + red RGB + **hang** | `I2S.begin` failed | GPIO2/3/4 not shorted to 5V/GND; pin constants; USB CDC still alive so you can read the line |
| I2S OK but `POST /test/audio` is silent | Amp or speaker | MAX98357A **Vin**=USB 5V, GND, GP2/3/4 → BCLK/LRC/DIN, speaker on **SPK+ / SPK-** (not on the PNG, not GND) |
| Servos silent / twitch / ESP32 resets during `POST /test/movement` | Power or SIG | **V+** is +5V, SIG on ch 0–4, **common GND**, supply current — see [power.md](power.md) |
| RGB never goes green | GPIO10 LED path | Board is C3-Zero (LED on GPIO10). Do not expect an external NeoPixel |
| `[i2c] pca9685 FAULT #N` and `[i2c] oled FAULT #N` together, then `[i2c] bus restarted` and `recovered` lines | Both chips stopped answering after boot; firmware restarted the bus | `sda=LOW` / `scl=LOW` on the `bus restarted` line means a line was held: supply dip or wiring. Check supply current — see [power.md](power.md) |
| `[i2c] pca9685 FAULT #N … mode1=… mode2=… prescale=…` | PCA9685 answered but lost its setup (reset to defaults, or a corrupted write) | Recovers by itself without a bus restart. Repeats point at supply dips or I2C noise |
| `[i2c] pca9685 FAULT #N … write failed` | A servo write failed; servo writes and outputs stopped at once | Recovers by itself, usually by rewriting the channels only. Repeats point at supply dips or I2C noise |
| `[i2c] pca9685 FAULT #N … setup failed` | The PCA9685 setup did not read back correctly at boot; outputs stayed off | Recovers by itself once the checks start. Repeats point at supply dips or I2C noise |
| `[i2c] oled FAULT #N` alone | Only the OLED stopped answering | The servos are left alone. OLED **VCC**, GND, SDA, SCL, connector |
| `[i2c] <chip> still down … retry in … ms` keeps repeating | Bus or chip not coming back | Wiring, PCA9685 / OLED **VCC**, then a full power cycle |
| `[i2c] Wire.end failed` or `[i2c] Wire.begin failed` | The ESP32's I2C driver did not restart; both chips stay off until a later attempt succeeds | Report it with the serial log; a reset clears it |
| `i2c.<chip>.faults` above `0` in `GET /health` | A fault happened since boot | `recoveries` equal to `faults` means all were recovered; `last_fault_ms` says when |

OLED absence and Wi-Fi failure are **soft** fails. A PCA9685 that does not answer at boot, and an I2S failure, **halt** in `while (true)`. A PCA9685 that answers but whose setup does not read back is a fault instead (`setup failed`): boot continues with the servo outputs off, and the checks set it up again. I2C faults after boot do not halt: the firmware sets the faulted chip up again, restarting the bus when the PCA9685 stops answering ([interfaces.md](interfaces.md#i2c)).

## Power during the servo test

All five servos move together on `POST /test/movement`. A weak USB port often dies **here**. If the serial port drops exactly when that POST runs: treat as brownout, not a PWM bug. Boot parks at each joint’s calibrated mid, which is much lighter.

## What this test does not prove

- That tuned mechanical limits match a particular physical build (start from `SERVO_SPECS`; adjust after assembly)
- BLE (out of scope)
- Speaker power rating vs max amp output
- I2C at high speed

Related: [main-control-board.md](main-control-board.md), [pinout.md](pinout.md), [servos.md](servos.md). Advanced harness: [wiring.md](wiring.md).
