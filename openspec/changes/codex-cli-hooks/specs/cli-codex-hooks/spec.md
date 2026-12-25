# Spec Delta

## Purpose

Maps OpenAI Codex lifecycle hooks to Tiny Engineer poses through the unified CLI, so Codex users get the same setup, hook, uninstall, and doctor flow as other supported IDEs.

## ADDED Requirements

### Requirement: Codex is a first-class CLI integration
The CLI MUST register integration id `codex`. `tiny-engineer setup`, `uninstall`, `doctor`, and `hook codex` MUST treat Codex like the other registered IDEs. `setup --all` without `--global` MUST include Codex. Codex-only setup MUST NOT ask the LCD plan-budget question.

#### Scenario: Registry lists Codex
- **WHEN** the user runs `tiny-engineer --help` or `tiny-engineer hook` with no integration id
- **THEN** the available integration list includes `codex`

#### Scenario: Project setup all includes Codex
- **WHEN** the user runs `tiny-engineer setup --all --yes` without `--global`
- **THEN** Codex project hooks are installed along with the other registered IDEs

#### Scenario: Codex-only setup skips LCD budget
- **WHEN** the user runs interactive `tiny-engineer setup codex`
- **THEN** setup does not ask the LCD plan-budget question

### Requirement: Project Codex hooks use hooks.json
Project setup MUST merge Tiny Engineer command hooks into `.codex/hooks.json` and MUST NOT edit `config.toml` or user `notify` config. Existing unrelated hook entries MUST be kept. Re-running setup MUST NOT add a second Tiny Engineer command for an event that already has one.

#### Scenario: Project setup writes project hooks
- **WHEN** the user runs `tiny-engineer setup codex --yes` without `--global`
- **THEN** Tiny Engineer command hooks are merged into that project's `.codex/hooks.json`

#### Scenario: Existing Codex hooks stay
- **WHEN** `.codex/hooks.json` already has an unrelated command hook and the user runs project Codex setup
- **THEN** the unrelated hook remains and Tiny Engineer hooks are added

#### Scenario: Setup is idempotent
- **WHEN** project Codex setup already installed Tiny Engineer hooks and the user runs it again
- **THEN** each installed event still has one Tiny Engineer command

#### Scenario: Setup leaves Codex config.toml and notify alone
- **WHEN** Codex setup completes
- **THEN** `config.toml` and user `notify` config are unchanged

