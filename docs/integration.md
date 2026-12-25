# Integrating Tiny Engineer

Tiny Engineer is a desk robot controlled over **Wi‑Fi HTTP** and/or **USB serial**. Prefer the unified **`tiny-engineer` CLI** for Claude Code, Cursor, Codex, and Antigravity hooks. For custom agents, other IDEs, or scripts, call the **REST API** or the serial protocol.

HTTP: robot on the same network; base URL `http://tiny-engineer.local` (or OLED IP). API map: [`api.md`](api.md). Full HTTP reference: [`api/rest.md`](api/rest.md). Host CLI: [`api/cli.md`](api/cli.md). USB serial wire protocol: [`api/serial.md`](api/serial.md) (legacy map: [`serial.md`](serial.md)).

| Path | Best for | How |
|---|---|---|
| **`tiny-engineer` CLI** (default) | Claude Code, Cursor, Codex, Antigravity hooks | `tiny-engineer setup` → `hook <ide>` → anim over HTTP or serial ([`api/cli.md`](api/cli.md)) |
| **REST API** (advanced) | Custom agents, other IDEs, CI | `POST /anim?name=…` ([`api/rest.md`](api/rest.md)) |
| **USB serial** | No Wi‑Fi / USB-only device | `--transport serial` ([`api/cli.md`](api/cli.md); protocol [`api/serial.md`](api/serial.md)) |

```mermaid
flowchart TB
  subgraph preferred [Preferred]
    Setup["tiny-engineer setup"]
    Setup --> Hooks[IDE hook config]
    Hooks --> Cli["tiny-engineer hook ide"]
    Cli --> Anim["POST /anim"]
  end
  subgraph advanced [Advanced / custom]
    Script[Any script or IDE] --> Rest["POST /anim REST"]
  end
  Anim --> Robot[Tiny Engineer on Wi-Fi]
  Rest --> Robot
```

Prerequisites: flash firmware, join 2.4 GHz Wi-Fi, confirm `http://tiny-engineer.local/health` (or the OLED IP) responds.

---

## 1. Unified CLI (default)

Package: [`packages/tiny-engineer-cli`](../packages/tiny-engineer-cli/). Bin name: **`tiny-engineer`**.

Supported IDEs: **Cursor**, **Claude Code**, **Antigravity**, **Codex** — one CLI (`tiny-engineer setup` / `hook <ide>`). No separate per-IDE packages for new installs.

Maps IDE hook events to poses and POSTs `/anim`. Also installs/uninstalls hook entries, checks wiring (`doctor`), and can `anim` / `play` without writing your own HTTP client.

### Install / run

