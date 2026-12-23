# Design

## Context

See proposal.md for motivation and the delta specs for required behavior.

The unified CLI already registers Cursor, Claude Code, and Antigravity in `packages/tiny-engineer-cli/src/integrations/registry.js`. Each integration implements `parseHook`, `mapToAnim`, install/uninstall, and optional `respond`. `cli.js` reads hook JSON from stdin, maps a pose, and posts it fail-open. Claude Code keeps stdout empty and sets `hardExitAfterPost` so a timed-out `fetch` cannot linger.

Codex command hooks use the same Claude-shaped `hooks.json`: an event name, a matcher group, and handlers with `type`, `command`, optional `async`, and `timeout`. Project hooks live in `.codex/hooks.json` and load only for a trusted project. User hooks live in `$CODEX_HOME/hooks.json`, or `~/.codex/hooks.json` / `%USERPROFILE%\.codex\hooks.json` when `CODEX_HOME` is unset. Codex skips non-managed hooks until the user reviews them (`/hooks` in the CLI, Settings → Hooks in the desktop app). Matching hooks from several layers all run.

`--global` today allows only `cursor` and `claude-code` (`GLOBAL_HOOK_IDES` in setup and uninstall). Doctor reports those two user hook files and falls back to the Antigravity marker for any unknown id. LCD budget prompting is already limited to Cursor and Claude Code.

Codex `Stop` treats trimmed-empty stdout plus exit 0 as success. Plain text on `Stop` or `Interrupt` is invalid. Plain text on `SessionStart`, `UserPromptSubmit`, and `SubagentStart` becomes model context. `SessionEnd` always runs synchronously. Default timeout is 600s for most hooks; `SessionEnd` and `Interrupt` default to 1s and max out at 3s. HTTP anim posts abort at 2000 ms.

## Goals / Non-Goals

**Goals:**

- Add a Codex integration that reuses the Claude merge/uninstall shape and the existing hook runner.
- Resolve the Codex user hooks path from `CODEX_HOME`, then the platform default.
- Keep hook stdout empty and exit 0.
- Print a trust reminder after Codex setup.
- Update the listed docs, help, generated CLI pages, and public site copy.

**Non-Goals:**

- Codex plugin packaging, play-skill install, or LCD budget.
- Editing `config.toml` `[hooks]` or user `notify`.
- A skip wrapper for user+project double-fire.
- A standalone `tiny-engineer-codex` package.
- Changing the LCD spec.

## Decisions

### 1. Claude-shaped Codex folder, not a notify script

Add `packages/tiny-engineer-cli/src/integrations/codex/` with `index.js`, `map.js`, and `install.js`, then register it. Other IDEs keep the default `npx -y tiny-engineer hook <ide>` command. Codex setup rewrites a default `npx` or bare `node` command to the absolute Node binary that ran setup plus this CLI's `hook codex` entrypoint, because the Codex desktop `PATH` often omits nvm.

Alternative: keep the FAQ `notify` script. Rejected. `notify` is one user-level slot, fires only at turn complete, and cannot drive the other poses.

Alternative: write `[hooks]` in `config.toml`. Rejected. Codex warns when a layer declares both `hooks.json` and `[hooks]`, and `notify` / Computer Use already occupy user config on this machine.

### 2. Install only the mapped events, Claude-shaped handlers

