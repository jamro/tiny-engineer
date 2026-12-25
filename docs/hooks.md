# Cursor hooks

Cursor is one IDE supported by the unified **`tiny-engineer` CLI**. Project hooks drive poses from Cursor agent events. Config: [`.cursor/hooks.json`](../.cursor/hooks.json). Install / overview: [`integration.md`](integration.md) (`npx -y tiny-engineer setup cursor`).

Published package: [`tiny-engineer` on npm](https://www.npmjs.com/package/tiny-engineer). Hook command: `npx -y tiny-engineer hook cursor`.

## Setup (this repo)

1. Flash firmware and join the board to Wi-Fi so `http://tiny-engineer.local` resolves.
2. Open this repo in Cursor (hooks run from the project root).
3. Enable **Hooks** in Cursor settings if they are off.
4. Use **Node.js 18+**.

Hooks in this repo call the **local** unified CLI via a portable wrapper (so CLI changes apply without waiting on npm, and without putting a machine-specific Node path in git):

```text
.cursor/hooks/tiny-engineer-cursor.sh
```

Cursor’s hook runner often has a thin `PATH` that omits nvm. Bare `node …` then fails with exit **127** / `command not found: node` while other hooks (e.g. [`log-event.sh`](../.cursor/hooks/log-event.sh)) still succeed. The wrapper sources nvm when needed, then falls back to common Homebrew/Volta locations, and `exec`s `packages/tiny-engineer-cli/bin/tiny-engineer.js hook cursor`.

Optional smoke test (robot should ring):

```bash
echo '{"hook_event_name":"stop"}' | .cursor/hooks/tiny-engineer-cursor.sh
echo '{"hook_event_name":"stop"}' | node packages/tiny-engineer-cli/bin/tiny-engineer.js hook cursor
node packages/tiny-engineer-cli/bin/tiny-engineer.js --help
```

Or run the wizard with an explicit local command:

```bash
node packages/tiny-engineer-cli/bin/tiny-engineer.js setup cursor --yes \
  --command 'node packages/tiny-engineer-cli/bin/tiny-engineer.js'
```

Cursor reloads `.cursor/hooks.json` on save. If a hook never fires or the robot stays still while event logging works, restart Cursor and check the **Hooks** output channel for exit 127 / `command not found: node`.

## Use in any Cursor project

Robot on Wi-Fi + Node 18+. Easiest:

```bash
npx -y tiny-engineer setup cursor --yes
npx -y tiny-engineer setup cursor --yes --global
```

`setup --yes` without `--global` writes that project’s `.cursor/hooks.json`. Interactive setup asks which IDE, then `global` or `project` (default `global`). `--global`, or answering `global`, writes `~/.cursor/hooks.json` so the same hooks run in every local Cursor project. Claude Code user hooks use `setup claude-code --global` (`~/.claude/settings.json`). Codex user hooks use `setup codex --global` (`$CODEX_HOME/hooks.json`, or `~/.codex/hooks.json` when `CODEX_HOME` is unset). Antigravity rejects `--global` (`not supported`). Or hand-edit that project’s `.cursor/hooks.json`. Use this command for every anim hook:

```text
npx -y tiny-engineer hook cursor
```

Use `timeout` **≥ 30** (cold `npx` can exceed 2s).

```json
{
  "version": 1,
  "hooks": {
    "sessionStart": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "beforeSubmitPrompt": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "afterAgentThought": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "preCompact": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "preToolUse": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "beforeReadFile": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "beforeShellExecution": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "afterShellExecution": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "beforeMCPExecution": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "afterMCPExecution": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "postToolUseFailure": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "subagentStart": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "afterFileEdit": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ],
    "stop": [
      {
        "command": "npx -y tiny-engineer hook cursor",
        "timeout": 30
      }
    ]
  }
}
```

Same command every time — no animation args. Cursor pipes event JSON on stdin; the CLI picks the pose.

Smoke test / help:

```bash
npx -y tiny-engineer --help
echo '{"hook_event_name":"stop"}' | npx -y tiny-engineer hook cursor
```

Optional robot URL:

```bash
npx -y tiny-engineer hook cursor --url http://192.168.1.10
```

`-y` skips the install prompt. First run downloads from the npm registry; later runs use the npx cache.

### Why not `npx -y github:jamro/tiny-engineer`?

That shorthand makes npm fetch via **SSH** (`git@github.com:…`). Cursor hooks often have **no SSH agent** → exit 128, silent fail. Use the published package: `npx -y tiny-engineer`.

## What ships in this repo

| Cursor event | Animation | When |
|---|---|---|
| `sessionStart` | `reading` | Cursor session starts |
| `beforeSubmitPrompt` | `reading` | You submit a prompt |
| `afterAgentThought` | `thinking` | Agent finishes a thinking block |
| `preCompact` | `thinking` | Context is about to compact |
| `preToolUse` (`Read`) | `reading` | Agent is about to read a file |
| `preToolUse` (edit/search/shell tools) | `typing` | Agent is about to write, shell, search, task, etc. |
| `beforeReadFile` | `reading` | File is about to be read |
| `beforeShellExecution` | `typing` | Shell command is about to run |
| `afterShellExecution` | `typing` | Shell command finished (`duration` excludes approval wait) |
| `beforeMCPExecution` | `typing` | MCP tool is about to run |
| `afterMCPExecution` | `typing` | MCP tool finished |
| `postToolUseFailure` | `none` | Tool failed / timed out / denied (mapped to `none` — Cursor fires many false positives) |
| `subagentStart` | `typing` | Subagent starts |
| `afterFileEdit` | `typing` | Agent finished an edit |
| `stop` (`status: completed` or missing) | `ring` | Agent turn completes |
| `stop` (`status: aborted`) | `abort` | Agent turn cancelled |
| `stop` (`status: error`) | `error` | Agent turn failed |

Each anim hook runs the same command with **no animation args**. Cursor pipes event JSON on stdin; the CLI reads `hook_event_name` (plus `tool_name` for `preToolUse`, `status` for `stop`), maps to a pose in [`packages/tiny-engineer-cli/src/integrations/cursor/map.js`](../packages/tiny-engineer-cli/src/integrations/cursor/map.js), and `POST`s `/anim?name=…` (2s HTTP timeout, exit 0). Optional `--url` overrides the default `http://tiny-engineer.local`. Events whose `conversation_id` or `generation_id` is `""` are skipped (no POST). Missing IDs still map.

If the robot has an `access_token` set, put the same value in `TINY_ENGINEER_TOKEN` (process env, user config from `tiny-engineer setup`, or project-root `.env` as an override). The CLI then sends `Authorization: Bearer <token>`. Without a token, no auth header is sent.

Config: [`.cursor/hooks.json`](../.cursor/hooks.json). Local anim hook: [`.cursor/hooks/tiny-engineer-cursor.sh`](../.cursor/hooks/tiny-engineer-cursor.sh). Event logging (separate): [`.cursor/hooks/log-event.sh`](../.cursor/hooks/log-event.sh).

## Notes

- Robot offline → hook still exits 0; no agent stall.
- Animation API holds each pose ≥1s and keeps only the latest pending switch — see [`api/rest.md`](api/rest.md).
- The onboard RGB LED follows the active animation (white for typing/reading/thinking/talking/listening/waiting/welcome/ring/wakeup, pulsing red for attention/error/dead, solid red for abort, off for `none`/`sleep`) with 1 s fades between non-pulse states — see [RGB LED](api/rest.md#rgb-led).
- After a completed turn, the CLI may update an enabled LCD1602 with remaining plan budget (`CURSOR BUDGET` or `CLAUDE BUDGET` / `NN.NN%`). **Opt-in:** `tiny-engineer setup` asks only when the selected IDE is Cursor or Claude Code, then prints that IDE's sign-in steps. Antigravity skips the question and ignores `--ai-usage-lcd` / `--no-ai-usage-lcd`. The same flag is `TINY_ENGINEER_AI_USAGE_LCD=1` in user config (`~/.config/tiny-engineer/env`). Cursor (`stop` → `ring`) uses the Cursor account already on this machine (`CURSOR_SESSION_TOKEN`, else Keychain `cursor-access-token`, else `cursorAuth/accessToken`). Claude Code (`Stop` → `ring`) needs `/login` in Claude Code (subscription login, not an API key); the hook reads Keychain `Claude Code-credentials`, else `~/.claude/.credentials.json`, and posts one remaining percent from the fullest window. Needs the lcd1602 extension and the lcd_cabinet mod. A missing `/login`, an HTTP 401, an HTTP 429, or a usage payload with no plan window posts `CLAUDE BUDGET` / `LOGIN NEEDED`. Slow usage API, disabled LCD, or robot errors stay silent and never change the hook exit code. Whichever IDE finishes last overwrites the two lines.
- To change the map, edit [`packages/tiny-engineer-cli/src/integrations/cursor/map.js`](../packages/tiny-engineer-cli/src/integrations/cursor/map.js), then run `node scripts/integrations/sync-maps.js`. The same script copies the Claude Code and Antigravity maps into their deprecated packages. CI runs `--check`.
- Custom agents or non-Cursor IDEs: call the [REST API](integration.md#2-rest-api-advanced--custom).
