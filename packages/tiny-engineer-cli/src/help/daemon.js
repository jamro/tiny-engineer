// SPDX-License-Identifier: MIT

/** `tiny-engineer daemon --help` text. Shared by the CLI and docs/api/cli. */
export function daemonHelp() {
  return `Usage: tiny-engineer daemon <start|release|disable|status|restart|install|uninstall|stop> [options]

Host session for this machine. Serial commands auto-start it unless disabled.
release closes the USB port and leaves the process up. disable exits.
The port stays closed until the next serial command.

  start [--port <path>]   Start unless already running. Clears disable and yield.
                          Opens the USB port when serial reactions are armed
                          (a rule in rules.json and user transport serial).
                          Otherwise the port stays closed.
                          --port is ignored while daemon install is on.
  release [--yield]       Close the USB port. Process stays up.
                          --yield refuses serial open for 180s (firmware upload).
                          Suspends serial reaction auto-open until start,
                          restart, or a serial command. HTTP reactions stay up.
  disable                 Exit and refuse auto-start until start.
  status                  Print pid, version, channel, package root, proto, and port.
  restart [--port <path>] Clear disable and yield, then start a fresh process.
                          Opens the USB port when serial reactions are armed.
                          --port is the port the new process opens next.
                          --port is ignored while daemon install is on.
  install                 Start the login wrapper for this user. Not a boot service.
  uninstall               Remove the login wrapper. Does not disable auto-start.
  stop [--yield]          Deprecated alias of release / release --yield.
`;
}
