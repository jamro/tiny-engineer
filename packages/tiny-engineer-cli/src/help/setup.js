// SPDX-License-Identifier: MIT

/** `tiny-engineer setup --help` text. Shared by the CLI and docs/api/cli. */
export function setupHelp() {
  return `Usage: tiny-engineer setup [ide...] [options]

Merge Tiny Engineer hook commands into the current project (project-local).
Interactive setup asks which IDE, then hook scope (global or project, default global).
--yes skips that question. --global skips it and writes user hooks:
Claude Code ~/.claude/settings.json, Cursor ~/.cursor/hooks.json,
Codex $CODEX_HOME/hooks.json or ~/.codex/hooks.json
(antigravity and --all: not supported).
Codex skips new or changed hooks until you review and trust them with /hooks in the CLI, or Review hooks / Settings → Hooks in the desktop app. Project hooks also need a trusted project. Codex hooks run in the Codex CLI and in ChatGPT Desktop Work mode. Chat mode does not run hooks. Interactive setup prints these rules under an IMPORTANT header and asks you to confirm you understand. A no answer shows the block again. --yes prints the rules and does not prompt.
Connection prefs (transport, URL, port, token, optional LCD AI budget) go to user config (global).
LCD AI budget (TINY_ENGINEER_AI_USAGE_LCD) is offered only for Cursor and Claude Code.
Antigravity and Codex skip the question and ignore --ai-usage-lcd / --no-ai-usage-lcd.
Enabling prints the sign-in steps for the IDE you picked. Cursor uses the account
already signed in on this machine. Claude Code needs /login (a subscription login,
not an API key). Both need the lcd1602 extension and the lcd_cabinet mod.

Options:
  --all                   Install all integrations (claude-code, cursor, codex, antigravity)
  --yes, -y               Non-interactive (requires --all or ide args); keeps existing user config on conflict
  --global                Claude Code ~/.claude/settings.json, Cursor ~/.cursor/hooks.json,
                          Codex $CODEX_HOME/hooks.json or ~/.codex/hooks.json.
                          Antigravity and --all are not supported
  --dry-run               Print plan without writing files
  --transport <http|serial>
                          Host transport for user config (default: http)
  --url <base>            Robot URL when transport is http (user config)
  --port <path>           Optional serial port when transport is serial (user config)
  --token <value>         Optional HTTP access token (user config; omit to skip)
  --ai-usage-lcd          Cursor or Claude Code only. Enable LCD AI budget and print sign-in steps
  --no-ai-usage-lcd       Cursor or Claude Code only. Disable LCD AI budget
  --command <prefix>      Override CLI launcher; must identify as Tiny Engineer
                          (default: npx -y tiny-engineer)
  -h, --help              Show this help

Examples:
  npx -y tiny-engineer setup
  npx -y tiny-engineer setup cursor --yes
  npx -y tiny-engineer setup cursor --yes --global
  npx -y tiny-engineer setup claude-code --yes --global
  npx -y tiny-engineer setup codex --yes --global
  npx -y tiny-engineer setup --all --yes --url http://192.168.1.10
  npx -y tiny-engineer setup cursor --yes --transport serial
  npx -y tiny-engineer setup cursor --yes --ai-usage-lcd
  tiny-engineer setup --dry-run
  tiny-engineer setup cursor --yes --command 'node packages/tiny-engineer-cli/bin/tiny-engineer.js'
`;
}