Install `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `SubagentStart`, `PreCompact`, `PermissionRequest`, `Stop`, and `Interrupt`. Each handler is `{ "type": "command", "command": "...", "async": true, "timeout": 30 }`, except `SessionEnd` uses `async: false` and timeout 3, and `Interrupt` keeps `async: true` with timeout 3. Omit `matcher` so the CLI mapping decides. Merge like Claude for unrelated hooks, but reinstall rewrites an existing Tiny Engineer handler's command, `async`, and timeout. Uninstall still matches marker `hook codex`.

`async: true` keeps Codex moving on the other events. Codex always runs `SessionEnd` synchronously and reports a load issue when that handler asks for async, so `SessionEnd` must be sync. 30s matches the other CLI installs. Codex setup no longer relies on cold `npx` at hook time.

Alternative: matcher `Bash|apply_patch|Edit|Write` on `PreToolUse`. Rejected for this cut. Unmapped tools already skip inside the CLI, and a missing matcher cannot hide a renamed tool.

Alternative: Claude's timeout-less handlers. Rejected. Codex `SessionEnd` / `Interrupt` default to 1s, which is shorter than a cold CLI start plus the 2s HTTP abort.

### 3. Pose map follows Claude names, Codex tool names

| Codex event | Pose |
| --- | --- |
| `SessionStart` (any source) | `wakeup` |
| `UserPromptSubmit` | `reading` |
| `PreToolUse` `Bash`, `apply_patch`, `Edit`, `Write` | `typing` |
| other `PreToolUse` tools | skip |
| `SubagentStart`, `PreCompact` | `thinking` |
| `PermissionRequest` | `attention` |
| `Stop` | `ring` |
| `Interrupt` | `abort` |
| `SessionEnd` | `sleep` |

Codex `SessionStart` ignores `source` and never posts `welcome`. Claude startup→`welcome` is outside this change. Codex `SessionEnd` `reason` is currently always `other`, so there is no Claude-style `clear`/`resume` skip. Hosted `WebSearch` does not fire `PreToolUse`; the reading pose for a turn comes from `UserPromptSubmit`. Do not copy Claude `describeFiles`: Codex `apply_patch` input is patch text, not a `file_path`.

`parseHook` reads `hook_event_name`, `tool_name`, `source`, and `reason` from stdin JSON. Mapping does not use `source`. Invalid JSON returns null and the runner exits 0.

### 4. Empty stdout, fail-open, hard exit after post

`respond` is a no-op. Set `hardExitAfterPost: true` like Claude so an async Codex hook cannot sit on a hung connect. The runner already swallows robot errors. Do not print success lines on stdout.

Alternative: print `{}` on `Stop`. Rejected. Empty stdout is a documented success, and any extra text can fail `Stop` or `Interrupt`.

### 5. User path helper shared by setup, uninstall, and doctor

One helper returns the user Codex hooks file: non-empty `CODEX_HOME` → `join(CODEX_HOME, "hooks.json")`; else `join(home, ".codex", "hooks.json")`. Windows `home` is already `homedir()`, which is `%USERPROFILE%`. Add `codex` to both `GLOBAL_HOOK_IDES` sets. `--all --global` still fails because `--all` includes Antigravity.

Doctor reports project `.codex/hooks.json` through the registry, then a `codex user:` line for the helper path. Replace the Antigravity fallback in `configHasHook` so a Codex file is not treated as Antigravity if the `hook codex` marker check ever changes. Detect Codex when `.codex` or `.codex/hooks.json` exists.

Tests pass `home` and can set `CODEX_HOME` in the process env for that case.

### 6. Trust reminder after Codex setup, including dry-run

After a successful Codex install, and in the dry-run plan, print that Codex skips new or changed hooks until review and trust, name `/hooks` and Review hooks or Settings → Hooks, say a later hook change needs another review, and for project scope also say the project must be trusted. User scope says the hooks still need review in an untrusted project. Also say Codex hooks run in the Codex CLI and in ChatGPT Desktop Work mode, and that Chat mode does not run hooks. Interactive setup prints the same rules under an `IMPORTANT` header before writing and asks the user to confirm they understand, default no. A no answer reprints the block and asks again. `--yes` prints the rules and does not prompt. Other IDEs stay unchanged.

### 7. Repo dogfood uses the git root

Commit `.codex/hooks.json` with the same events, `async` flags, and timeouts as setup. Command:

```text
"$(git rev-parse --show-toplevel)/.codex/hooks/tiny-engineer-codex.sh"
```

The wrapper sources nvm when `node` is missing, then falls back to Homebrew or Volta, and runs the local CLI. Codex may start from a subdirectory, so the git root is the stable path. Contributors still have to trust the project and the hooks before they fire.

### 8. Copy inventory is implementation, generated CLI pages follow help

Update help modules first (`root`, `setup`, `uninstall`, `doctor`), then run `node scripts/docs/render-api.js`. Hand-edit only source docs and site pages.

MUST add Codex to CLI-supported lists:

- `README.md` Works with / Default CLI lines
- `docs/integration.md` supported IDE lists and a `setup codex --global` example
- `docs/hooks.md` `--global` note
- `packages/tiny-engineer-cli/README.md`
- `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/conventional-commits.mdc` package lists
- `web/index.html` IDE line and the POST-only Codex sentence
- `web/landing-page.md` CLI-supported line and POST-only sentence
- `web/STYLE.md` integrations list
- `web/build/setup/index.html` project-hooks sentence
- `web/docs/api/index.html` intro
- `web/docs/faq/index.html` JSON-LD and visible FAQ: built-in tools list, and the Codex answer rewritten to `tiny-engineer setup`

Leave unchanged: Cursor-only body of `docs/hooks.md`, Claude plugin docs, LCD copy, waiting/Notification REST text, FAQ Cursor smoke, informal macos-lock-unlock notes, `.claude-plugin/`, archived OpenSpec. Windsurf stays POST-only. `cli-ai-usage-lcd` stays Cursor/Claude only.

## Risks / Trade-offs

- [Untrusted project or unreviewed hooks stay dark] → Trust reminder after setup. Prefer `--global` in docs because user hooks still load in an untrusted project, then still need `/hooks` review.
- [User and project hooks both fire] → Accepted for this change. Docs may mention the double pose; no skip wrapper.
- [Cold `npx` plus HTTP abort exceeds the 3s `SessionEnd`/`Interrupt` cap] → Cap those handlers at 3s and keep the HTTP abort at 2s. Fail-open still exits 0. Dogfood uses local `node`, which is faster.
- [Codex PATH may omit `node`] → Setup pins the absolute Node binary. Dogfood uses a Cursor-style wrapper.
- [`configHasHook` currently falls back to the Antigravity package marker] → Check `hook codex` and stop using Antigravity as the unknown-id fallback.
- [Help fallback strings still list three IDEs] → `rootHelp()` uses `registry.list()` at runtime; update the default argument and the hardcoded setup/uninstall/`--yes` error strings.
- [Generated `docs/api/cli.md` and `web/docs/api/cli/index.html` drift] → Render after help edits; do not edit those files by hand.

## Migration Plan

No stored Tiny Engineer state to migrate. Users run `tiny-engineer setup codex` or `setup codex --global`, then review hooks in Codex. Rollback is `tiny-engineer uninstall codex` or `uninstall codex --global`. Existing Cursor, Claude Code, and Antigravity installs stay as they are.

## Open Questions

None. Double-fire, dogfood, `--global` path, timeout caps, and the docs/web inventory were already decided.
