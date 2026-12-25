## Config and auth

Connection prefs live in the user config env (`~/.config/tiny-engineer/env` on macOS/Linux; `%APPDATA%\tiny-engineer\env` on Windows). Project `.env` can override. Load order: flag → process env → project `.env` → user env → defaults.

| Variable | Role |
| --- | --- |
| `TINY_ENGINEER_URL` | HTTP base URL |
| `TINY_ENGINEER_TRANSPORT` | `http` (default) or `serial` |
| `TINY_ENGINEER_PORT` | Serial port path when transport is serial |
| `TINY_ENGINEER_TOKEN` | Optional HTTP Bearer token |
| `TINY_ENGINEER_AI_USAGE_LCD` | `1` shows remaining Cursor or Claude Code plan budget on LCD1602 after a completed turn |

When `TINY_ENGINEER_TOKEN` is set, HTTP sends `Authorization: Bearer <token>`. Bearer is skipped when the URL came only from project `.env` and the token from user/process (request continues without Bearer; stderr warns). Serial transport never sends Bearer.

`setup` / `uninstall --global` write Cursor (`~/.cursor/hooks.json`), Claude Code (`~/.claude/settings.json`), and Codex (`$CODEX_HOME/hooks.json`, or `~/.codex/hooks.json` when `CODEX_HOME` is unset) user hooks. Antigravity and `--all` are not supported for `--global`. Interactive `setup` asks for hook scope and defaults to global; answer `project` to keep hooks in the project. `setup --yes` without `--global` writes project hooks. `uninstall` without `--global` removes only project hooks.

`rules add <type> -- <program> [args...]` stores an absolute program path. A relative program path is resolved from the current directory. The daemon does not search `PATH`. `sh -c` scripts see the login agent's PATH (`/usr/bin:/bin` on macOS and Linux), so call programs by absolute path there too. HTTP `anim` and hooks do not go through the daemon.
