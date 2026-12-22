# HTTP API

JSON HTTP server on the ESP32-C3. Source: [`src/http/`](../src/http/). Every route and its access rule is listed in [`src/http/routes.cpp`](../src/http/routes.cpp).

Listens on **port 80** after STA Wi-Fi connects, or during setup AP mode at `http://192.168.4.1/`. Base URL is the board IP (OLED / serial) or `http://tiny-engineer.local` (mDNS, 2.4 GHz only).

Outbound events (device → host) use a separate WebSocket on **port 81** at path `/events` while this HTTP server is running, and the same JSON on USB serial as `Evt` frames. Microphone PCM uses the same port at `/mic`. A host streams speaker PCM on `/play`. See [Outbound events](#outbound-events).

Optional auth: when an `access_token` is configured in settings, all JSON API routes require `Authorization: Bearer <token>`. Empty token (default) means no auth. `GET /auth` is always public and reports whether auth is required. Missing/wrong token → **401** `{"ok":false,"error":"unauthorized"}`. HTML panel routes stay public (the UI prompts for the token). Replies are `Content-Type: application/json`. Routes that take parameters (except `POST /anim` and `/play`) read a JSON object body sent with `Content-Type: application/json`; query parameters or form fields on those routes → **400** `send a JSON body with Content-Type: application/json`, and a body that is not a JSON object → **400** `body must be a JSON object`. CORS: requests with an `Origin` header get `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: Authorization, Content-Type` and `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`; a preflight `OPTIONS` gets **200**.

When the robot is not yet provisioned (no connection mode chosen), control APIs (`/anim`, `/test/*`, `/play`) return **503** `{"ok":false,"error":"not provisioned"}`. Setup routes (`/`, `/config`, `/auth`, `/health`, `/settings`, `/setup/servo`, `/setup/led`, `/setup/audio`, `/setup/oled`, `/servos/park`) stay available on the setup AP. Connection mode is `wifi` or `usb` (`link_mode` in settings/auth/health). USB-only mode disables Wi‑Fi station and the HTTP API after reboot; control then uses the USB serial protocol ([serial.md](serial.md)). On the host, `tiny-engineer ui` serves the web control panel and most of this API at `http://localhost:8317` over that serial link ([serial.md](serial.md#web-control-panel-over-usb)).

If boot WiFi credentials are missing, the device opens setup AP mode (`TinyEngineer-XXXX`) and serves a five-step setup wizard at `/config` (servo hub: guided calibration including a final "face me" pose, or skip / assembly centering — skip skips face me too — then OLED orientation, RGB LED, speaker test, then connection). If saved credentials fail, it reopens setup AP mode. The setup AP acts as a captive portal: DHCP sends the portal URL (option 114) and DNS answers every name with the AP IP, so a phone that joins the network opens the wizard on its own. Hardware tests: [`docs/hardware/testing.md`](hardware/testing.md). How to wire this API into AI tools: [`integration.md`](integration.md).

Firmware answers mDNS A and AAAA (IPv6 link-local) so macOS does not wait 2–3s on a missing AAAA. If a client still pauses on the hostname, force IPv4 (`curl -4`). The IP on the OLED skips DNS entirely.

## Outbound events

The default build does not emit events. The WebSocket and serial paths stay up so an extension or a mod can publish. Built-in producers are the push-button extension (`push_button`) and the microphone extension (`mic`), each off until enabled. Mods such as the [bell button](../mods/bell_button/README.md) use the push-button extension.

Producers publish a versioned JSON envelope to `/events` clients and as one serial `Evt` frame. REST stays inbound-only. Client payloads on `/events` are ignored. There is no replay of past events. Microphone PCM is binary on `/mic` only, never on `/events`. Speaker PCM from the host is binary on `/play`.

```json
{"v":1,"type":"button.down","source":"push-button","ms":123456}
```

| Field | Meaning |
| --- | --- |
| `v` | Envelope version; currently **1** |
| `type` | Event name (e.g. `button.down`, `button.up`, `button.click`) |
| `source` | Producer id (e.g. `push-button`) |
| `ms` | `millis()` since boot |

Push-button producer (`source` `push-button`) publishes:

| `type` | When |
| --- | --- |
| `button.down` / `button.up` | Immediate on debounced press / release |
| `button.click` | **350 ms** after a short release if no second press in that window |
| `button.double_click` | Second short press whose down falls within 350 ms of the first short up (no `button.click` for that pair) |
| `button.long_click` | Still held after **800 ms**; later release is `button.up` only (no click / double_click) |

Microphone producer (`source` `mic`) publishes only:

| `type` | When |
| --- | --- |
| `mic.down` / `mic.up` | Debounced press / release. No click, double-click, or long-click |

PCM for that hold is a separate binary stream (below), not a JSON event.

### WebSocket `ws://<host>:81/events`

Starts and stops with the HTTP server (Wi‑Fi or setup AP). USB-only mode does not listen. Cap is **6** clients. The device has **no TLS** on port 81 — use `ws://` from an `http:` robot base URL only. `tiny-engineer watch` rejects `https:` bases (no `wss://` and no plain `ws://` fallback).

When an access token is set, append `?token=<access_token>` (same secret as Bearer). When no token is configured, connect without a query. The device does not log the token. Setting or rotating a non-empty `access_token` disconnects current WebSocket subscribers; they must reconnect with the new `?token=…`. Clearing the token does not disconnect.

```bash
websocat "ws://tiny-engineer.local:81/events"
# with auth:
websocat "ws://tiny-engineer.local:81/events?token=YOUR_TOKEN"
```

### Serial `Evt` frames

Same JSON payload as the WebSocket text frame, packed as a typed serial message (`Evt`). No Bearer. Best-effort: if the CDC transmit buffer cannot take the frame, that serial copy is dropped and WebSocket delivery is unaffected. See [serial.md](serial.md).

CLI: `tiny-engineer watch` (`http:` base → WebSocket; `--transport serial` → `Evt` frames).

### WebSocket `ws://<host>:81/mic`

Same port, token rule, and lifetime as `/events`. USB-only mode does not listen. Binary frames are `uint16` little-endian sequence, then signed 16-bit little-endian mono samples at 22050 Hz. Sequence starts at 0 on each press. Client payloads are ignored. `tiny-engineer record <file>` writes a WAV from this socket plus `mic.down` / `mic.up` on `/events`. `https:` bases are rejected.

```bash
websocat -b "ws://tiny-engineer.local:81/mic"
```

Serial carries the same chunk as stream kind **5** (no credit). A full transmit buffer drops that copy.

### WebSocket `ws://<host>:81/play`

Same port, token rule, lifetime, and client cap as `/events`. USB-only mode does not listen. The device does not log the token.

A clip starts with one JSON text frame. `name` is `talking` (the default when it is omitted), `typing`, `reading`, `thinking`, `waiting`, or `none`. An unknown name, or a pose that has its own sound, answers `{"ok":false,"error":"name must be talking, typing, reading, thinking, waiting or none"}` and does not move the robot. Binary frames before that text frame are ignored.

Later frames are raw PCM: 22050 Hz, mono, signed 16-bit little-endian. Not a WAV. The device plays them as they arrive. One binary frame must be at most 15 KiB; a larger frame drops the socket. The device holds 8192 samples (about 370 ms). Send only a little ahead of playback, or the clip stops with `{"ok":false,"error":"bad audio"}`. An odd number of bytes stops the clip with that same error.

`{"end":true}` finishes samples already accepted, restores the pose, and answers `{"ok":true,"played_ms":N}`. The socket stays open, so a later name frame can start another clip. Closing the socket mid-clip stops the speaker and does not resume the clip.

The clip uses the same busy lock as `POST /play` and serial play. A second clip, or a new clip while the microphone button is held, answers `{"ok":false,"error":"busy"}` and writes no samples. A press during the clip answers `{"ok":false,"error":"preempted"}`, releases the lock, and does not resume. No further frame for 30 seconds answers `{"ok":false,"error":"stream stalled"}` and releases the lock. Status frames are JSON text. The device sends no binary frames on `/play`.

`talking` drives motion from the PCM energy, the same way `POST /play` does. The pose starts when the first PCM frame is played, not when the name is rejected.

HTTP keeps answering during a socket clip. `GET /health` and the panel do not wait for that clip to end. `POST /play` of a whole file still holds its own HTTP connection until the file ends.

```bash
websocat "ws://tiny-engineer.local:81/play"
# with auth:
websocat "ws://tiny-engineer.local:81/play?token=YOUR_TOKEN"
```

### Play cut off by push-to-talk

A press during `POST /play` stops the speaker immediately. The play response is **409** `{"ok":false,"error":"preempted"}`. A press during a `/play` socket clip sends `{"ok":false,"error":"preempted"}` on that socket. The cut clip does not resume. A new play while the button is held is **503** `busy` on HTTP, or `{"ok":false,"error":"busy"}` on the socket. `GET /health` still answers once an HTTP play handler has returned, and it answers during a socket clip without waiting for the clip to end.

## Endpoints

### `GET /`

HTML endpoint index. Lists all routes plus supported parameters for `/anim`, `/settings`, `/test/servo`, `/setup/servo`, `/setup/led`, `/setup/audio`, `/setup/oled`, and `/servos/park`. Safe, no hardware side effects. Always public (no Bearer required).

Open in a browser:

```bash
curl http://tiny-engineer.local/
```

Returns `Content-Type: text/html; charset=utf-8`, gzip-encoded. The page is built from [`ui/`](../ui/) with Vite and embedded in the firmware, so it always matches the API the firmware serves.

### `GET /auth`

Whether API auth is required. Always public. Safe, no hardware side effects. Does not reveal the token.

```bash
curl http://tiny-engineer.local/auth
```

```json
{ "ok": true, "version": "v0.3.0", "required": false, "wifi_configured": true, "link_mode": "wifi", "provisioning": false }
```

| Field | Meaning |
| --- | --- |
| `ok` | Always `true` on this route |
| `version` | Firmware version, same as `GET /health` |
| `required` | `true` when a non-empty access token is configured |
| `wifi_configured` | `true` when WiFi credentials are saved in NVS |
| `link_mode` | `""` unprovisioned, `"wifi"`, or `"usb"` |
| `provisioning` | `true` when the setup AP is active |

### `GET /health`

Health. Safe, no hardware side effects. Uses live `WiFi.status()`, not the boot-time flag. Requires Bearer when auth is enabled.

```bash
curl http://tiny-engineer.local/health
curl -H "Authorization: Bearer YOUR_TOKEN" http://tiny-engineer.local/health
```

```json
{
  "ok": true,
  "version": "v0.1.0-82-g7c79b83",
  "uptime_ms": 12345,
  "free_heap": 120000,
  "heap_size": 320000,
  "cpu_temp_c": 41.2,
  "wifi": {
    "connected": true,
    "ip": "192.168.1.10",
    "rssi": -42,
    "hostname": "tiny-engineer.local"
  },
  "wifi_configured": true,
  "provisioning": false,
  "setup_ap_ssid": "",
  "setup_ap_ip": "",
  "oled": true,
  "i2c": {
    "ok": true,
    "pca9685": { "ok": true, "faults": 0, "recoveries": 0, "last_fault_ms": 0 },
    "oled": { "ok": true, "faults": 0, "recoveries": 0, "last_fault_ms": 0 }
  }
}
```

| Field | Meaning |
| --- | --- |
| `ok` | Always `true` on this route |
| `version` | Firmware build string from `git describe` at compile time (`v0.1.0` on a tagged release, `v0.1.0-<n>-g<sha>[-dirty]` for a dev build, or `unknown`) |
| `uptime_ms` | `millis()` since boot |
| `free_heap` | `ESP.getFreeHeap()` — bytes available for allocation |
| `heap_size` | `ESP.getHeapSize()` — total heap bytes; usage % = `(1 - free_heap / heap_size) × 100` |
| `cpu_temp_c` | ESP32-C3 on-die temperature in °C (not ambient); `null` if the sensor is unavailable |
| `wifi.connected` | `WiFi.status() == WL_CONNECTED` |
| `wifi.ip` | STA IPv4, or `""` if down |
| `wifi.rssi` | dBm, or `0` if down |
| `wifi.hostname` | mDNS name from settings (`{hostname}.local`, default `tiny-engineer.local`) |
| `wifi_configured` | `true` when WiFi credentials are saved in NVS |
| `provisioning` | `true` when setup AP mode is active |
| `setup_ap_ssid` | Setup AP SSID when `provisioning` is true, else `""` |
| `setup_ap_ip` | Setup AP IP when `provisioning` is true (usually `192.168.4.1`), else `""` |
| `oled` | SSD1306 probed and initialized. Goes `false` while an I2C fault keeps the display unreachable |
| `i2c.ok` | `false` while either chip on the shared I2C bus cannot be used. The firmware checks each every 500 ms and sets a faulted chip up again, retrying with a growing delay (1 s up to 30 s) |
| `i2c.pca9685.ok` | Servo driver usable: reachable, holding its setup (awake, internal clock, auto-increment, output mode, prescale), and its last write succeeded. Goes `false` at the first failed servo write; servo writes and outputs stay off until the chip is set up again |
| `i2c.oled.ok` | Same value as `oled`. Stays `false`, with zero counts, on a robot that booted without a display |
| `i2c.<chip>.faults` | Faults on that chip since boot. A bus fault that takes both chips down counts once on each |
| `i2c.<chip>.recoveries` | Faults on that chip the firmware recovered from since boot |
| `i2c.<chip>.last_fault_ms` | `uptime_ms` at that chip's latest fault; `0` when there has been none |

### `GET /settings`

Persistent settings from NVS. Safe, no hardware side effects. Developer guide for adding settings: [`settings.md`](settings.md).

```bash
curl http://tiny-engineer.local/settings
```

```json
{
  "ok": true,
  "sleep_timeout": 10,
  "hostname": "tiny-engineer",
  "volume": 70,
  "welcome": true,
  "serial_log": false,
  "push_button": false,
  "push_button_pin": 20,
  "mic": false,
  "mic_data_pin": 6,
  "mic_ptt_pin": 7,
  "lcd1602": false,
  "lcd1602_backlight_sleep": true,
  "lcd1602_welcome_hello": false,
  "lcd1602_boot": "none",
  "lcd1602_line1": "",
  "lcd1602_line2": "",
  "continuous_timeout": 5,
  "loading": "progress",
  "eyes_style": "classic",
  "access_token_set": false,
  "link_mode": "wifi",
  "wifi_configured": true,
  "servo_mins": [80, 80, 80, 80, 80],
  "servo_maxs": [100, 100, 100, 100, 100],
  "rgb_order": "GRB",
  "oled_rotate_180": false,
  "face_pose": [],
  "wifi_networks": ["MyNetwork", "Office"]
}
```

| Field | Meaning |
| --- | --- |
| `sleep_timeout` | Minutes of continuous animation `none` before OLED blanks (default **10**). Any non-idle animation keeps the device awake and restarts the idle clock when returning to `none`. Other APIs do not affect the timer. |
| `hostname` | DHCP/mDNS label without `.local` (default **`tiny-engineer`**) |
| `volume` | Speaker gain percent for tones and WAV playback (default **70**) |
| `welcome` | Play welcome animation on boot when Wi-Fi connects (default **true**). Also enables head/neck motion during `sleep_inertia` loading |
| `serial_log` | USB serial debug logging (default **false**). When off, diagnostic `Serial` output is suppressed |
| `push_button` | Extension-port push-button reader (default **false**). When on, publishes immediate `button.down` / `button.up` plus `button.click` / `button.double_click` / `button.long_click` (see [Outbound events](#outbound-events)). Applies **immediately**. Local reactions use [Actions](#get-settingsactions) |
| `push_button_pin` | GPIO on the Extension port for the push-button: **6**, **7**, **20**, or **21** (default **20**). Persists when `push_button` is off. Applies **immediately** when the extension is on |
| `mic` | Extension-port I2S microphone (default **false**). When on, a push-to-talk press publishes `mic.down` / `mic.up` and streams PCM. Applies **immediately**. The speaker is silent for the hold |
| `mic_data_pin` | Microphone data GPIO on the Extension port: **6**, **7**, **20**, or **21** (default **6**). Must differ from `mic_ptt_pin`. Persists when `mic` is off. Applies **immediately** when the extension is on |
| `mic_ptt_pin` | Push-to-talk GPIO on the Extension port: **6**, **7**, **20**, or **21** (default **7**). Must differ from `mic_data_pin`. Persists when `mic` is off. Applies **immediately** when the extension is on |
| `lcd1602` | Waveshare LCD1602 I2C extension (default **false**). When on, serves `/extensions/lcd1602/…`. Applies **immediately**. Emits no events |
| `lcd1602_backlight_sleep` | Follow sleep: dim backlight on sleep and light to **100** on wake (default **true**). When false, enable/boot turns backlight on (including when `last` brightness is 0) and sleep/wake leave brightness alone. Persists when off. Applies **immediately** |
| `lcd1602_welcome_hello` | Show centered **HELLO** / **HUMAN** on the LCD during every `welcome` animation (default **false**). Text/clear during the overlay queues (last-wins); `GET` returns logical stash/pending, not HELLO. Persists when off. Applies **immediately** |
| `lcd1602_boot` | Boot content: `none`, `last`, or `config` (default **`none`**). Persists when off. Applies **immediately** |
| `lcd1602_line1` / `lcd1602_line2` | Configured boot lines when `lcd1602_boot` is `config` (max **64** bytes each, no C0 control bytes, default empty). Persists when off. Applies **immediately** |
| `continuous_timeout` | Minutes a continuous animation (`typing` / `reading` / `thinking` / `talking` / `listening` / `waiting`) may run before the firmware switches to `attention` then idle (default **5**) |
| `loading` | Boot loading screen: `progress` (bar + large IP for 3 s) or `sleep_inertia` (eyes wake; no bar/IP). Default **`progress`**. Applies on **next reboot** |
| `eyes_style` | OLED eyes look: `classic` (procedural rounded eyes), `kaomoji` (animated faces), `cover` (full-half bars for an eye-hole mask), `dots` (12×12 circles), `kawaii` (round eyes with big moving pupils, a talking mouth, and blush), or `evil` (solid white scowling silhouettes). Default **`classic`**. Applies **immediately**. Classic, cover, and dots sequences are described under [`POST /anim`](#post-anim); kaomoji face mapping is under [Kaomoji eyes](#kaomoji-eyes); cover drawing is under [Cover eyes](#cover-eyes); dots drawing is under [Dots eyes](#dots-eyes); kawaii moods are under [Kawaii eyes](#kawaii-eyes); evil drawing is under [Evil eyes](#evil-eyes) |
| `access_token_set` | `true` when a non-empty access token is stored (secret itself is never returned) |
| `link_mode` | `""` unprovisioned, `"wifi"`, or `"usb"` (connection mode; see [`serial.md`](serial.md)) |
| `wifi_configured` | `true` when at least one WiFi network is saved |
| `wifi_networks` | Saved network names (up to 5), in saved order. Passwords are never returned. At boot the robot scans and tries the visible saved networks strongest first, then the rest in this order (hidden SSIDs do not show in a scan). Change the list with [`PUT /settings/wifi`](#put-settingswifi) |
| `servo_mins` | Per-joint safe minimum degrees `[head, neck, left, right, body]` (stock defaults **80, 80, 80, 80, 80**) |
| `servo_maxs` | Per-joint safe maximum degrees (stock defaults **100, 100, 100, 100, 100**). Each max must be greater than the matching min |
| `rgb_order` | Onboard WS2812 wire-byte order (`RGB`, `RBG`, `GRB`, `GBR`, `BRG`, `BGR`). Default **`GRB`**. Survives factory reset |
| `oled_rotate_180` | OLED 180° rotation (`true` → `setRotation(2)`). Default **`false`**. Setup AP only. Survives factory reset |
| `face_pose` | Optional "face me" pose `[head, neck, body]` in animation units (`-1` = saved min, `0` = mid, `1` = saved max) that points the robot at the user. `[]` = not set (default). When set, `talking`, `listening`, and `attention` rest and move around it; when not set, those animations keep their stock rests. Relative to the saved servo ranges, so check it again after a servo calibration. Survives factory reset. See [robot-movement.md](robot-movement.md#face-me) |
| `reboot_required` | `true` once the saved `hostname`, `loading` or WiFi networks differ from what this boot started with; those apply only after a reboot |

### `POST /settings`

Update one or more settings from a JSON object body. Values are written to NVS. `sleep_timeout`, `volume`, `welcome`, `serial_log`, `push_button`, `push_button_pin`, `mic`, `mic_data_pin`, `mic_ptt_pin`, `lcd1602`, `lcd1602_backlight_sleep`, `lcd1602_welcome_hello`, `lcd1602_boot`, `lcd1602_line1`, `lcd1602_line2`, `continuous_timeout`, `eyes_style`, `access_token`, and `face_pose` apply immediately (`face_pose` from the next time `talking`, `listening`, or `attention` starts); a changed `hostname` or `loading` takes effect on the **next reboot**. WiFi networks are set with [`PUT /settings/wifi`](#put-settingswifi). On-device Actions are set with [`PUT /settings/actions`](#put-settingsactions). Servo ranges (`servo_mins` + `servo_maxs`), RGB LED mapping (`rgb_order`) and OLED rotation (`oled_rotate_180`) are **setup AP only** and apply immediately. Requires Bearer when auth is enabled.

```bash
curl -X POST "http://tiny-engineer.local/settings" \
  -H "Content-Type: application/json" \
  -d '{"volume":40,"welcome":false,"eyes_style":"kaomoji"}'
curl -X POST "http://tiny-engineer.local/settings" \
  -H "Content-Type: application/json" \
  -d '{"lcd1602":true,"lcd1602_boot":"config","lcd1602_line1":"HELLO","lcd1602_line2":"HUMAN"}'
curl -X POST "http://tiny-engineer.local/settings" \
  -H "Content-Type: application/json" \
  -d '{"access_token":""}'
curl -X POST "http://tiny-engineer.local/settings" \
  -H "Content-Type: application/json" \
  -d '{"face_pose":[0.15,-0.3,0.1]}'
curl -X POST "http://192.168.4.1/settings" \
  -H "Content-Type: application/json" \
  -d '{"servo_mins":[80,80,80,80,80],"servo_maxs":[100,100,100,100,100],"rgb_order":"GRB","oled_rotate_180":true}'
```

```json
{
  "ok": true,
  "sleep_timeout": 1,
  "hostname": "desk-bot",
  "volume": 70,
  "welcome": true,
  "serial_log": false,
  "push_button": false,
  "push_button_pin": 20,
  "mic": false,
  "mic_data_pin": 6,
  "mic_ptt_pin": 7,
  "lcd1602": false,
  "lcd1602_backlight_sleep": true,
  "lcd1602_welcome_hello": false,
  "lcd1602_boot": "none",
  "lcd1602_line1": "",
  "lcd1602_line2": "",
  "continuous_timeout": 5,
  "loading": "progress",
  "eyes_style": "classic",
  "access_token_set": true,
  "link_mode": "wifi",
  "wifi_configured": true,
  "servo_mins": [80, 80, 80, 80, 80],
  "servo_maxs": [100, 100, 100, 100, 100],
  "rgb_order": "GRB",
  "oled_rotate_180": false,
  "face_pose": [0.15, -0.3, 0.1],
  "wifi_networks": ["MyNetwork"],
  "reboot_required": true
}
```

| Field | Type | Range |
| --- | --- | --- |
| `sleep_timeout` | integer | 1–1440 minutes (positive) |
| `hostname` | string | 1–31 chars, `[A-Za-z0-9-]`, not starting/ending with `-` |
| `volume` | integer | 0–100 percent |
| `welcome` | boolean | Boot welcome animation |
| `serial_log` | boolean | USB serial debug logging |
| `push_button` | boolean | Extension-port push-button (default **false**) |
| `push_button_pin` | integer | Extension-port GPIO **6**, **7**, **20**, or **21** (default **20**); persists when off |
| `mic` | boolean | Extension-port I2S microphone (default **false**); immediate |
| `mic_data_pin` | integer | Microphone data GPIO **6**, **7**, **20**, or **21** (default **6**); must differ from `mic_ptt_pin` |
| `mic_ptt_pin` | integer | Push-to-talk GPIO **6**, **7**, **20**, or **21** (default **7**); must differ from `mic_data_pin` |
| `lcd1602` | boolean | Waveshare LCD1602 extension (default **false**) |
| `lcd1602_backlight_sleep` | boolean | Dim on sleep / light on wake (default **true**) |
| `lcd1602_welcome_hello` | boolean | HELLO/HUMAN on welcome (default **false**) |
| `lcd1602_boot` | string | `none` / `last` / `config` (default **`none`**) |
| `lcd1602_line1` / `lcd1602_line2` | string | Boot lines for `config` (max **64** bytes, no C0 control bytes) |
| `continuous_timeout` | integer | 1–1440 minutes (positive) |
| `loading` | string | `progress` or `sleep_inertia` |
| `eyes_style` | string | `classic`, `kaomoji`, `cover`, `dots`, `kawaii`, or `evil` |
| `access_token` | string | 0–64 printable ASCII, no space at either end; empty string clears the token and disables auth. Setting or rotating a non-empty value disconnects WebSocket `/events` subscribers (they must reconnect with the new token); clearing does not |
| `link_mode` | string | `wifi` or `usb`; setup Connection step uses `usb` for USB-only; Wi-Fi mode is usually set when saving networks via [`PUT /settings/wifi`](#put-settingswifi) |
| `servo_mins` | integer array | Five integers `0`–`180` (`head, neck, left, right, body`); setup AP only; must be sent with `servo_maxs` |
| `servo_maxs` | integer array | Five integers `0`–`180`; setup AP only; each value must be greater than the matching min |
| `rgb_order` | string | `RGB`, `RBG`, `GRB`, `GBR`, `BRG`, or `BGR`; setup AP only; default `GRB` |
| `oled_rotate_180` | boolean | Setup AP only; default `false` |
| `face_pose` | number array | Three numbers -1 to 1 (`head, neck, body`), or `[]` to clear; default `[]` (not set) |

Leave out a field to keep its saved value. An empty object → **400** `send at least one setting`. A field this route does not know → **400** `unknown field <field>`. A field with the wrong type or out of range → **400** `invalid <field>` (servo ranges that overlap or exceed 180: `invalid servo_mins or servo_maxs`; a `face_pose` that is not `[]` or three numbers in -1..1: `invalid face_pose`). Only one of `servo_mins` / `servo_maxs` → **400** `servo_mins and servo_maxs go together`. Enabling extensions (or changing their pins) so two enabled extensions would share a GPIO → **400** `pin conflict on GP… (…)` and nothing is saved. Outside setup AP mode, servo ranges → **400** `servo setup only in AP mode`, `rgb_order` → **400** `rgb setup only in AP mode`, `oled_rotate_180` → **400** `oled setup only in AP mode`. On any 400, nothing is saved. Replies carry `reboot_required` as in `GET /settings`.

### `PUT /settings/wifi`

Replace the saved WiFi networks with the list in the JSON body. The robot checks the whole list, then saves it in one write. A network without `password` keeps its saved password; a new network needs one (`""` for an open network). Order is boot priority for networks a scan misses. Requires Bearer when auth is enabled. Same JSON shape as `GET /settings`.

Outside setup AP mode the list is saved **without a test** and applies at the next boot; the current connection stays up. In setup AP mode the robot **tests the first network** before saving; on success it joins that network and the reply adds `wifi_connect_success`, `wifi_ip`, and `wifi_hostname`. The test registers mDNS under the saved hostname, so set `hostname` with `POST /settings` first.

```bash
curl -X PUT "http://tiny-engineer.local/settings/wifi" \
  -H "Content-Type: application/json" \
  -d '[{"ssid":"Office","password":"secret"},{"ssid":"Home"},{"ssid":"Cafe","password":""}]'
```

| Field | Type | Range |
| --- | --- | --- |
| `ssid` | string | 1–32 chars; unique in the list |
| `password` | string | 0–63 chars; omit to keep the saved password of a saved `ssid` |

The list must hold 1 to 5 networks, so the robot always has one to try; factory reset clears WiFi. No JSON body → **400** `send a JSON body with Content-Type: application/json`. Body not a JSON array → **400** `body must be a JSON array`. An entry that is not an object, or has a non-string `ssid` or `password` (including `null`) → **400** `each network needs a string ssid and an optional string password`. Empty → **400** `send at least one wifi network`. New SSID without `password` → **400** `password required for a new network`. Bad length, the same SSID twice, or more than 5 networks → **400** `invalid ssid or password, duplicate ssid, or more than 5 networks`. WiFi test failure in setup AP mode → **400** with an error such as `SSID not found`, `Auth failed`, or `Timeout`.

### `GET /settings/actions`

List on-device Actions (event→effect bindings). Requires Bearer when auth is enabled. The SPA page `GET /actions` serves the web UI shell, not this JSON.

```bash
curl http://tiny-engineer.local/settings/actions
```

```json
{
  "ok": true,
  "actions": [
    { "on": "button.double_click", "do": "sound", "sound": "click" },
    { "on": "button.*", "do": "anim", "anim": "welcome" }
  ]
}
```

### `PUT /settings/actions`

Replace the whole Actions list. Body is a JSON object with array `actions` (0–**16** rows). Each row needs string `on` (1–47 chars; `*` matches any sequence in the event type) and string `do` (`sound` or `anim`), plus the matching param: `sound` (`bell`/`click`) or `anim` (animation name). Extra fields are ignored. Applies immediately. When an outbound event is published, every matching row runs in list order. Requires Bearer when auth is enabled.

```bash
curl -X PUT "http://tiny-engineer.local/settings/actions" \
  -H "Content-Type: application/json" \
  -d '{"actions":[{"on":"button.click","do":"sound","sound":"bell"}]}'
```

Missing `actions` array → **400**. More than 16 rows or an invalid row → **400** and the previous list remains.

### `POST /actions/test`

Simulate an event type: run matching Actions without publishing a WebSocket/serial envelope. Body JSON `{ "type": "button.click" }`. Requires provisioned robot + Bearer when auth is enabled (same access class as `POST /anim`). Missing/empty `type` → **400**.

```bash
curl -X POST "http://tiny-engineer.local/actions/test" \
  -H "Content-Type: application/json" \
  -d '{"type":"button.double_click"}'
```

```json
{ "ok": true, "type": "button.double_click" }
```

### `POST /settings/reset`

Factory reset: clears the NVS `te` namespace and restores settings to compile-time defaults and clears every saved WiFi network and Actions list. **Servo min/max, face pose (`face_pose`), RGB LED mapping (`rgb_order`), and OLED rotation (`oled_rotate_180`) are kept.** Internal last-pose blob (`spose`) is cleared/reset with defaults. After reset, power-cycle (or press reset) so the device reopens setup AP mode and WiFi can be configured again; the servo, screen, and LED steps are pre-filled with the saved values and can be retuned. Until reboot, credentials are cleared in NVS but the radio may still be on the previous STA network. No body. Requires Bearer when auth is enabled. Same JSON shape as `GET /settings`.

The Config web UI clears the browser-stored Bearer token and shows a one-shot gate: power-cycle the device, then join the robot WiFi shown on the OLED and open the setup wizard. It does not poll for reconnect.

```bash
curl -X POST "http://tiny-engineer.local/settings/reset"
```

```json
{
  "ok": true,
  "sleep_timeout": 10,
  "hostname": "tiny-engineer",
  "volume": 70,
  "welcome": true,
  "serial_log": false,
  "push_button": false,
  "push_button_pin": 20,
  "mic": false,
  "mic_data_pin": 6,
  "mic_ptt_pin": 7,
  "lcd1602": false,
  "lcd1602_backlight_sleep": true,
  "lcd1602_welcome_hello": false,
  "lcd1602_boot": "none",
  "lcd1602_line1": "",
  "lcd1602_line2": "",
  "continuous_timeout": 5,
  "loading": "progress",
  "eyes_style": "classic",
  "access_token_set": false,
  "wifi_configured": false,
  "servo_mins": [80, 80, 80, 80, 80],
  "servo_maxs": [100, 100, 100, 100, 100],
  "rgb_order": "GRB",
  "oled_rotate_180": false,
  "face_pose": [],
  "wifi_networks": [],
  "reboot_required": true
}
```

NVS write failure → **400** `{"ok":false,"error":"factory reset failed"}`.

### `POST /test/audio`

Plays 500 / 700 / 1000 Hz on the MAX98357A (`runSoundTest()`).

```bash
curl -X POST http://tiny-engineer.local/test/audio
```

```json
{ "ok": true, "test": "audio" }
```

### `POST /test/audio/bell`

Plays `/bell.wav` from LittleFS (`playBell()`). Git source is [`assets/bell.wav`](../assets/bell.wav) (44100 Hz mono PCM); `pio run` downsamples it to 22050 Hz into `data/` for the filesystem image. After changing the asset, upload with `pio run -t upload` or `pio run -t uploadfs`. Do not edit `data/` by hand — the next build overwrites it.

```bash
curl -X POST http://tiny-engineer.local/test/audio/bell
```

```json
{ "ok": true, "test": "bell" }
```

If the WAV is missing or unreadable, returns **500** with `{"ok":false,"error":"bell playback failed"}`.

### `POST /test/screen`

OLED demo: title, `HELLO`, X in a box (`runOledTest()`). No-op if the panel is missing.

```bash
curl -X POST http://tiny-engineer.local/test/screen
```

```json
{ "ok": true, "test": "screen" }
```

### `POST /test/movement`

All five servos: per-joint mid → +0.5 → −0.5 → mid of the saved min/max (`runServoTest()`). Needs a strong 5 V supply — see [power.md](hardware/power.md).

```bash
curl -X POST http://tiny-engineer.local/test/movement
```

```json
{ "ok": true, "test": "movement" }
```

### `POST /test/led`

Onboard WS2812 on GPIO10: R → G → B → white → off (`runRgbTest()`), then fades back to the current animation color (see [RGB LED](#rgb-led)).

```bash
curl -X POST http://tiny-engineer.local/test/led
```

```json
{ "ok": true, "test": "led" }
```

### `POST /setup/servo`

Setup AP only. Slowly move one servo, or all five to 90°, using the full **0–180°** electrical range (no saved safe-range clamp). ~25°/s (`SERVO_CALIB_SPEED_DEG_S`). Used by the setup wizard for seating printed parts at 90° and for range finding. Handler blocks until the move finishes. Does **not** require Wi-Fi credentials. Outside provisioning → **400** `setup only in AP mode`.

JSON body: either `{"all": 90}`, or `index` + `angle`.

| Field | Type | Range |
| --- | --- | --- |
| `all` | integer | `90` (every joint to 90°) |
| `index` | integer | `0`–`4` (required with `angle` when `all` is omitted) |
| `angle` | number | `0`–`180` |

```bash
curl -X POST "http://192.168.4.1/setup/servo" -H "Content-Type: application/json" -d '{"all":90}'
curl -X POST "http://192.168.4.1/setup/servo" -H "Content-Type: application/json" -d '{"index":0,"angle":90}'
```

```json
{ "ok": true, "setup": "servo", "index": 0, "angle": 90 }
```

Wrong fields return **400** and do not move any servo:

| `error` | When |
| --- | --- |
| `setup only in AP mode` | Not in setup AP |
| `invalid all` | `all` present but not `90` |
| `invalid index` | `index` missing, not an integer, or outside `0`–`4` |
| `invalid angle` | `angle` missing, not a number, or outside `0`–`180` |

After STA is up, use `POST /test/servo` (clamped to saved min/max).

### `POST /setup/led`

Setup AP only. Holds the LED so provisioning dim-blue does not clobber the preview. Does **not** require Wi-Fi credentials. Outside provisioning → **400** `setup only in AP mode`.

Logical **color** (`R` / `G` / `B`) lights firmware red/green/blue using the saved `rgb_order`, or the `rgb_order` field if sent (wizard remap preview). Wire **byte** lights that WS2812 channel order-independent (`LED_COLOR_ORDER_RGB`, that channel 255). An empty body (neither `color` nor `byte`) releases the hold and restores dim blue. Do not send `color` and `byte` together.

| Field | Type | Range |
| --- | --- | --- |
| `color` | string | `R`, `G`, or `B` (logical; uses saved or `rgb_order`) |
| `rgb_order` | string | `RGB`, `RBG`, `GRB`, `GBR`, `BRG`, or `BGR` (optional with `color`) |
| `byte` | integer | `0`, `1`, or `2` |

```bash
curl -X POST "http://192.168.4.1/setup/led" -H "Content-Type: application/json" -d '{"color":"R","rgb_order":"GRB"}'
curl -X POST "http://192.168.4.1/setup/led" -H "Content-Type: application/json" -d '{"byte":0}'
curl -X POST "http://192.168.4.1/setup/led"
```

```json
{ "ok": true, "setup": "led", "color": "R" }
```

Wrong fields return **400** and do not change the hold:

| `error` | When |
| --- | --- |
| `setup only in AP mode` | Not in setup AP |
| `color and byte conflict` | Both `color` and `byte` present |
| `invalid color` | `color` not `R`, `G`, or `B` |
| `invalid rgb_order` | `rgb_order` present but not a valid permutation |
| `invalid byte` | `byte` not an integer `0`–`2` |

Save the labeled permutation with `POST /settings` `{"rgb_order":"GRB"}` (setup AP only). The saved order applies immediately to animation colors, boot status, halt blinks, and `POST /test/led`.

### `POST /setup/audio`

Setup AP only. Plays `welcome.wav` from LittleFS (`playWelcome()`, ~2.7 s). Same speaker gain as settings `volume`. No body. Does **not** require Wi-Fi credentials. Handler blocks until playback finishes. Outside provisioning → **400** `setup only in AP mode`. Missing/unreadable WAV → **500** `welcome playback failed`.

```bash
curl -X POST "http://192.168.4.1/setup/audio"
```

```json
{ "ok": true, "setup": "audio" }
```

After STA is up, use `POST /test/audio/bell` (or `/test/audio` for tones).

### `POST /setup/oled`

Setup AP only. Preview OLED 180° rotation without saving. Does **not** require Wi-Fi credentials. Outside provisioning → **400** `setup only in AP mode`.

`{"rotate_180": true}` applies `setRotation(2)` and draws `THIS WAY UP`. `{"rotate_180": false}` applies `setRotation(0)` and draws the same test. An empty body restores the saved rotation and the provisioning join-AP text.

| Field | Type | Range |
| --- | --- | --- |
| `rotate_180` | boolean | Leave out to restore the provisioning text |

```bash
curl -X POST "http://192.168.4.1/setup/oled" -H "Content-Type: application/json" -d '{"rotate_180":true}'
curl -X POST "http://192.168.4.1/setup/oled"
```

```json
{ "ok": true, "setup": "oled", "rotate_180": true }
```

Wrong fields return **400**:

| `error` | When |
| --- | --- |
| `setup only in AP mode` | Not in setup AP |
| `invalid rotate_180` | `rotate_180` present but not a boolean |

Save with `POST /settings` `{"oled_rotate_180":true}` (setup AP only). The saved value applies immediately and on the next boot.

### LCD 1602 extension (`/extensions/lcd1602/…`)

Waveshare LCD1602 I2C (AiP31068 @ `0x3E`; controllable backlight SN3193 @ `0x6B` or PCA9633 @ `0x60`, auto-detected) on the Extension I2C port. Off until `lcd1602` is true. Same access class as `POST /anim` (`Configured`). When the extension is off → **503** `extension disabled`. When on but the LCD (`0x3E`) does not ACK → text **POST**/`DELETE` **503** `lcd not found` (settings stay enabled); **GET** text still returns the cached logical state with **200**. When the LCD is up but neither backlight chip ACKs → brightness **POST** **503** `backlight not found`; **GET** brightness still returns the cached value with **200**. On PCA9633, brightness scales the base RGB color (`PWM = channel × brightness / 100`); use `/color` for base R/G/B. Color on SN3193 → **400** `rgb not supported`. When `lcd1602_backlight_sleep` is true, entering sleep (`sleep` anim or idle `sleep_timeout`) fades backlight to **0** over ~2 s; wakeup / wake-from-sleep fades to **100** over ~2 s (persists last state). When false, sleep/wake do not change backlight. When `lcd1602_welcome_hello` is true, every `welcome` animation overlays centered **HELLO** / **HUMAN**; text/clear during that overlay queues until welcome ends; `GET` text returns logical content (pending or pre-overlay), not HELLO. No outbound events.

#### `GET` / `POST` / `DELETE /extensions/lcd1602/text`

`GET` returns the full logical lines (not only the 16-column viewport), including when the LCD does not ACK (**200** cached state). `POST` / `DELETE` without an ACK → **503** `lcd not found`.

```json
{
  "line1": { "text": "HELLO", "align": "left" },
  "line2": { "text": "", "align": "left" }
}
```

`POST` accepts a partial JSON body. Omitted `line1` / `line2` leave that line unchanged. Each present line object needs `text` (0–64 bytes; empty clears the line; no C0 control bytes `0x00`–`0x1F`) and optional `align` (`left` / `right` / `center`, default **`left`**). Lines longer than 16 characters ignore align and marquee LTR.

```bash
curl -X POST "http://tiny-engineer.local/extensions/lcd1602/text" \
  -H "Content-Type: application/json" \
  -d '{"line1":{"text":"HELLO","align":"center"}}'
```

Wrong fields return **400** and do not change the display:

| `error` | When |
| --- | --- |
| `invalid text` | `text` missing, not a string, longer than 64 bytes, or contains a C0 control byte (e.g. `\n`) |
| `invalid align` | `align` present but not `left` / `right` / `center` |
| `invalid line` | `line1` / `line2` present but not a JSON object |
| `send at least one line` | Body has neither `line1` nor `line2` |
| `unknown field …` | Any key other than `line1` / `line2` |

`DELETE` clears both lines and leaves brightness unchanged.

#### `GET` / `POST /extensions/lcd1602/brightness`

`GET` → `{"brightness":50}` (cached logical value; **200** even when no backlight chip ACKs). `POST` body `{"brightness":0..100}` (0 = backlight off). On PCA9633, brightness scales the stored base color (default white `255,255,255`). Successful text/clear/brightness/color updates persist **last** state for `lcd1602_boot=last`.

```bash
curl -X POST "http://tiny-engineer.local/extensions/lcd1602/brightness" \
  -H "Content-Type: application/json" \
  -d '{"brightness":50}'
```

```json
{ "brightness": 50 }
```

Wrong fields return **400**:

| `error` | When |
| --- | --- |
| `invalid brightness` | `brightness` missing, not an integer, or outside `0`–`100` |
| `unknown field …` | Any key other than `brightness` |

Neither SN3193 nor PCA9633 ACK on **POST** → **503** `backlight not found`.

#### `GET` / `POST /extensions/lcd1602/color`

PCA9633 RGB modules only. `GET` → `{"r":255,"g":255,"b":255}`. `POST` body `{"r":0..255,"g":0..255,"b":0..255}` sets the base color (PWM scaled by current brightness).

```bash
curl -X POST "http://tiny-engineer.local/extensions/lcd1602/color" \
  -H "Content-Type: application/json" \
  -d '{"r":255,"g":128,"b":0}'
```

```json
{ "r": 255, "g": 128, "b": 0 }
```

Wrong fields or unsupported hardware return **400** / **503**:

| `error` | Status | When |
| --- | --- | --- |
| `invalid r` / `invalid g` / `invalid b` | **400** | Channel missing or not an integer `0`–`255` |
| `unknown field …` | **400** | Any key other than `r` / `g` / `b` |
| `rgb not supported` | **400** | Backlight is SN3193 (or other non-RGB chip) |
| `backlight not found` | **503** | No backlight chip ACK |

### `POST /servos/park`

Flash-safe park: stop the current animation, smoothly move every joint to its calibrated mid, persist the pose to NVS, and keep PWM enabled until the next reboot (skips idle limp). No body. Requires Bearer when auth is enabled. Available in setup AP and after provisioning (does not require a chosen connection mode).

```bash
curl -X POST "http://tiny-engineer.local/servos/park"
tiny-engineer park --transport serial
```

```json
{ "ok": true, "park": "servos", "hold": true }
```

Pose NVS write failure → **400** `{"ok":false,"error":"pose save failed"}` (PWM hold is still armed). Servo driver faulted (`i2c.pca9685.ok` false in [`GET /health`](#get-health)) → **503** `{"ok":false,"error":"servo driver down"}`: the joints did not move, so the pose is not saved and no PWM hold is armed. Details: [hardware/servos.md](hardware/servos.md#flash-safe-park).

### `POST /test/servo`

Smoothly move one servo to an angle at **~140°/s** (`SERVO_MAX_SPEED_DEG_S`) from its last commanded position. JSON body required. Handler blocks until the move finishes.

| Field | Type | Range |
| --- | --- | --- |
| `index` | integer | `0`–`4` |
| `angle` | number | `0`–`180` |

```bash
curl -X POST "http://tiny-engineer.local/test/servo" -H "Content-Type: application/json" -d '{"index":0,"angle":90}'
```

```json
{ "ok": true, "test": "servo", "index": 0, "angle": 90 }
```

Wrong fields return **400** and do not move any servo:

| `error` | When |
| --- | --- |
| `invalid index` | `index` missing, not an integer, or outside `0`–`4` |
| `invalid angle` | `angle` missing, not a number, or outside `0`–`180` |

Assembled robot: firmware clamps to the NVS min/max from setup (stock defaults in [robot-movement.md](robot-movement.md)); this route still accepts 0–180 and clamps. For unclamped assembly moves, use setup AP `POST /setup/servo`.

### `GET /anim`

Current animation name. Default at boot: `none`. No hardware side effects.

```bash
curl http://tiny-engineer.local/anim
```

```json
{ "ok": true, "animation": "none" }
```

| Field | Meaning |
| --- | --- |
| `animation` | `none`, `typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`, `ring`, `welcome`, `attention`, `error`, `abort`, `dead`, `wakeup`, or `sleep` |

### `POST /anim`

Request an animation switch. Each animation runs at least **1s**; if the current one is shorter than that, the switch waits until the hold ends. Rapid posts during the hold keep only the **latest** request. Response `animation` is the currently playing name (may still be the old one until the hold ends). Hand moves use speed-limited servo wrappers.

| Param | Type | Values |
| --- | --- | --- |
| `name` | string | `none`, `typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`, `ring`, `welcome`, `attention`, `error`, `abort`, `dead`, `wakeup`, `sleep` |

```bash
curl -X POST "http://tiny-engineer.local/anim?name=typing"
curl -X POST "http://tiny-engineer.local/anim?name=reading"
curl -X POST "http://tiny-engineer.local/anim?name=thinking"
curl -X POST "http://tiny-engineer.local/anim?name=talking"
curl -X POST "http://tiny-engineer.local/anim?name=listening"
curl -X POST "http://tiny-engineer.local/anim?name=ring"
curl -X POST "http://tiny-engineer.local/anim?name=welcome"
curl -X POST "http://tiny-engineer.local/anim?name=wakeup"
curl -X POST "http://tiny-engineer.local/anim?name=sleep"
curl -X POST "http://tiny-engineer.local/anim?name=attention"
curl -X POST "http://tiny-engineer.local/anim?name=error"
curl -X POST "http://tiny-engineer.local/anim?name=abort"
curl -X POST "http://tiny-engineer.local/anim?name=dead"
curl -X POST "http://tiny-engineer.local/anim?name=none"
```

```json
{ "ok": true, "animation": "typing" }
```

Eye detail below for `eyes_style=classic` (default). With `eyes_style=cover`, the same sequences drive full-half bars ([Cover eyes](#cover-eyes)). With `eyes_style=dots`, the same sequences drive 12×12 circles ([Dots eyes](#dots-eyes)). With `eyes_style=kawaii`, the same sequences move and blink a kawaii face whose expression follows the animation and whose mouth says the voice clips ([Kawaii eyes](#kawaii-eyes)). With `eyes_style=evil`, the same sequences drive solid white scowling silhouettes ([Evil eyes](#evil-eyes)). With `eyes_style=kaomoji`, faces follow [Kaomoji eyes](#kaomoji-eyes) instead of procedural blinks, glances, flicker, or X eyes. Servo/audio behavior is the same for every style.

Durations and quoted lines below are the stock clips in [`assets/`](../assets/). A filesystem built with `custom_audio_mod` can replace some of those WAVs. Phrase timing then follows that clip's `.cue` file on LittleFS (`/welcome.cue` and the same pattern for `attention`, `error`, `abort`, and `dead`). See [flash.md](flash.md).

| `name` | Behavior |
| --- | --- |
| `none` | Head/neck/body → mid; hands down (right `min`, left `max` — inverted scales). After all joints still for 2 s, PCA9685 PWM is full-off (servos limp; head may droop). Setup AP does not release PWM. |
| `typing` | **Continuous.** Alternating hands with randomness (15° band from hand limits). Head nods slowly on lowest 10° of head limits. Body sways ±5° around mid; neck counters opposite so head stays put. Runs until replaced, or until `continuous_timeout` triggers `attention`. Same-name re-`POST` refreshes that timeout without restarting motion. |
| `reading` | **Continuous.** Hands/body park as in `none`. Head nods on same lowest 10° band as typing, but slower. Neck sweeps ±10° around mid; right (angle down) slower than left (angle up). Occasional right-hand down-arrow bursts (1–3 presses, same 15° band as typing). Runs until replaced, or until `continuous_timeout` triggers `attention`. Same-name re-`POST` refreshes that timeout without restarting motion. |
| `thinking` | **Continuous.** Hands/body park as in `none`. Head (pitch) and neck (yaw) ease from the current pose into thinking poses (up + slight left/right). Move → pause → optional micro-adjust (sometimes chained) → pause; nearby pose drift with occasional larger shifts after ~2.2 s, more often over time. Axes stagger start/duration; no periodic sway. Runs until replaced, or until `continuous_timeout` triggers `attention`. Same-name re-`POST` refreshes that timeout without restarting motion. |
| `talking` | **Continuous.** Speaking fidget with no sound of its own. Also the default pose for [`POST /play`](#post-play). Via `/anim`, the head faces the user just above mid with soft random nods, slow neck drift, occasional small torso shifts, and occasional right-hand lifts. During `/play` with pose `talking`, motion follows speech energy from the PCM stream (no extra metadata): emphasis triggers nods, silence settles the pose, phrase starts may raise the hand or shift the torso (not both). **Classic eyes:** a little taller than idle; glances away when ambient or quiet, gaze locked on the listener while speech energy is high. Runs until replaced, or until `continuous_timeout` triggers `attention`. Same-name re-`POST` refreshes that timeout without restarting motion. |
| `listening` | **Continuous.** Looks at the user and stays there, with no sound. Head, neck and body move to the face-me pose (when unset: head `1/7`, neck `0`, body `0`, the same rest as `talking`). Hands park down and stay down. After that pose settles, the neck holds a small cock to one side (`±1/6` around the face neck, switching side every few seconds) and the head gives an occasional small nod (`1/5` above the face head) then returns. Offsets clamp to −1..1. **Classic eyes:** a little taller than idle, gaze held on the user, with a rare short glance that comes straight back. Runs until replaced, or until `continuous_timeout` triggers `attention`. Same-name re-`POST` refreshes that timeout without restarting motion. |
| `waiting` | **Continuous.** Impatient wait with no sound. The torso turns to the robot's left (body `+0.8`), the right hand parks at rest, and the left hand taps the desk in groups of three (each tap lifts 0.18–0.28 of its range, groups every 2.5–8 s at random). Every 3–7 s the head eases (1.4–2.3 s) to one of four wide corners, never the same one twice: down at the tapping hand (most often), up-left, up-right, or down-right. **Classic eyes:** glance to the same corner about 180 ms before the head gets there (±5 px sideways, 3 px up / 2 px down), a little wider looking up and a little lower looking down. The Claude Code hooks use it when Claude has waited about a minute for the user (`Notification` with `idle_prompt`). Runs until replaced, or until `continuous_timeout` triggers `attention`. Same-name re-`POST` refreshes that timeout without restarting motion. |
| `ring` | **One-shot** service-bell gesture; does not loop. Wind-up (body `min`, neck mid, head mid+10°, both hands `max`) → fast right-hand strike to `min+5°` with head to `min` → plays `bell.wav` once on strike (LittleFS; same `uploadfs` requirement as `/test/audio/bell`) → slower bounce to `min+20°` → return to `none` pose and stop. After completion, `GET /anim` reports `none`. |
| `welcome` | **One-shot** hello gesture synced to `welcome.wav` (~2.7 s). Right hand raises during "Hello, human.", holds through the pause, wiggles during "What are we building today?", then lowers. Head nods to mid+10° and returns. Plays automatically after successful Wi-Fi connect at boot; also via API. Requires `welcome.wav` on LittleFS (same `uploadfs` flow as `bell.wav`). After completion, `GET /anim` reports `none`. |
| `attention` | Friendly input-request gesture synced to `attention.wav` (~3.0 s, "pst... human.... you might want to take a look"). Moves into a calm prompt pose first (body/neck/head at the face-me pose when set, else centered body/neck and head slightly up; right hand raised partway), waits until all servos stop, then plays audio with light neck/head/hand motion during playback (whisper hold → lean toward user → glance/point on "take a look"). **Classic eyes:** phased blink/look cues during audio. After audio ends (or if audio fails to start), holds a gentle waiting loop for **1 minute** (soft head/neck drifts plus occasional slight right-hand waves), then returns to `none`. Requires `attention.wav` on LittleFS (same `uploadfs` flow as `bell.wav`). |
| `error` | Critical task-obstacle gesture synced to `error.wav` (~2.2 s, "Uh-oh. Human, we have a problem."). Moves into an obstacle-presenting pose first (body/neck angled toward the task, head concerned/down, right hand presenting the blocker, left hand indicating task area), waits until the pose settles, then plays audio with small nervous head/neck glances during playback. After audio ends (or if audio fails to start), holds a subtle blocked loop for **1 minute**, then returns to `none`. Requires `error.wav` on LittleFS (same `uploadfs` flow as `bell.wav`). |
| `abort` | **One-shot** resigned abort gesture synced to `abort.wav` (~2.5 s, "Fine. I didn't want to finish it anyway."). Raises both hands, lifts the head, and twists the neck sideways before audio starts. During playback it shrugs, dips the head, and adds a dismissive side twist. **Classic eyes:** matching glances/squints. Requires `abort.wav` on LittleFS (same `uploadfs` flow as `bell.wav`). After completion, returns to `none` pose and `GET /anim` reports `none`. |
| `dead` | **Hold.** Out-of-power: same obstacle pose as `error`, then `dead.wav` (~3.4 s, "Insufficient resources, shutting doooooowwwwnnnn..."). **Classic eyes:** failing-display flicker (irregular heights + brief blank pulses, denser near the end of the first line); at ~1.7 s ("shutting down") eyes squeeze nearly shut (~300 ms) while head/hands collapse over **~500 ms**, hold shut briefly (~200 ms), then snap to **X X** while the drawn-out shutdown still plays. If audio fails to start, collapse immediately. Stays with X eyes and pulsing red until another animation is requested. **Cover:** same flicker and squeeze as height changes, then both halves stay black (no X). **Dots:** same flicker and squeeze as circle size, then X marks in 12×12 boxes. **Kaomoji:** Sad face (no X). **Kawaii:** Sad face, then `x x` eyes during the X hold. Does not auto-return to `none`. Requires `dead.wav` on LittleFS. |
| `wakeup` | **One-shot** sleep-inertia wake (~5.5 s + settle), same sequence as boot `loading=sleep_inertia`. Plays only while asleep or entering sleep (`sleep` nod-off / OLED-off sleep). If already awake (or mid eye-open), request is a no-op: current animation stays, a pending `sleep` is cancelled, and the idle sleep timer resets; HTTP still returns success. **Classic eyes:** open over 2 s (cubic ease) from closed, two blinks at 2.4 s and 3.8 s. Head rises from chin-down with a fading neck wave. Always moves head/neck/hands when it plays (API path). After completion, `GET /anim` reports `none`. Does not play welcome audio — use `welcome` for that. |
| `sleep` | **One-shot** nod-off (~2 s). Lids droop toward nearly shut (0–0.7 s) while the head barely moves, then a small resist: lids ease back toward half open as the head starts down (0.7–1.1 s). Lids then shut and the head eases to chin-down (`SLEEP_HEAD_DOWN`, same pose `wakeup` starts from) by 2.0 s. OLED blanks when the lids hit shut (`DISPLAYOFF`). **Classic, cover, dots, kawaii:** that lid curve. **Kaomoji:** Sleep face during the close window, then blank. Same path as the idle `sleep_timeout`. Holds `sleep` until the head settles; then `GET /anim` reports `none` while the device stays asleep until another non-`sleep`/`none` animation wakes it. After the sleep pose is still for 2 s, PWM is full-off (same limp as `none`). |

#### Kaomoji eyes

When `eyes_style=kaomoji`, the OLED shows looping faces from the expression library (3 s / 30 frames). Mapping:

| Animation / phase | Face |
| --- | --- |
| `none` (idle), `waiting` | Idle |
| `typing`, `thinking` | Thinking |
| `reading`, `attention`, `listening` | Curious |
| `ring` | Surprise |
| `welcome`, `talking` | Happy |
| `error` | Angry |
| `abort` | Panic |
| `wakeup` | Sleepy |
| `sleep` / sleep-close | Sleep |
| sleep-open | Idle |
| `dead` | Sad |

#### Cover eyes

When `eyes_style=cover`, each eye is a solid white rectangle filling one half of the 128×32 panel (left `x=0`, right `x=64`, width 64). Open eyes are the full 32px tall, so a mask hole of any shape over that half stays lit. Animations keep the classic pose and blink timing, but only height changes: leftover rows are black on the top and/or bottom. A blink grows both margins. A look-up leaves more black on the bottom; a look-down leaves more on the top. Horizontal glance does not move the light. The `dead` X hold paints both halves black.

#### Dots eyes

When `eyes_style=dots`, each eye is a filled circle. At the classic open height the circle’s bounding box is 12×12 px, centered on the classic eye. Diameter scales with rendered height (`12 * height / 14`), so blinks, squints, wide looks, and the `dead` flicker shrink or grow the dots. Height 0 draws nothing (full blink or sleep close). Glance, scan, and look-up/down move the circle with the classic center. The `dead` X hold draws X marks in 12×12 boxes at those centers. Diameter is capped at the 32 px panel height.

#### Evil eyes

When `eyes_style=evil`, each eye is one solid white filled silhouette on black (no pupil, iris, outline, or separate brow stroke). The outer corner ends in a sharp tip higher than the rest of that eye; the inner corner sits lower and stays rounded. The top edge has a concave brow notch (scowl); the bottom edge is a smooth convex curve. Left and right are horizontal mirrors. At the default open pose the gap between the inner corners is roughly half an eye width. Animations keep the classic pose and blink timing: height tracks the rendered classic eye (closed height draws nothing), glances move both silhouettes with the classic centers, and the look stays menacing for every mode. The `dead` X hold draws X marks in boxes centered on those eyes instead of open silhouettes.

#### Kawaii eyes

When `eyes_style=kawaii`, each eye is a round eye about 23 px across with a big dark pupil and white catch-lights in it (one round light and two small dots). A small mouth sits between the eyes, with dithered blush under the outer corners. The classic pose still drives position, height, glances, and blinks, and the pupils look where its glances point: at the task or the human, up while thinking. Two animations lead the eyes themselves: `typing` reads code instead of following the typing jitter, and `ring` keeps the eyes full size instead of the classic small circles. Moods change pupil size (small when surprised or angry, large when sad). A pupil otherwise keeps its size: lids, smiles, and blinks cover it like eyelids, and a white rim always stays around it. A closed eye draws a `‿` lid line (`∩` while smiling). Each animation picks a mood, and the face eases into it. Eye size, happy crescents, and mouth opening use springs with a little overshoot. Shape changes that cannot morph (round eyes to `> <`, `x x`, or hearts) happen behind a quick blink.

While `welcome`, `attention`, `error`, `abort`, or `dead` plays its stock clip, the mouth says the words in sync (quoted below), closing on p, b, m, t, d, and k. A custom clip with its own `.cue` file says something else, so the mouth babbles through it instead.

| Animation / phase | Mood |
| --- | --- |
| `none` (idle) | Mostly a `ω` or `‿` smile. Every 4.5–10 s, a short accent: `^ ^` grin, a wink, excited (bigger eyes, hop, twinkles, open grin), or rarely heart eyes |
| `typing` | Mostly focused: lids slightly lowered, short mouth. The eyes read code: a few lines word by word, then a dart to another spot, and again. Now and then a pleased smile, a quick `^ ^` grin, or a wink; these come more often the longer it has been since an `error`, `abort`, or `dead` (most often after about 90 s) |
| `reading` | Mostly lids barely lowered, small `ω`. Now and then a pleased, happy read, an "ooh" (`o` mouth, wider eyes), or a grin; more often while work goes well |
| `thinking` | Mostly lids slightly lowered, wobbly mouth off to one side. Now and then an "aha!": eyes widen and look up, star glints, a little hop, open smile; then back to thinking |
| `ring` | A celebration, keyed to the bell's ding. Wind-up: a deep breath that deepens until the strike (the face rises, eyes widen, pupils tighten, cheeks flush, the mouth draws in a big `o`). The ding: an excited yell (eyes pop, huge open mouth) and stars burst from the outer sides of the eyes, swirling off-screen with trails that shorten as the bell fades. Only the pupils shake, with the bell's own loudness, from the strike to the last of the ring (about 1.4 s). Then a dreamy afterglow (half-closed happy eyes, `ω`). Without a bell clip the ding comes after 1.5 s |
| `welcome` | Excited; says "Hello, human. What are we building today?" |
| `attention` | Curious: slightly wide eyes, small `o`; says "Psst... human... you might want to take a look." |
| `error` | Angry: lids tilted down at the inner corners, frown; says "Uh-oh. Human, we have a problem." |
| `abort` | Panic: `> <` eyes, wavy mouth; says "Fine. I didn't want to finish it anyway." |
| `wakeup` | Sleepy: heavy lids, yawn |
| `talking` | The mouth talks in syllables, shaped as `ah` (tall), `ee` (wide), or `o` (round). With `/play` audio it opens with the speech loudness and changes shape on each syllable onset. Without audio it babbles in short phrases with pauses |
| `listening` | Curious: slightly wide eyes, small `o`. The pupils stay on the user |
| `waiting` | The idle smile (`ω`). The pupils follow the classic eyes to each corner the head looks at |
| `sleep` / sleep-close | Lids close, small `ω` |
| `dead` | Sad (lids tilted down at the outer corners, frown), then `x x` eyes during the X hold. Says "Insufficient resources... shutting doooowwwnnn" |

Wrong params return **400**:

| `error` | When |
| --- | --- |
| `missing name` | Query param `name` absent |
| `unknown animation` | `name` not `none`, `typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`, `ring`, `welcome`, `attention`, `error`, `abort`, `dead`, `wakeup`, or `sleep` |

### `POST /play`

Streams a WAV to the speaker while one animation runs, then returns to the continuous animation (`typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`) that was running before the request, otherwise to `none`. The body is played as it arrives, so clips of any length need no storage on the robot. The response comes when the clip ends.

| Part | Value |
| --- | --- |
| Path | `/play` runs `talking`; `/play/{name}` runs `talking`, `typing`, `reading`, `thinking`, `waiting`, or `none`. Animations with their own sound are rejected so two clips never overlap |
| Body | WAV, 16-bit mono PCM at 22050 Hz (the firmware `SAMPLE_RATE`). A body with `Content-Length` is read exactly to that length. `Transfer-Encoding: chunked` with no `Content-Length` plays as HTTP chunks arrive; the WAV `data` chunk size is `0` or `0xFFFFFFFF`. If both headers are present, `Content-Length` wins. An optional `tecu` chunk before `data` holds [voice cues](#voice-cues). Other chunks besides `fmt ` and `data` are skipped |
| `Authorization` | `Bearer <token>` when `access_token` is set |

The animation starts with the first audio sample, so a rejected request never moves the robot. While the clip plays the robot keeps its eyes, LED and sleep timer running, and the clip counts as activity. When the pose is `talking`, the firmware derives speech energy from the streamed PCM and drives reactive head/hand/eye motion; other poses ignore audio for motion.

```bash
curl -X POST http://tiny-engineer.local/play -H 'Content-Type: audio/wav' --data-binary @clip.wav
curl -X POST http://tiny-engineer.local/play/thinking -H 'Content-Type: audio/wav' --data-binary @hmm.wav
```

```json
{ "ok": true, "played_ms": 3000 }
```

The unified CLI wraps this for agents: `tiny-engineer play clip.wav [--name thinking]` ([integration.md](integration.md#1-unified-cli-default)). It sends `clip.cues` as [voice cues](#voice-cues) when that file is next to the WAV.

Errors arrive before any audio plays:

| Status | `error` | When |
| --- | --- | --- |
| `400` | `name must be talking, typing, reading, thinking, waiting or none` | `{name}` is unknown or has its own sound |
| `503` | `speaker failed` | The speaker I2S driver failed to restart after a microphone handoff. The busy lock is not taken. A later successful speaker restore clears it |
| `415` | `expected 16-bit mono PCM at 22050 Hz` | WAV format or sample rate differs |
| `415` | `not a WAV file`, `no audio data` | Body is not a RIFF/WAVE file, or has no `data` chunk |
| `400` | `bad cue line <n>: <reason>` | The `tecu` chunk breaks a [voice cue](#voice-cues) rule. `<n>` is the 1-based line in the chunk, `0` for the size and count limits |

#### Voice cues

A clip can carry timed moves, eye cues and pose changes, like the `.cue` phrase marks of the stock clips. Put the cue list (UTF-8 text) in a RIFF chunk with ID `tecu` **before** the `data` chunk. A `tecu` chunk after `data` is skipped. A body with no `tecu` chunk plays as before. The serial `play` op reads the same chunk. The CLI builds it from a `<clip>.cues` file next to the WAV.

One cue per line: `<ms>=<action> [key=value ...]`. `<ms>` is a whole number 0..600000: milliseconds from the first audio sample. Cues start on the audio clock, so a slow network does not move them. A cue starts with the 256-sample batch (about 12 ms) that holds its time, so it can be up to one batch plus the I2S buffer ahead of its sound. Times must not go down from one line to the next; equal times are fine. Text after `#` is a comment. Limits: 64 cues, 120 bytes per line, 8192 bytes per chunk.

| Action | Arguments | Effect |
|--------|-----------|--------|
| `move` | `<joint>=<value> ...` `ease=<ms>` `hold=<ms>` | Joints `head`, `neck`, `body`, `hand_left`, `hand_right`; value −1..1 in pose units ([robot-movement.md](robot-movement.md#voice-cue-moves)). `ease` 0..10000 (default `300`) is the travel time, unless the servo speed limit makes the move longer (`ease=0` = top speed); `hold` 0..60000 (default `500`) is the time at the target. Then the running animation takes the joint back |
| `blink` | none | One blink. It waits for a blink in progress, then for the eyes to be open 150 ms; blink cues that wait together give one blink, and one that cannot start within 1 s is dropped |
| `look` | `left` \| `right` \| `up` \| `down` \| `center`, `hold=<ms>` | Eyes look that way from the default pose (`center` = straight ahead), whatever glance the pose has (`hold` default `800`). Classic, dots and kawaii eyes; cover eyes show only `up` and `down`; kaomoji ignores it |
| `mood` | kawaii mood name or `auto`, `hold=<ms>` | Kawaii face mood (`hold` default `0`). `auto` gives the mood back to the animation. Names: `content`, `smile`, `grin`, `wink_left`, `wink_right`, `excited`, `love`, `focused`, `reading`, `thinking`, `surprised`, `curious`, `angry`, `panic`, `sleepy`, `sad`, `dizzy`, `talking`, `pleased`, `aha`, `suspense`, `yell`, `bliss`, `afterglow`. Other eye styles ignore it. While the pose is `talking`, the mouth still follows the audio |
| `pose` | `talking` \| `typing` \| `reading` \| `thinking` \| `waiting` \| `none` | Switch the running animation. Speech-energy motion runs while the pose is `talking`. After the clip the robot still goes back to the animation from before the request |

`hold=0` keeps a joint, look or mood until a later cue for the same joint (or a later `look` / `mood`) or the clip end. A cue moves only what it names: speech-energy motion and the pose's own motion go on for every other joint. When the clip ends, all holds end; a `look` or `mood` in the last ~70 ms may not show. A `blink` near the end still blinks after the clip. With a `Content-Length` upload the HTTP server waits inside its body read, so a network stall in the middle of the clip can make a hold last longer than `hold`.

```text
# hello.cues — "Hello! Let me think about that."
0=mood grin
300=move hand_right=0.7 ease=250 hold=600
1200=look left hold=500
1250=blink
1800=pose thinking
```

| Error reason | When |
|--------------|------|
| `bad time` | `<ms>` is not a whole number 0..600000 |
| `expected <ms>=<action>` | No `=` or no action |
| `time goes back` | Time lower than the line before |
| `unknown action`, `unknown joint`, `unknown direction`, `unknown mood`, `unknown pose`, `unknown key` | Name not in the table above (`asleep` is not a cue mood) |
| `repeated joint`, `repeated key` | Same joint or key twice on one line |
| `bad value`, `bad ease`, `bad hold` | Number format or range wrong (no exponents) |
| `move needs a joint`, `missing argument`, `extra argument` | Wrong argument count |
| `line too long`, `too many cues`, `cue chunk too big` | Limits above |
| `bad character` | A NUL byte in a line |

While a chunked body is open, and after playback has started:

| Status | `error` | When |
| --- | --- | --- |
| `409` | `preempted` | Push-to-talk cut the clip. The speaker stopped; the clip does not resume |
| `400` | `stream stalled` | No further body byte for 30 seconds. The speaker stops and the play busy lock is released. Other routes keep their existing read timeout. A stall before any sample does not change the animation |
| `400` | `bad chunked body` | `Transfer-Encoding` is not `chunked` and `Content-Length` is absent, or the chunked framing is invalid. Samples already accepted have played. A break before any sample does not change the animation |

## Errors

| Status | Body | When |
| --- | --- | --- |
| `400` | `{"ok":false,"error":"..."}` | Bad body or fields on `/settings`, `/settings/wifi`, `/test/servo` or `/setup/*`, bad `/anim` or `/play` params, or a bad `/play` voice cue chunk (see tables above) |
| `401` | `{"ok":false,"error":"unauthorized"}` | Access token configured and `Authorization: Bearer` missing or wrong |
| `404` | `{"ok":false,"error":"not found"}` | Unknown path |
| `415` | `{"ok":false,"error":"..."}` | `/play` body is not a supported WAV |
| `405` | `{"ok":false,"error":"method not allowed"}` | Wrong method on any known path, web panel pages included |

Test routes are **POST**. GET/prefetch would move hardware. `/anim` allows **GET** (read) and **POST** (set). `/auth` is **GET** only and always public.

## Behaviour

Test handlers **block** until the test finishes. The client waits. After each test, OLED returns to `ROBOT READY` plus IP (or `WIFI FAIL`).

`/anim` responses return immediately; typing motion runs in the main loop via non-blocking servo updates. Animation switches may defer up to 1s so the active animation holds its minimum duration; only the latest pending request is applied. Continuous animations (`typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`) that stay active longer than `continuous_timeout` minutes switch to `attention`, which holds ~1 minute then finishes to `none`. Re-`POST`ing the same continuous animation (e.g. `typing` while already `typing`) does not restart motion, but resets the continuous-timeout clock.

The onboard RGB LED follows the active animation (see [RGB LED](#rgb-led)).

`POST /play` holds the connection until the clip ends. A long live stream uses [`ws://<host>:81/play`](#websocket-wshost81play) and does not hold HTTP.

One request at a time — the Arduino `WebServer` is single-threaded. While `POST /play` streams, other HTTP requests wait. A `/play` WebSocket clip does not.

## RGB LED

Onboard WS2812 on **GPIO10** (`RGB_LED_PIN`). Byte order is the saved `rgb_order` setting (default **GRB**). Animation-driven colors are handled in [`src/hardware/rgb.cpp`](../src/hardware/rgb.cpp) and switch when `POST /anim` applies a new state (same 1s minimum hold as servos/eyes).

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

Boot uses dim green `(0, 32, 0)` as a status indicator during init. After `ROBOT READY`, the LED fades to white if `welcome` runs (Wi-Fi OK) or off if idle. Fatal PCA9685 / I2S errors hang and blink the LED red (1 = PCA9685 missing, 2 = I2S failed) — not animation-driven. See [boot-failure blink codes](hardware/testing.md#boot-failure-blink-codes).

`POST /test/led` runs a hardware colour cycle and then restores the current animation LED state.
