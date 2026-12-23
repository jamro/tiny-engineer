# Tasks

## 1. Codex hook mapping

- [x] 1.1 Add `packages/tiny-engineer-cli/src/integrations/codex/` with `map.js`, `index.js` (`parseHook`, empty `respond`, `hardExitAfterPost: true`), and register `codex` in `registry.js`. Verify `registry.test.js` lists `codex` and `npm test --prefix packages/tiny-engineer-cli -- test/registry.test.js` passes.
- [x] 1.2 Map Codex events to poses as in design.md: `SessionStart` (any source)→`wakeup`, never `welcome`; `UserPromptSubmit`→`reading`, `PreToolUse` `Bash`/`apply_patch`/`Edit`/`Write`→`typing`, unmapped tools skip, `SubagentStart`/`PreCompact`→`thinking`, `PermissionRequest`→`attention`, `Stop`→`ring`, `Interrupt`→`abort`, `SessionEnd`→`sleep`. Verify `test/map-codex.test.js` covers startup and at least one other `SessionStart` source, those other cases, plus empty or invalid stdin skip.

## 2. Install, global path, doctor, trust reminder

- [x] 2.1 Implement Codex `install.js` merge/uninstall for the nine mapped events: command handlers, `async: true` except `SessionEnd` `async: false`, timeout 30 except `SessionEnd`/`Interrupt` timeout 3, marker `hook codex`, keep unrelated hooks, reinstall rewrites an existing Tiny Engineer handler. Verify `test/install-codex.test.js` and `test/uninstall-codex.test.js`.
- [x] 2.7 Codex setup writes a PATH-safe command: pin the Node binary that ran setup and this CLI's `hook codex` entrypoint instead of bare `node` or `npx`. Verify `test/cli-path-codex.test.js` and `test/setup-codex.test.js`.
- [x] 2.2 Add a shared user-hooks path helper: non-empty `CODEX_HOME` → `$CODEX_HOME/hooks.json`, else home `.codex/hooks.json`. Wire project path `.codex/hooks.json`. Add `codex` to setup and uninstall `GLOBAL_HOOK_IDES`. Verify setup/uninstall tests: project write, `setup codex --global` writes only the user file, `CODEX_HOME` override, `uninstall codex --global`, and `--global` still rejects `antigravity` and `--all`.
- [x] 2.3 Update doctor: project `.codex/hooks.json`, `codex user:` line for the helper path, and `configHasHook` must not treat `codex` as Antigravity. Verify `test/doctor.test.js` for wired project hooks, default user path, and `CODEX_HOME`.
- [x] 2.4 After Codex setup and Codex dry-run, print the trust reminder (`/hooks`, Settings → Hooks; project scope also says the project must be trusted). Codex-only setup must not ask the LCD budget question. `setup --all --yes` without `--global` must install Codex. Verify setup tests for the reminder text, LCD skip, and `--all`.
- [x] 2.6 Interactive Codex setup prints the review rules under an `IMPORTANT` header and asks the user to confirm they understand, default no. A no answer reprints the block and asks again. `--yes` prints the rules and does not prompt. Verify setup tests for the confirm, the repeat path, and `--yes`.
- [x] 2.5 Commit repo dogfood `.codex/hooks.json` with the same events/timeouts/`async` flags and command `"$(git rev-parse --show-toplevel)/.codex/hooks/tiny-engineer-codex.sh"`. Verify the file exists, `SessionEnd` is not async, and every Tiny Engineer handler uses that wrapper.

## 3. Help, generated CLI docs, and user-facing copy

- [x] 3.1 Update `src/help/root.js`, `setup.js`, `uninstall.js`, and `doctor.js` so Codex is a supported IDE, `--global` names the Codex user hooks file, and hardcoded IDE lists include `codex`. Update `packages/tiny-engineer-cli/README.md` and `package.json` keywords. Verify `test/help.test.js` matches the new help text.
- [x] 3.2 Run `npm ci --prefix scripts/docs` if needed, then `node scripts/docs/render-api.js`. Verify `node scripts/docs/render-api.js --check` passes and generated `docs/api/cli.md` plus `web/docs/api/cli/index.html` list Codex.
- [x] 3.3 Update README, `docs/integration.md`, `docs/hooks.md` `--global` note, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, and `.cursor/rules/conventional-commits.mdc` so CLI-supported lists include Codex. Leave Cursor-only hook-body text, LCD copy, and plugin docs unchanged. Verify those files name Codex on the setup-supported lists.
- [x] 3.4 Update `web/index.html`, `web/landing-page.md`, `web/STYLE.md`, `web/build/setup/index.html`, `web/docs/api/index.html`, and `web/docs/faq/index.html` (JSON-LD and visible copy). FAQ Codex answer must tell users to run `tiny-engineer setup`. Windsurf stays POST-only. Verify the listed pages include Codex on setup-supported lists and the FAQ no longer describes a homemade notify script.
- [x] 3.5 Document that Codex hooks must be trusted and run in Codex CLI and ChatGPT Desktop Work mode, not Chat mode. Update `docs/integration.md`, `docs/getting-started.md`, setup help, the setup trust reminder, the FAQ Codex answer, and the public setup page. Verify those texts name Work mode, Chat mode, and trusted hooks.

## 4. Integration check

- [x] 4.1 Run `npm test --prefix packages/tiny-engineer-cli` and `node scripts/docs/render-api.js --check`. Confirm both pass and no skip wrapper was added for user+project double-fire.
