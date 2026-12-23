// SPDX-License-Identifier: MIT

/** `tiny-engineer uninstall --help` text. Shared by the CLI and docs/api/cli. */
export function uninstallHelp() {
  return `Usage: tiny-engineer uninstall [ide...] [options]

Remove Tiny Engineer hook entries from the current project.
--global removes Claude Code entries from ~/.claude/settings.json, Cursor
entries from ~/.cursor/hooks.json, and Codex entries from
$CODEX_HOME/hooks.json or ~/.codex/hooks.json (antigravity and --all: not supported).
Only commands matching Tiny Engineer markers are removed; other hooks stay.
Config files are never deleted. Connection prefs (user config / .env) are not touched.

Options:
  --all              Target all integrations
  --yes, -y          Non-interactive (requires --all or ide args)
  --global           Claude Code ~/.claude/settings.json, Cursor ~/.cursor/hooks.json,
                     Codex $CODEX_HOME/hooks.json or ~/.codex/hooks.json.
                     Antigravity and --all are not supported
  --dry-run          Print plan without writing files
  -h, --help         Show this help

Examples:
  tiny-engineer uninstall
  tiny-engineer uninstall cursor --yes
  tiny-engineer uninstall cursor --yes --global
  tiny-engineer uninstall claude-code --yes --global
  tiny-engineer uninstall codex --yes --global
  tiny-engineer uninstall --all --yes --dry-run
`;
}
