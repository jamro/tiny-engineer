// SPDX-License-Identifier: MIT

/** `tiny-engineer doctor --help` text. Shared by the CLI and docs/api/cli. */
export function doctorHelp() {
  return `Usage: tiny-engineer doctor [--transport http|serial] [--url] [--port]

Report robot transport/URL/token, user config path, project overrides, IDE hooks, Cursor, Claude Code, and Codex user hooks, and health.
`;
}
