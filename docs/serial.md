# USB serial control

Tiny Engineer can be driven over USB CDC (same port used for flash) with a framed protocol. Use this when corporate Wi‑Fi blocks the robot, or when the device is provisioned as **USB-only**.

## Two setup surfaces (do not conflate)

| Surface | Choice | Persists |
| --- | --- | --- |
| Device AP wizard (web UI) **Connection** step | `link_mode`: `wifi` \| `usb` | NVS on the robot |
| `tiny-engineer setup` | host transport: `http` \| `serial` | user config `env` (`TINY_ENGINEER_TRANSPORT`) |

- Device `link_mode=usb` skips STA and does not start HTTP. Completing USB-only in the setup wizard **stops the setup AP in-session** and unlocks full serial without a power-cycle. Escape USB-only only via **factory reset** (reopens setup AP). The web control panel stays available through [`tiny-engineer ui`](#web-control-panel-over-usb).
- Host transport is how the CLI/hooks talk to the robot. Default is `http`. Serial is opt-in via setup or env/flags.

## CLI transport

Resolution order: `--transport` → process/project/user `TINY_ENGINEER_TRANSPORT` → default `http`. No auto-probe between HTTP and serial. Project `.env` overrides user config when present.

```bash
tiny-engineer setup cursor --yes --transport serial
# writes TINY_ENGINEER_TRANSPORT=serial to user config (optional TINY_ENGINEER_PORT)

tiny-engineer anim ring --transport serial
tiny-engineer doctor --transport serial
tiny-engineer monitor          # prints LOG frames from the host daemon
tiny-engineer port             # serial ports and which one auto-detect would open
tiny-engineer reset --yes      # factory reset; confirm or --yes
tiny-engineer ui               # web control panel at http://localhost:8317
```

Serial port: `--port` / `TINY_ENGINEER_PORT`, else the cache, else autodetect (Espressif VID `303A` preferred). `tiny-engineer port` prints that choice and every host port's score. `tiny-engineer port --probe` asks the host daemon to `sync` candidates (same order: env, else cache then other scored paths). The CLI process does not open the tty for probe. Probe does not write the port cache. A successful probe may leave the daemon holding the winning port. If the daemon already holds a path, probe syncs that path only and skips the others. Disable and yield refuse probe like other serial commands. A successful serial open for normal robot ops still writes `serial-port.json` and drops it when open or `sync` fails.

## Web control panel over USB

A USB-only robot runs no HTTP server, so it cannot serve its web control panel. `tiny-engineer ui` serves the same panel from the host and passes each request to the robot over serial:

```bash
tiny-engineer ui                    # http://localhost:8317, Ctrl+C to stop
tiny-engineer ui --listen 9000      # another TCP port (0 picks a free one)
tiny-engineer ui --port /dev/ttyACM0
```

- The command always uses serial, whatever `TINY_ENGINEER_TRANSPORT` says. Requests go through the host daemon, so hooks and event rules keep the USB port while the panel is open.
- It listens on `127.0.0.1` only and takes no token: serial has no Bearer auth. It refuses a request whose `Host` is not `localhost` / `127.0.0.1`, and one whose `Origin` is another site, so a web page open in the same browser cannot drive the robot.
- The same address answers the HTTP API of [api.md](api.md) (`curl -X POST 'http://localhost:8317/anim?name=ring'`), mapped as in the table below. `/events` and `/mic` are not served; use `tiny-engineer watch` and `tiny-engineer record`.
- While the robot is in setup mode, or no robot answers on USB, the page says so and checks again every few seconds.
- The `/setup/*` routes answer **400** `setup only in AP mode`, as they do outside the setup AP. Servo ranges, screen rotation and RGB mapping are still set in the setup wizard on the robot's own Wi‑Fi (after a factory reset).

| HTTP route | Serial op |
| --- | --- |
| `GET /auth` | `sync` + `health` (`required` is always `false`) |
| `GET /health` | `health` |
| `GET /anim`, `POST /anim` | `anim.get`, `anim` |
| `GET /settings`, `POST /settings` | `settings.get`, `settings.set` |
| `POST /settings/reset` | `factory_reset` |
| `PUT /settings/wifi` | `settings.wifi` |
| `GET /settings/actions`, `PUT /settings/actions` | `actions.get`, `actions.set` |
| `POST /actions/test` | `actions.test` |
| `POST /test/audio`, `/test/audio/bell`, `/test/screen`, `/test/movement`, `/test/led` | `test` |
| `POST /test/servo` | `servo` |
| `POST /servos/park` | `servos_park` |
| `/extensions/<id>/<suffix>` | `ext` |
| `POST /play`, `POST /play/<name>` | `play` (WAV stream) |

**Older firmware.** `anim.get`, `settings.wifi`, the `actions.*` ops and the full `settings.get` / `settings.set` / `health` fields came with the panel. On firmware without them the panel still sets animations, moves servos, runs tests and saves the settings that firmware accepts over serial. Anything else answers **501** with a message to update the firmware, and `tiny-engineer ui` prints a warning at start.

The page is the `ui/` build. A repo checkout serves `ui/dist/index.html` (built by `pio run`, or `npm ci --prefix ui && npm run build --prefix ui`). The npm package ships its own copy.

## Host daemon

Serial commands share one host process, `tiny-engineer daemon`. The first serial command auto-starts it, unless the daemon is disabled or the port is yielded. Closing the terminal does not stop it. `watch` and `monitor` subscribe to that process. Ctrl+C on either one leaves the daemon running. A live process is assured only after `tiny-engineer daemon install` (login wrapper + crash restart). Without that, a crash stays down until the next serial command. USB unplug drops the port and the daemon reopens it when the device returns; it should not kill the process.

`tiny-engineer daemon release` closes the USB port and leaves the process running. The next serial command may open the port again. It also suspends serial reaction auto-open: the daemon does not take the port back for `rules.json` until `tiny-engineer daemon start`, `tiny-engineer daemon restart`, or a serial command opens it. `tiny-engineer daemon release --yield` leaves the process running, refuses serial open for 180 seconds, and does not reopen the port when that window ends. `tiny-engineer daemon start` clears a yield. When serial reactions are armed (at least one rule in `rules.json` and user transport `serial`), `start` and `restart` open the USB port. With no rules, or with transport `http`, they leave the port closed. HTTP reactions stay connected across `release` and `release --yield`. `tiny-engineer daemon disable` exits the process and refuses auto-start until `tiny-engineer daemon start`, which ends reactions until the next start. `daemon stop` / `stop --yield` remain deprecated aliases of `release` / `release --yield` (they print a one-line notice). HTTP `anim` and hooks do not go through the daemon.

`tiny-engineer daemon install` registers a per-user login wrapper. It is not a system-boot service. The wrapper restarts `daemon --serve` after a crash; launchd/systemd also bring the wrapper back after a non-zero exit (not after a clean `disable` / `uninstall`). Re-run `daemon install` after upgrading the CLI so the login unit picks up those restart flags. `tiny-engineer daemon uninstall` removes that wrapper and does not disable auto-start.

`tiny-engineer daemon status` prints whether `daemon install` is on, whether the login wrapper lock is up, the yield timer when a yield is active, plus pid, version, channel (`npm` or `dev`), package root, protocol, a short `source` prefix of the checkout content hash when channel is `dev`, port, reaction link, rule count, and the last reaction. It also lists the host serial ports and marks the one the daemon has open. The install / wrapper lines and the port list are there even when the process is down. `install: on` with `wrapper: down` means the supervisor died — run `tiny-engineer daemon start` (or `daemon install` again) to revive reactions. A registry install (`npx -y tiny-engineer` or a global install) is channel `npm`. Running `node packages/tiny-engineer-cli/bin/tiny-engineer.js` from this repo is channel `dev`. A dev checkout replaces a running npm daemon. A published npm command does not replace a dev daemon. The same npm version keeps the process that is already running. `daemon status` shows which one you have. `daemon restart` from the checkout you want replaces a different dev tree. A replace (and `daemon install` that replaces a live process) aborts an in-flight serial `play` so the new daemon can take the port; plain `daemon release` without `--yield` still refuses while play is active.

Before another program opens the USB serial device, run `tiny-engineer daemon release`. Firmware upload parks servos, then runs `tiny-engineer daemon release --yield` so auto-start stays off while the flash tool has the port. After a successful `pio run -t upload` (firmware and the LittleFS post-step), a post-script runs `tiny-engineer daemon start` to clear the yield and re-arm serial reactions. `tiny-engineer daemon start` also clears a yield by hand.

## Protocol overview

- **Framing:** COBS with `0x00` delimiter (vendored nanocobs on device).
- **Message header (7 bytes):** `type`, `ver`, `id` (u16 LE), `flags`, `len` (u16 LE), then payload.
- **Types:** req / res / log / evt / stream / sync. Control payloads are JSON; WAV play uses binary **stream** frames with a credit window.
- **Stream kinds:** data / credit / end / error / mic. Kind **5** (`mic`) is device-to-host PCM: the 4-byte stream header, then the same chunk as WebSocket `/mic` (`uint16` LE sequence, then s16le samples). No credit. A full CDC TX buffer drops that frame. Kind 5 does not complete a play credit wait. Play still uses data / credit / end / error. A play cut off by push-to-talk returns stream **error** text `preempted`. Rejected play chunks send **error** (reason text) instead of leaving the host blocked on credit wait. Firmware raises USB CDC RX/TX buffers so ~1 KB stream frames fit.
- **Provisioning:** while unprovisioned or in setup AP, only sync/ping and `servos_park`. Full API after a connection mode is chosen (Wi‑Fi or USB-only). Serial does **not** use Bearer auth.
- **Busy:** long play holds a global busy lock; a second play (HTTP or serial) gets `busy`.
- **Speaker:** if the speaker I2S driver failed to restart after the microphone, `play` returns `speaker failed` with status **503** and does not take the busy lock. HTTP `POST /play` uses the same error.

Ops (JSON `op`): `ping`/`sync`, `servos_park`, `anim`, `anim.get`, `settings.get`/`settings.set`, `settings.wifi`, `actions.get`/`actions.set`/`actions.test`, `ext`, `test`, `servo`, `health`, `factory_reset`, `play` / `play_end`, plus stream data/credit/error frames.

These ops share their fields, checks and error text with the HTTP routes of [api.md](api.md); a reply adds `ok` and the HTTP status as `code`:

| Op | Request fields | Reply | Same as |
| --- | --- | --- | --- |
| `anim.get` | none | `animation` | `GET /anim` |
| `settings.get` | none | every settings field | `GET /settings` |
| `settings.set` | any settings fields | every settings field | `POST /settings` |
| `settings.wifi` | `networks`: `[{ssid, password?}]` | every settings field | `PUT /settings/wifi` |
| `actions.get` | none | `actions` | `GET /settings/actions` |
| `actions.set` | `actions` | `actions` | `PUT /settings/actions` |
| `actions.test` | `type` | `type` | `POST /actions/test` |
| `health` | none | every health field | `GET /health` |

`settings.set` refuses an unknown field (`unknown field <name>`) and, like HTTP outside the setup AP, the setup-only fields: `servo_mins` / `servo_maxs`, `rgb_order`, `oled_rotate_180` and a `link_mode` change. `settings.wifi` saves the list untested; it applies after a reboot and only matters in Wi‑Fi mode. The access token is write-only here as well: replies carry `access_token_set`.

One reply fits one frame (2048 bytes of JSON). A reply that does not fit answers `response too large` with code **500**.

`ext` mirrors HTTP `/extensions/<id>/<suffix>`: `{ "op":"ext", "id":"lcd1602", "suffix":"text"|"brightness"|"color", "method":"GET"|"POST"|"DELETE", ...body }`. Same disabled/validation/hardware errors as HTTP. CLI: `tiny-engineer ext lcd1602 text|brightness|color …`.

## PlatformIO monitor

Stock PlatformIO serial monitor expects text. Framed COBS sessions look like noise. Prefer `tiny-engineer monitor` for LOG lines. The pre-upload step parks servos, then runs `daemon release --yield` so the host daemon releases the port for the flash tool. The post-upload step runs `daemon start` after LittleFS so event rules keep working. Close any other serial program before `pio run -t upload`. An optional PIO LOG filter is a follow-up, not required.

## Related

- HTTP API: [api.md](api.md)
- IDE hooks / CLI: [integration.md](integration.md)
- Settings / `link_mode`: [settings.md](settings.md)