### Requirement: Installed handlers use bounded timeouts and SessionEnd stays sync
Each installed Tiny Engineer Codex handler MUST be a `command` hook. `SessionEnd` MUST set `async` false. Other installed events MUST set `async` true. Handlers for `SessionEnd` and `Interrupt` MUST set `timeout` to 3 seconds. Other installed events MUST set `timeout` to 30 seconds. Setup MUST install these events: `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `SubagentStart`, `PreCompact`, `PermissionRequest`, `Stop`, and `Interrupt`.

#### Scenario: Installed events and timeouts
- **WHEN** Codex setup writes handlers
- **THEN** each listed event has one Tiny Engineer command, `SessionEnd` has `async` false, the other listed events have `async` true, `SessionEnd` and `Interrupt` use timeout 3, and the other listed events use timeout 30

### Requirement: Codex reinstall rewrites existing Tiny Engineer handlers
Re-running Codex setup MUST rewrite an existing Tiny Engineer handler's command, `async`, and `timeout` to the current values. Setup MUST NOT add a second Tiny Engineer command for an event that already has one.

#### Scenario: Reinstall repairs a stale SessionEnd handler
- **WHEN** Codex hooks already contain a Tiny Engineer `SessionEnd` handler with `async` true and the user runs Codex setup again
- **THEN** that handler is rewritten with `async` false and setup does not add a second Tiny Engineer command for the event

### Requirement: Codex setup writes a PATH-safe hook command
Codex setup MUST write a hook command that does not depend on a bare `node` or `npx` name on the desktop `PATH`. The written command MUST invoke the Node binary that ran setup and this CLI's `hook codex` entrypoint, unless the user passed a command that already starts with an absolute Node path.

#### Scenario: Default Codex setup pins Node
- **WHEN** the user runs `tiny-engineer setup codex --yes` without `--command`
- **THEN** the installed Codex command uses the absolute Node path from setup and does not start with bare `node` or `npx`

### Requirement: Uninstall removes only Tiny Engineer Codex hooks
Project uninstall MUST remove Tiny Engineer Codex command entries from `.codex/hooks.json` and MUST leave other hooks. Uninstall MUST NOT delete the hooks file.

#### Scenario: Project uninstall strips Codex hooks
- **WHEN** `.codex/hooks.json` has Tiny Engineer Codex hooks and an unrelated hook, and the user runs `tiny-engineer uninstall codex --yes`
- **THEN** the Tiny Engineer commands are gone, the unrelated hook remains, and the file still exists

### Requirement: Hook stdin maps Codex events to poses
`tiny-engineer hook codex` MUST parse JSON stdin and map Codex lifecycle events to Tiny Engineer animation names. Invalid JSON or empty stdin MUST skip the animation and the process MUST exit 0. An event with no mapping MUST post no animation.

#### Scenario: Session start wakes up
- **WHEN** stdin is `SessionStart` with any `source`, including `startup`, `resume`, `clear`, `compact`, `fork`, or a missing source
- **THEN** the CLI posts animation `wakeup` and does not post `welcome`

#### Scenario: Prompt reads
- **WHEN** stdin is `UserPromptSubmit`
- **THEN** the CLI posts animation `reading`

#### Scenario: Shell or patch types
- **WHEN** stdin is `PreToolUse` with `tool_name` `Bash`, `apply_patch`, `Edit`, or `Write`
- **THEN** the CLI posts animation `typing`

#### Scenario: Unmapped tool is silent
- **WHEN** stdin is `PreToolUse` with a tool name other than `Bash`, `apply_patch`, `Edit`, or `Write`
- **THEN** the CLI posts no animation and exits 0

#### Scenario: Subagent or compact thinks
- **WHEN** stdin is `SubagentStart` or `PreCompact`
- **THEN** the CLI posts animation `thinking`

#### Scenario: Permission asks attention
- **WHEN** stdin is `PermissionRequest`
- **THEN** the CLI posts animation `attention`

#### Scenario: Stop rings
- **WHEN** stdin is `Stop`
- **THEN** the CLI posts animation `ring`

#### Scenario: Interrupt aborts
- **WHEN** stdin is `Interrupt`
- **THEN** the CLI posts animation `abort`

#### Scenario: Session end sleeps
- **WHEN** stdin is `SessionEnd`
- **THEN** the CLI posts animation `sleep`

#### Scenario: Bad stdin skips
- **WHEN** stdin is empty or not JSON
- **THEN** the CLI posts no animation and exits 0

### Requirement: Codex hooks fail open and keep stdout empty
A mapped pose MUST be posted with the existing hook transport. A robot error MUST NOT fail the hook. The process MUST exit 0 after a handled Codex hook. Stdout MUST stay empty so Codex does not treat hook output as model context or a Stop or Interrupt decision.

#### Scenario: Offline robot still exits 0
- **WHEN** a mapped Codex hook cannot reach the robot
- **THEN** the process exits 0 and stdout is empty

#### Scenario: Successful hook prints nothing on stdout
- **WHEN** `tiny-engineer hook codex` handles a mapped event
- **THEN** stdout is empty

### Requirement: Doctor reports Codex hook wiring
Doctor MUST report whether the project `.codex/hooks.json` contains a Tiny Engineer Codex hook. Doctor MUST also report the user Codex hooks file, using `$CODEX_HOME/hooks.json` when `CODEX_HOME` is set, otherwise the platform default user Codex hooks path.

#### Scenario: Doctor sees project Codex hooks
- **WHEN** the project `.codex/hooks.json` contains a Tiny Engineer `hook codex` command and the user runs doctor
- **THEN** doctor reports that Codex project hooks are wired

#### Scenario: Doctor names the user Codex hooks file
- **WHEN** the user runs doctor with `CODEX_HOME` unset
- **THEN** the Codex user-hooks line names `~/.codex/hooks.json` on macOS or Linux, or `%USERPROFILE%\.codex\hooks.json` on Windows

#### Scenario: Doctor follows CODEX_HOME
- **WHEN** `CODEX_HOME` is set and the user runs doctor
- **THEN** the Codex user-hooks line names `$CODEX_HOME/hooks.json`

### Requirement: Setup tells the user to trust Codex hooks
After writing Codex hooks, setup MUST tell the user that Codex skips untrusted hooks until they are reviewed and trusted, and MUST name `/hooks` in the Codex CLI and Settings → Hooks in the Codex desktop app. Setup MUST also say that Codex hooks run in the Codex CLI and in ChatGPT Desktop Work mode, and that Chat mode does not run hooks. For a project install, setup MUST also say that project hooks run only after the project is trusted.

#### Scenario: Project setup prints the trust reminder
- **WHEN** project Codex setup writes hooks
- **THEN** the output tells the user to review and trust hooks with `/hooks` or Settings → Hooks, that project hooks need a trusted project, and that Chat mode does not run hooks

#### Scenario: Global setup prints the hook trust reminder
- **WHEN** `setup codex --global` writes user hooks
- **THEN** the output tells the user to review and trust hooks with `/hooks` or Settings → Hooks, and that Chat mode does not run hooks

### Requirement: Interactive Codex setup requires an understanding confirm
Interactive Codex setup MUST print the review rules under an `IMPORTANT` header before writing hooks and MUST ask the user to confirm they understand. The confirm default MUST be no. A no answer MUST print the `IMPORTANT` block again and ask again. Setup MUST NOT write Codex hooks until the user confirms. `setup --yes` MUST print the rules and MUST NOT prompt.

#### Scenario: Interactive setup waits for understanding
- **WHEN** the user runs interactive Codex setup and confirms they understand the review requirement
- **THEN** setup continues and can write the Codex hooks

#### Scenario: Interactive setup repeats the notice until confirmed
- **WHEN** the user runs interactive Codex setup and answers no to the understanding confirm
- **THEN** setup prints the `IMPORTANT` review block again and asks again, and writes no Codex hook file until the user confirms

### Requirement: This repository dogfoods Codex hooks
The repository MUST include `.codex/hooks.json` that runs the local CLI `hook codex` from the git root through a wrapper that finds Node when Codex's `PATH` omits nvm.

#### Scenario: Repo dogfood command
- **WHEN** a contributor opens this repository
- **THEN** `.codex/hooks.json` invokes `.codex/hooks/tiny-engineer-codex.sh` from the git root, and that wrapper runs `packages/tiny-engineer-cli` with `hook codex`

### Requirement: User-facing copy lists Codex as setup-supported
CLI help, generated CLI docs, README, the integration guide, and public site pages that list setup-supported IDEs MUST include Codex. The FAQ answer about OpenAI Codex MUST tell users to run `tiny-engineer setup` instead of a homemade notify script. Windsurf and custom agents MAY stay on the POST-only path.

#### Scenario: Help and integration docs include Codex
- **WHEN** a user reads CLI help, generated CLI docs, the README, or `docs/integration.md`
- **THEN** Codex is listed as a `tiny-engineer setup` IDE

#### Scenario: FAQ points Codex users at setup
- **WHEN** a user reads the site FAQ answer about OpenAI Codex
- **THEN** the answer tells them to run `tiny-engineer setup`, mark the hooks trusted, and use Work mode rather than Chat mode, and does not instruct a homemade notify script

#### Scenario: Site IDE lists include Codex
- **WHEN** a user reads the home page, setup guide, or API docs intro that lists setup-supported IDEs
- **THEN** Codex appears on that list

### Requirement: Dual user and project hooks may both fire
When both user and project Codex hooks are installed, the CLI MUST still handle each invocation. The CLI MUST NOT add a skip wrapper that drops one of those invocations.

#### Scenario: Second matching hook still posts
- **WHEN** Codex runs the same Tiny Engineer command from both user and project hooks for one event
- **THEN** each invocation maps and posts independently
