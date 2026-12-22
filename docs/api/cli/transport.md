## Host transport and ports

Two setup surfaces (do not conflate):

| Surface | Choice | Persists |
| --- | --- | --- |
| Device AP wizard (web UI) **Connection** step | `link_mode`: `wifi` \| `usb` | NVS on the robot |
| `tiny-engineer setup` | host transport: `http` \| `serial` | user config `env` (`TINY_ENGINEER_TRANSPORT`) |

- Device `link_mode=usb` skips STA and does not start HTTP. Completing USB-only in the setup wizard **stops the setup AP in-session** and unlocks full serial without a power-cycle. Escape USB-only only via **factory reset** (reopens setup AP).
- Host transport is how the CLI/hooks talk to the robot. Default is `http`. Serial is opt-in via setup or env/flags.

Resolution order: `--transport` → process/project/user `TINY_ENGINEER_TRANSPORT` → default `http`. No auto-probe between HTTP and serial. Project `.env` overrides user config when present.

```bash
tiny-engineer setup cursor --yes --transport serial
tiny-engineer anim ring --transport serial
tiny-engineer doctor --transport serial
tiny-engineer monitor
tiny-engineer port
tiny-engineer reset --yes
```

Serial port: `--port` / `TINY_ENGINEER_PORT`, else the cache, else autodetect (Espressif VID `303A` preferred). `tiny-engineer port` prints that choice and every host port's score. `tiny-engineer port --probe` asks the host daemon to `sync` candidates (same order: env, else cache then other scored paths). The CLI process does not open the tty for probe. Probe does not write the port cache. A successful probe may leave the daemon holding the winning port. If the daemon already holds a path, probe syncs that path only and skips the others. Disable and yield refuse probe like other serial commands. A successful serial open for normal robot ops still writes `serial-port.json` and drops it when open or `sync` fails.

Stock PlatformIO serial monitor expects text. Framed COBS sessions look like noise. Prefer `tiny-engineer monitor` for LOG lines. The pre-upload step parks servos, then runs `daemon release --yield` so the host daemon releases the port for the flash tool. The post-upload step runs `daemon start` after LittleFS so event rules keep working. Close any other serial program before `pio run -t upload`.
