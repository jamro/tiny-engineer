# Spec Delta

## MODIFIED Requirements

### Requirement: Setup writes connection keys only to user env
`tiny-engineer setup` MUST persist connection keys (`TINY_ENGINEER_TRANSPORT`, and when applicable `TINY_ENGINEER_URL`, `TINY_ENGINEER_PORT`, `TINY_ENGINEER_TOKEN`) only to the user `env` file. Setup MUST NOT create or modify the project `.env` for any reason. Setup MUST NOT prompt the user to choose global versus project storage for connection keys. IDE hook configuration MUST remain project-local unless the user passes `--global` or interactive setup answers `global`.

`--global` MUST write Cursor hooks only to the user file `~/.cursor/hooks.json` (home directory `.cursor/hooks.json` on every OS) and MUST NOT write that project's hook file. `--global` MUST write Claude Code hooks only to the user file `~/.claude/settings.json` (home directory `.claude/settings.json` on every OS) and MUST NOT write that project's `.claude/settings.json`. `--global` MUST write Codex hooks only to the user Codex hooks file and MUST NOT write that project's `.codex/hooks.json`. The user Codex hooks file MUST be `$CODEX_HOME/hooks.json` when `CODEX_HOME` is a non-empty path, otherwise `~/.codex/hooks.json` on macOS and Linux and `%USERPROFILE%\.codex\hooks.json` on Windows. `--global` with `antigravity` or `--all` MUST exit with status 1, an error whose text contains `not supported` and the rejected integration ids, and MUST NOT write hook files. `uninstall --global` removes Tiny Engineer entries from the Cursor, Claude Code, and Codex user files only. `uninstall --global` with `antigravity` or `--all` follows the same rejection rule and MUST NOT edit hook files.

#### Scenario: Global setup writes Cursor user hooks
- **WHEN** the user runs `setup cursor --global`
- **THEN** Cursor hook entries are merged into `~/.cursor/hooks.json` and the project `.cursor/hooks.json` is not created or modified

#### Scenario: Global setup writes Claude Code user hooks
- **WHEN** the user runs `setup claude-code --global`
- **THEN** Claude Code hook entries are merged into `~/.claude/settings.json` and the project `.claude/settings.json` is not created or modified

#### Scenario: Global setup writes Codex user hooks
- **WHEN** the user runs `setup codex --global` with `CODEX_HOME` unset
- **THEN** Codex hook entries are merged into `~/.codex/hooks.json` on macOS or Linux, or `%USERPROFILE%\.codex\hooks.json` on Windows, and the project `.codex/hooks.json` is not created or modified

#### Scenario: Global Codex setup follows CODEX_HOME
- **WHEN** `CODEX_HOME` is a non-empty path and the user runs `setup codex --global`
- **THEN** Codex hook entries are merged into `$CODEX_HOME/hooks.json` and the project `.codex/hooks.json` is not created or modified

#### Scenario: Global uninstall removes Codex user hooks
- **WHEN** the user runs `uninstall codex --global`
- **THEN** Tiny Engineer Codex entries are removed from the user Codex hooks file and the project `.codex/hooks.json` is not edited

#### Scenario: Global setup rejects Antigravity and all
- **WHEN** the user runs `setup` with `--global` and `antigravity` or `--all`
- **THEN** the command exits with an error containing `not supported` and the rejected ids, and no hook file is written

#### Scenario: HTTP setup persists to user env
- **WHEN** the user completes setup with HTTP transport and a base URL
- **THEN** the user `env` file contains `TINY_ENGINEER_TRANSPORT=http` and `TINY_ENGINEER_URL` for that URL, and project `.env` is not given those keys by setup

#### Scenario: Serial setup persists to user env
- **WHEN** the user completes setup with serial transport and an optional port
- **THEN** the user `env` file contains `TINY_ENGINEER_TRANSPORT=serial` and, if a port was provided, `TINY_ENGINEER_PORT`, without requiring a URL

#### Scenario: Setup leaves project env untouched
- **WHEN** setup completes in a project that already has a `.env` file
- **THEN** that project `.env` file is left byte-identical (setup does not create, truncate, or rewrite it)
