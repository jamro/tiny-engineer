// SPDX-License-Identifier: MIT
import { DEFAULT_URL } from "../config/env.js";

/**
 * Main `tiny-engineer --help` text. Shared by the CLI and docs/api/cli.
 * Keep this module free of robot/daemon imports so docs scripts can load help
 * without installing serialport.
 * @param {string} [integrations] comma-separated ids (CLI passes registry.list())
 */
export function rootHelp(integrations = "cursor, claude-code, antigravity, codex") {
  return `Usage: tiny-engineer <command> [options]

Unified CLI for the Tiny Engineer desk robot.

Commands:
  setup [ide...]          Project hooks + user config (URL/transport/token).
                          --global writes Cursor hooks to ~/.cursor/hooks.json,
                          Claude Code hooks to ~/.claude/settings.json, and
                          Codex hooks to $CODEX_HOME/hooks.json or ~/.codex/hooks.json
  uninstall [ide...]      Remove Tiny Engineer hook entries (keeps other hooks).
                          --global removes those user-hook entries
  doctor                  Check transport, URL/token, user config, hooks, health
  hook <ide>              Read hook JSON from stdin, map to a pose, set anim
  anim <name>             Set animation pose
  play <clip.wav> [opts]  Stream WAV play (HTTP or serial credits)
  settings [get|set]      Read or write settings
  ext <id> …              Extension APIs (lcd1602 text/brightness)
  test <name>             Run hardware test (audio|bell|screen|movement|led)
  servo <index> <angle>   Move one servo (degrees)
  park                    Center servos and hold PWM (flash-safe)
  health                  Fetch health JSON/summary
  reset [--yes]           Factory-reset device (confirm or --yes)
  monitor                 Print serial LOG frames (via the host daemon)
  watch                   Print outbound events (WebSocket or serial Evt)
  record <file|->         Save microphone PCM (WAV, or raw s16le on -)
  rules list|add|remove   Run a host program when the robot emits an event
  port [--probe]          List serial ports and the auto-detect choice
  daemon start|release|disable|status|restart|install|uninstall|stop
                          Host session. release closes USB and stays up.
                          release --yield refuses serial open for 180s.
                          disable exits and refuses auto-start until start.
                          stop is a deprecated alias of release.

Options (most commands):
  --url <base>            Robot base URL (default: TINY_ENGINEER_URL, else ${DEFAULT_URL})
  --transport <http|serial>
                          Host transport (flag > TINY_ENGINEER_TRANSPORT > http)
  --port <path>           Serial port when transport is serial
  -q, --quiet, --silent   Suppress success/info lines; errors still print
  -h, --help              Show this help
  -v, --version           Print version and exit

Play options:
  --name <pose>           talking (default), typing, reading, thinking, waiting, none
  --cues <file>           Voice cue file (default: <clip>.cues next to the WAV, if present)
  --no-cues               Do not add a cue file (send the WAV as it is)

Config / auth:
  Connection prefs: user config env (~/.config/tiny-engineer/env; Windows %APPDATA%).
  TINY_ENGINEER_AI_USAGE_LCD=1 shows remaining Cursor or Claude Code plan budget
  on LCD1602 after a completed turn. setup asks only for those IDEs and prints
  their sign-in steps. Antigravity has no budget monitor. Needs lcd1602 and lcd_cabinet.
  setup/uninstall --global writes Cursor (~/.cursor/hooks.json), Claude Code
  (~/.claude/settings.json), and Codex ($CODEX_HOME/hooks.json or ~/.codex/hooks.json)
  user hooks. Antigravity and --all error (not supported).
  Interactive setup asks hook scope (default global). setup --yes without --global
  writes project hooks. uninstall without --global removes project hooks.
  Load: flag > process env > project .env > user env > defaults.
  If TINY_ENGINEER_TOKEN is set, HTTP sends Authorization: Bearer <token>
  (not sent when URL came only from project .env and token from user/process —
  request continues without Bearer; stderr warns).
  Serial transport skips Bearer auth.
  rules add <type> -- <program> [args...] stores an absolute program path.
  A relative program path is resolved from the current directory.
  The daemon does not search PATH. sh -c scripts see the login agent's PATH
  (/usr/bin:/bin on macOS and Linux), so call programs by absolute path there too.
  HTTP anim and hooks do not go through the daemon.

Output:
  Colors/icons when stdout/stderr is a TTY (disabled by NO_COLOR or TERM=dumb).
  hook                    File touches on stderr; robot errors swallowed (exit 0).
                          Antigravity always prints decision JSON on stdout.
  anim / play             Friendly one-line success; exit 1 on errors.

Integrations (hook <ide>):
  ${integrations || "(none)"}

Examples:
  tiny-engineer setup cursor --yes
  tiny-engineer setup cursor --yes --global
  tiny-engineer setup claude-code --yes --global
  tiny-engineer setup codex --yes --global
  tiny-engineer setup cursor --yes --transport serial
  tiny-engineer uninstall cursor --yes
  tiny-engineer uninstall cursor --yes --global
  tiny-engineer uninstall claude-code --yes --global
  tiny-engineer uninstall codex --yes --global
  tiny-engineer doctor
  tiny-engineer anim ring
  tiny-engineer settings get --transport serial
  tiny-engineer settings set --lcd1602=true
  tiny-engineer ext lcd1602 text set --line1=HELLO --align=center
  tiny-engineer reset --yes
  echo '{"hook_event_name":"stop"}' | tiny-engineer hook cursor
`;
}
