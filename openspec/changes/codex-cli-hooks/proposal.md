# Proposal

## Why

Codex is listed as a POST-only agent. Codex now exposes lifecycle command hooks with JSON on stdin, the same shape the unified CLI already maps for Claude Code. Codex users should get poses from `tiny-engineer setup` without writing a hook script.

## What Changes

- Add Codex as a first-class `tiny-engineer` integration: `setup`, `hook codex`, `uninstall`, and `doctor`.
- Project hooks live in `.codex/hooks.json`. `--global` writes `$CODEX_HOME/hooks.json`, or `~/.codex/hooks.json` when `CODEX_HOME` is unset.
- Map Codex events to poses and POST `/anim` (or serial) with the existing fail-open hook path. Keep stdout empty. After setup, tell the user to review and trust the hooks in Codex.
- Ship this repo's dogfood `.codex/hooks.json` pointing at the local CLI.
- Update CLI help, generated CLI docs, integration docs, README, agent briefs, and the public site so Codex is on the CLI-supported IDE list. Rewrite the FAQ Codex answer from a homemade `notify` script to `tiny-engineer setup`.
- Double-firing when both user and project Codex hooks are installed is accepted in this change. No skip wrapper.

Out of scope: Codex plugin, `tiny-engineer-play` skill install for Codex, LCD plan-budget readout, `notify` config, editing `config.toml` `[hooks]`, a deprecated standalone `tiny-engineer-codex` package.

## Capabilities

### New Capabilities

- `cli-codex-hooks`: Codex lifecycle hooks mapped to Tiny Engineer poses through the unified CLI, including install/uninstall, event mapping, fail-open posting, trust reminder, dogfood config, and user-facing docs/site copy that lists Codex as a setup-supported IDE.

### Modified Capabilities

- `cli-user-config`: `--global` also writes and removes Codex user hooks. `--global` with `antigravity` or `--all` still fails. Codex alone is allowed with `--global`.

## Impact

- CLI: `packages/tiny-engineer-cli/src/integrations/codex/`, `registry.js`, setup/uninstall/doctor wizards, help modules, tests.
- Repo dogfood: `.codex/hooks.json`.
- Docs: `docs/integration.md`, `docs/hooks.md` (`--global` note), `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/conventional-commits.mdc`, CLI package README. Generated `docs/api/cli.md` and `web/docs/api/cli/index.html` after `node scripts/docs/render-api.js`.
- Public site: `web/index.html`, `web/landing-page.md`, `web/STYLE.md`, `web/build/setup/index.html`, `web/docs/api/index.html`, `web/docs/faq/index.html`.
- No firmware or HTTP API change. LCD budget spec stays Cursor/Claude only; Codex-only setup already skips that question.
