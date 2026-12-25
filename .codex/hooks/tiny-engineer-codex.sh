#!/usr/bin/env bash
# Resolve node (Codex desktop hooks often lack nvm on PATH), then run local CLI.
# Stdin is the Codex hook JSON — must stay intact for `hook codex`.

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CLI="$ROOT/packages/tiny-engineer-cli/bin/tiny-engineer.js"

if ! command -v node >/dev/null 2>&1; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    # shellcheck disable=SC1090
    . "$NVM_DIR/nvm.sh"
  fi
fi

if command -v node >/dev/null 2>&1; then
  exec node "$CLI" hook codex
fi

for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$HOME/.volta/bin/node"; do
  if [[ -x "$candidate" ]]; then
    exec "$candidate" "$CLI" hook codex
  fi
done

echo "tiny-engineer: node not found (Codex hooks have no nvm PATH)" >&2
exit 127