Published on npm as [`tiny-engineer`](https://www.npmjs.com/package/tiny-engineer) (no repo clone).

```bash
npx -y tiny-engineer --help
npx -y tiny-engineer setup
npx -y tiny-engineer setup cursor --yes
npx -y tiny-engineer doctor
```

- Cold `npx` can be slow: `setup` writes hook **`timeout` ≥ 30**.
- Connection prefs (transport, URL, port, token) live in **user config** (`~/.config/tiny-engineer/env` on macOS/Linux, `%APPDATA%\tiny-engineer\env` on Windows; override with `TINY_ENGINEER_CONFIG_DIR`). Setup never edits project `.env`.
- Load order: flag → process env → project `.env` (override) → user `env` → defaults. Setup and `doctor` warn when project `.env` overrides user config.
- Optional: `--url http://192.168.x.x` (default `TINY_ENGINEER_URL`, else `http://tiny-engineer.local`).
- Host transport: `--transport http|serial` or `TINY_ENGINEER_TRANSPORT` (setup writes this into user config). Default `http`. Distinct from the device AP **Connection** step (`link_mode`).
- Auth (HTTP only): if the device has an `access_token`, set `TINY_ENGINEER_TOKEN` (process env, user config, or project `.env` override). The CLI sends `Authorization: Bearer …`. A user/process token is not sent when the URL came only from project `.env` (request continues without Bearer; stderr warns). Serial skips Bearer.
- Prefer registry `npx` over `npx github:…` (SSH often fails in IDE hooks).

**This firmware repo (local CLI development):**

```bash
node packages/tiny-engineer-cli/bin/tiny-engineer.js setup
node packages/tiny-engineer-cli/bin/tiny-engineer.js doctor
```

That checkout is the `dev` channel. A registry install is the `npm` channel. See [Serial host daemon](#serial-host-daemon).

### Serial host daemon

Serial commands (`anim`, `play`, `watch`, `monitor`, settings, doctor, hooks, and the rest) auto-start `tiny-engineer daemon` and talk to it on a local socket, unless the daemon is disabled or the port is yielded. HTTP commands do not start it. Closing the terminal does not stop it. A live process is assured only after `tiny-engineer daemon install`.

`tiny-engineer daemon status` prints whether `daemon install` is on, whether the login wrapper is up, the host serial ports, which port the daemon has open, plus the channel and package root. Registry installs (`npx -y tiny-engineer`, or a global install) are `npm`. `node packages/tiny-engineer-cli/bin/tiny-engineer.js` from this repo is `dev`. A dev checkout replaces a running npm daemon. An npm command leaves a dev daemon running. `daemon restart` from the tree you want replaces a different checkout.

`tiny-engineer daemon release` frees the USB port and leaves the process running. It suspends serial reaction auto-open until `daemon start`, `daemon restart`, or a serial command. HTTP reactions stay connected. `tiny-engineer daemon disable` exits and stays down until `tiny-engineer daemon start`. `tiny-engineer daemon release --yield` keeps the process, refuses auto-start for 180 seconds, and does not reopen the port when that window ends (PlatformIO `pio run -t upload` clears that yield afterward via `daemon start`). `daemon stop` / `stop --yield` are deprecated aliases of `release` / `release --yield`. When serial reactions are armed (`rules.json` has a rule and the user transport is `serial`), `daemon start` and `daemon restart` open the USB port. Otherwise they leave it closed. `tiny-engineer daemon install` registers a per-user login wrapper (not a system-boot service) that restarts the process after a crash. `start --port` and `restart --port` are ignored while that wrapper is installed. The next open uses the command port, the cache, or autodetect. HTTP `anim` and hooks do not go through the daemon. Details: [`api/cli.md`](api/cli.md).

### Event rules

`tiny-engineer rules` maps a robot event to a host program. The file is `rules.json` beside the user env file. `rules add` does not run `daemon install`.

The default build does not emit events. Some extensions and mods may. The `button.click` example needs a producer such as the push-button extension (off until enabled; see [`api/websocket.md`](api/websocket.md#outbound-events)). The [bell button](../mods/bell_button/README.md) mod uses that extension.

```bash
tiny-engineer rules add button.click -- /usr/bin/open -a Music
tiny-engineer rules list
tiny-engineer rules remove 1
```

`add` stores the program as an absolute path. A relative path is resolved from the current directory. A bare name is resolved from `PATH` at that moment. An absolute path is stored as given. The daemon does not search PATH. `sh -c` scripts still see the login agent's PATH (`/usr/bin:/bin` on macOS and Linux), so those scripts must call programs by absolute path too. The reaction link follows the user-config transport, not a one-off `--transport` flag.

### Setup wizard

```bash
npx -y tiny-engineer setup                  # interactive: pick IDEs
npx -y tiny-engineer setup cursor --yes
npx -y tiny-engineer setup cursor --yes --global   # Cursor user hooks, every project
npx -y tiny-engineer setup claude-code --yes --global   # Claude Code user hooks, every project
npx -y tiny-engineer setup codex --yes --global         # Codex user hooks, every project
npx -y tiny-engineer setup --all --yes --url http://192.168.1.10
npx -y tiny-engineer doctor
npx -y tiny-engineer uninstall cursor --yes # remove only Tiny Engineer hook entries
npx -y tiny-engineer uninstall cursor --yes --global
npx -y tiny-engineer uninstall claude-code --yes --global
npx -y tiny-engineer uninstall codex --yes --global
```

`setup` merges hook commands into the project (Claude Code `.claude/settings.json`, Cursor `.cursor/hooks.json`, Codex `.codex/hooks.json`, Antigravity `.agents/hooks.json`) using `npx -y tiny-engineer hook <ide>` for Claude Code, Cursor, and Antigravity. Codex setup writes the Node binary that ran setup plus this CLI's `hook codex` entrypoint, because the Codex desktop `PATH` often omits `node` and `npx`. Setup writes connection prefs into **user config** (labeled as global vs project in the wizard). It does not delete foreign hooks and does not edit project `.env`. Uninstall removes hooks only (no `--purge-env`).

Interactive `setup` (no `--yes`) asks which IDE, then hook scope: `global` or `project`, default `global`. `--global` skips the scope question. `--global`, or answering `global`, writes Claude Code hooks to `~/.claude/settings.json`, Cursor hooks to `~/.cursor/hooks.json`, and Codex hooks to `$CODEX_HOME/hooks.json` (or `~/.codex/hooks.json` when `CODEX_HOME` is unset) instead of the project file, so they run in every local project. Antigravity, and `--all` (it includes Antigravity), exit with `not supported` and write nothing. `uninstall --global` removes Tiny Engineer entries from those user files only. Without `--global`, hooks stay project-local. Cursor runs user hooks and project hooks together when both files contain Tiny Engineer entries. Codex does the same when both user and project hooks are installed. After Codex setup, review the hooks in Codex (`/hooks` in the CLI, or Review hooks / Settings → Hooks in the desktop app) and mark them trusted. Codex skips new or changed hooks until that review. Interactive setup prints these rules under an `IMPORTANT` header and asks you to confirm you understand. A no answer shows the block again until you confirm. `--yes` prints the rules and does not prompt. Project Codex hooks also need a trusted project. User Codex hooks load in an untrusted project, but still need review. Codex hooks run in the Codex CLI and in the ChatGPT Desktop app in Work mode. Chat mode does not run hooks. Cursor user hooks start with cwd `~/.cursor/`, so a project `.env` is not loaded; the robot address still comes from user config. Hosted Cloud Agents do not load `~/.cursor/hooks.json`. Installing both `setup claude-code --global` and the Claude Code plugin fires each event twice. `TINY_ENGINEER_AI_USAGE_LCD=1` posts remaining plan budget to an enabled LCD1602 after a finished Cursor or Claude Code turn. `setup` asks for that flag only for those IDEs and prints their sign-in steps. Antigravity does not get the question. Cursor uses the account already signed in on the machine. Claude Code needs `/login` (not an API key). A missing login, HTTP 401, or HTTP 429 shows `CLAUDE BUDGET` / `LOGIN NEEDED` on the LCD.

This firmware repo already ships configs pointing at the **local** CLI bin for developing the package.

### Claude Code plugin (all projects)

Instead of `setup` per project, Claude Code can install the hooks once for every project as a plugin. This repo is a Claude Code plugin marketplace ([`.claude-plugin/marketplace.json`](../.claude-plugin/marketplace.json)). The `tiny-engineer` plugin brings the same 13 hook events as `setup claude-code` plus the [`tiny-engineer-play`](#speaking-through-the-robot-skill) skill. Run in a terminal:

```bash
npm i -g tiny-engineer
claude plugin marketplace add jamro/tiny-engineer --sparse .claude-plugin skills
claude plugin install tiny-engineer@tiny-engineer
```

`--sparse` makes Claude Code check out only the two folders the plugin needs (a few KB) instead of the whole repo with CAD, PCB, and firmware sources (over 200 MB). Restart Claude Code afterwards. Turn the plugin off or on with `/plugin`.

- The hooks run `tiny-engineer hook claude-code`, so the CLI must be on `PATH` (the `npm i -g` above, or a system package). Without it the hooks exit quietly and the robot stays still. They do not fall back to `npx`: Claude Code enforces no timeout on async hooks, and a stalled npm registry would leave one `npx` process behind per event. Connection prefs (URL, token, transport) come from the user config file described above, or from process env.
- A project whose `.claude/settings.json` or `.claude/settings.local.json` already has Tiny Engineer hooks (from `setup`, or this repo's dev hooks) keeps those, and the plugin stays quiet there, so events never fire twice.
- The skill is `/tiny-engineer:tiny-engineer-play` (plugin skills are namespaced). Claude also uses it when you ask the robot to say something.

### Hook smoke test

```bash
echo '{"hook_event_name":"stop"}' | npx -y tiny-engineer hook cursor
```

Cursor deep dive (event table, sample `hooks.json`): [`hooks.md`](hooks.md).

### Manual anim / play

```bash
tiny-engineer anim ring
tiny-engineer play /tmp/clip.wav
tiny-engineer play /tmp/clip.wav --name thinking
```

WAV for `/play`: 16-bit mono PCM at 22050 Hz. Details: [`api/rest.md`](api/rest.md#post-play).

**Voice cues.** Agents can write cue files with the shared [`tiny-engineer-play`](../skills/tiny-engineer-play/SKILL.md) skill below (cue rules in its [`cues.md`](../skills/tiny-engineer-play/cues.md)). Put a `clip.cues` file next to `clip.wav` to time moves, eye cues and pose changes to the words, like the `.cue` files of the stock clips. `play` checks it and sends it with the audio (HTTP and serial). Grammar and actions: [`api/rest.md`](api/rest.md#voice-cues).

```text
# clip.cues
0=mood grin
300=move hand_right=0.7 ease=250 hold=600
1200=look left hold=500
1800=pose thinking
```

```bash
tiny-engineer play clip.wav                       # uses clip.cues when it exists
tiny-engineer play clip.wav --cues other.cues     # another cue file
tiny-engineer play clip.wav --no-cues             # no cue file; WAV sent as it is
```

`--no-cues` only skips the cue file: a WAV that already holds a `tecu` chunk keeps its cues. A bad cue file stops the command with `file:line: reason` and sends nothing. The stock `.cue` phrase-mark files are never sent. Serial play adds the cues inside the daemon: after you update the CLI, run `tiny-engineer daemon restart` so an older daemon does not drop them.

### Speaking through the robot (skill)

Install the shared [`tiny-engineer-play`](../skills/tiny-engineer-play/SKILL.md) skill (`curl` + `POST /play`). It needs a text-to-speech tool (`espeak-ng` on Linux, `say` on macOS) and `ffmpeg`.

The skill's script reads the robot address and token only from the environment (`TINY_ENGINEER_URL`, default `http://tiny-engineer.local`, and `TINY_ENGINEER_TOKEN`). It does not read the user config that `tiny-engineer setup` writes. If your robot uses another address or an `access_token`, export both before you start the agent:

```bash
export TINY_ENGINEER_URL=http://192.168.x.x
export TINY_ENGINEER_TOKEN=your-access-token
claude
```

**Claude Code:** the [Claude Code plugin](#claude-code-plugin-all-projects) includes this skill.

**From a checkout.** The same skill works in Claude Code, Cursor, and Antigravity. A symlink follows whatever branch the checkout is on; copy the folder instead for a fixed version:

```bash
mkdir -p ~/.claude/skills && ln -s "$PWD/skills/tiny-engineer-play" ~/.claude/skills/                         # Claude Code
mkdir -p ~/.cursor/skills && ln -s "$PWD/skills/tiny-engineer-play" ~/.cursor/skills/                         # Cursor
mkdir -p ~/.gemini/antigravity/skills && ln -s "$PWD/skills/tiny-engineer-play" ~/.gemini/antigravity/skills/  # Antigravity
```

---

## 2. REST API (advanced / custom)

Call the board directly when you are not using the supported IDE hooks, or when you need full control of mapping and timing. Works with any AI IDE, CI, shell hooks, or plugin that can `POST` over HTTP.

### Main call

```bash
curl -X POST "http://tiny-engineer.local/anim?name=typing"
```

| `name` | Typical use |
|---|---|
| `typing` | Agent writing / editing / running tools |
| `reading` | Agent reading files / context |
| `thinking` | Agent reasoning / waiting on a long step |
| `listening` | User is speaking; robot faces them (face me) and nods |
| `ring` | Turn finished (attention ping) |
| `welcome` | Session start / greeting |
| `wakeup` | Sleep-inertia wake (eyes/head) |
| `sleep` | Force sleep (eye close + OLED off) |
| `waiting` | Turn finished and the user has not answered for a while (quiet, before `attention`) |
| `attention` | Needs user input |
| `error` / `abort` | Failure / cancel |
| `dead` | Out of power (`dead.wav`, then X X hold) |
| `none` | Idle / clear pose |

Firmware holds each pose ≥1s and keeps only the **latest** pending switch — spam-safe. Auth is optional: if you set an access token on the device, send `Authorization: Bearer <token>` (check `GET /auth` for `required`). Prefer short timeouts (e.g. 2s) and ignore network errors so the agent never stalls if the robot is offline.

### Minimal examples

**Shell**

```bash
curl -4 -sS -m 2 -X POST "http://tiny-engineer.local/anim?name=reading" >/dev/null || true
```

**JavaScript (Node 18+)**

```js
await fetch("http://tiny-engineer.local/anim?name=thinking", {
  method: "POST",
  signal: AbortSignal.timeout(2000),
}).catch(() => {});
```

**Python**

```python
import urllib.request
urllib.request.urlopen(
    urllib.request.Request(
        "http://tiny-engineer.local/anim?name=typing",
        method="POST",
    ),
    timeout=2,
)
```

Wire these into your IDE’s hook / plugin / lifecycle events (prompt submitted → `reading`, tool use → `typing`, turn end → `ring`, etc.). Mapping is yours; the robot only cares about `name`.

Health check (no motion):

```bash
curl http://tiny-engineer.local/health
```

Full route list (tests, servo, web UI, `/play`): [`api/rest.md`](api/rest.md).

---

## Which to choose?

- **Cursor / Claude Code / Antigravity / Codex** → unified CLI (`tiny-engineer setup`).
- **Custom agent, other IDE, CI, or no Node** → REST (`POST /anim`).
- Both paths hit the same firmware API; the CLI is a thin client.

---

## Deprecated bins

The old bins `tiny-engineer-cursor`, `tiny-engineer-antigravity`, and `tiny-engineer-claude-code` still run but are **deprecated**. Prefer `tiny-engineer` above. Migrate with `tiny-engineer setup`, then `tiny-engineer uninstall` to strip leftover hook entries. For custom mapping, use the [REST API](#2-rest-api-advanced--custom).

---

## Optional extras

Same `POST /anim` API. On macOS you can run a small host helper that POSTs `sleep` / `wakeup` when the screen locks or unlocks: [`macos-lock-unlock.md`](macos-lock-unlock.md). The robot does not need it.
