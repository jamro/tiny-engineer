import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Default hook command for any project (npm registry). */
export const NPX_CLI = "npx -y tiny-engineer";

/**
 * Absolute path to this package's `bin/tiny-engineer.js` (local checkout / CLI development).
 * @returns {string}
 */
export function resolveCliBinPath() {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "..", "..", "bin", "tiny-engineer.js");
}

/**
 * Shell command that runs `hook <ide>`.
 * Default: `npx -y tiny-engineer hook <ide>` (published package).
 * Pass `binPath` for a local `node …/tiny-engineer.js hook <ide>` override.
 * @param {string} ideId
 * @param {string} [binPath]
 * @returns {string}
 */
export function hookCommandFor(ideId, binPath) {
  if (binPath) {
    return `node ${JSON.stringify(binPath)} hook ${ideId}`;
  }
  return `${NPX_CLI} hook ${ideId}`;
}

/**
 * Codex desktop often starts hooks without nvm/Homebrew on PATH.
 * Pin the Node binary that ran setup, and the local CLI file when present.
 * Only the default `npx -y tiny-engineer hook codex` launcher is rewritten;
 * an explicit `--command` override is left as written.
 * @param {string} command
 * @param {{ execPath?: string, binPath?: string }} [opts]
 * @returns {string}
 */
export function pathSafeCodexCommand(command, opts = {}) {
  const execPath = opts.execPath ?? process.execPath;
  const binPath = opts.binPath ?? resolveCliBinPath();
  const trimmed = String(command ?? "").trim();
  if (trimmed === `${NPX_CLI} hook codex`) {
    return `${JSON.stringify(execPath)} ${JSON.stringify(binPath)} hook codex`;
  }
  if (trimmed === "node" || trimmed.startsWith("node ")) {
    return `${JSON.stringify(execPath)}${trimmed.slice("node".length)}`;
  }
  return trimmed;
}
