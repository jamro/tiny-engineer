import { isQuietFlag } from "../util/args.js";
import { ANTIGRAVITY_EVENTS } from "./antigravity/install.js";

/** @typedef {"cursor" | "claude-code" | "codex" | "antigravity"} HookIdeId */

const ANTIGRAVITY_EVENT_SET = new Set(ANTIGRAVITY_EVENTS);

/** Flags from parseCommonArgs that take a following value. */
const VALUE_FLAGS = new Set(["--url", "--transport", "--port"]);

const SHELL_INTERPRETERS = new Set(["bash", "sh", "zsh"]);

/** Node flags that do not take a value and still launch a following script. */
const NODE_BOOLEAN_FLAGS = new Set(["--no-warnings", "--trace-warnings", "--enable-source-maps"]);

/** Deprecated bins and repo dogfood wrappers, keyed by integration id. */
const LEGACY_BASENAMES = {
  cursor: new Set(["tiny-engineer-cursor", "tiny-engineer-cursor.sh", "tiny-engineer-cursor.js"]),
  "claude-code": new Set([
    "tiny-engineer-claude-code",
    "tiny-engineer-claude-code.sh",
    "tiny-engineer-claude-code.js",
  ]),
  // Codex never shipped a standalone bin; only the repo wrapper counts.
  codex: new Set(["tiny-engineer-codex.sh"]),
  antigravity: new Set(["tiny-engineer-antigravity", "tiny-engineer-antigravity.js"]),
};

/**
 * Split a hook command into shell-ish tokens, keeping quoted strings intact.
 * @param {string} command
 * @returns {string[]}
 */
function commandTokens(command) {
  /** @type {string[]} */
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match = re.exec(command);
  while (match) {
    tokens.push(match[1] ?? match[2] ?? match[3]);
    match = re.exec(command);
  }
  return tokens;
}

/**
 * True when `;`, `|`, backtick, `$(`, `&`, `>`, `<`, or a newline appear outside quotes.
 * @param {string} command
 * @returns {boolean}
 */
function hasUnquotedShellOperator(command) {
  /** @type {string | null} */
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    if (c === ";" || c === "|" || c === "`" || c === "&" || c === ">" || c === "<") return true;
    if (c === "\n" || c === "\r") return true;
    if (c === "$" && command[i + 1] === "(") return true;
  }
  return false;
}

/**
 * @param {string} token
 * @returns {string}
 */
function tokenBasename(token) {
  const normalized = token.replaceAll("\\", "/");
  const slash = normalized.lastIndexOf("/");
  return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

/**
 * @param {string} token
 * @returns {boolean}
 */
function identifiesTinyEngineerCli(token) {
  const base = tokenBasename(token);
  return base === "tiny-engineer" || base === "tiny-engineer.js" || base.startsWith("tiny-engineer@");
}

/**
 * @param {string} token
 * @returns {boolean}
 */
function isAssignment(token) {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(token);
}

/**
 * @param {string} token
 * @returns {boolean}
 */
function isNpxLauncher(token) {
  const base = tokenBasename(token);
  return base === "npx" || base === "npx.cmd";
}

/**
 * @param {string} token
 * @returns {boolean}
 */
function isNodeLauncher(token) {
  const base = tokenBasename(token).toLowerCase();
  return base === "node" || base === "node.exe";
}

/**
 * Index of the Tiny Engineer CLI token if this command actually launches it.
 * @param {string[]} tokens
 * @returns {number}
 */
function cliLaunchIndex(tokens) {
  let i = 0;
  while (i < tokens.length && isAssignment(tokens[i])) i++;
  if (tokens[i] === "env") i++;
  while (i < tokens.length && isAssignment(tokens[i])) i++;
  if (i >= tokens.length) return -1;

  if (isNpxLauncher(tokens[i])) {
    i++;
    while (i < tokens.length && tokens[i].startsWith("-")) i++;
    return i < tokens.length && identifiesTinyEngineerCli(tokens[i]) ? i : -1;
  }
  if (isNodeLauncher(tokens[i])) {
    i++;
    while (i < tokens.length && NODE_BOOLEAN_FLAGS.has(tokens[i])) i++;
    return i < tokens.length && identifiesTinyEngineerCli(tokens[i]) ? i : -1;
  }
  return identifiesTinyEngineerCli(tokens[i]) ? i : -1;
}

/**
 * @param {string} arg
 * @returns {boolean}
 */
function isEqualsValueFlag(arg) {
  return (
    (arg.startsWith("--url=") && arg.length > "--url=".length) ||
    (arg.startsWith("--transport=") && arg.length > "--transport=".length) ||
    (arg.startsWith("--port=") && arg.length > "--port=".length)
  );
}

/**
 * Skip parseCommonArgs flags. Returns the next index, or -1 if a value flag is incomplete.
 * @param {string[]} tokens
 * @param {number} start
 * @returns {number}
 */
function skipCommonFlags(tokens, start) {
  let i = start;
  while (i < tokens.length) {
    const arg = tokens[i];
    if (arg === "-h" || arg === "--help" || isQuietFlag(arg) || isEqualsValueFlag(arg)) {
      i++;
      continue;
    }
    if (VALUE_FLAGS.has(arg)) {
      const value = tokens[i + 1];
      if (!value || value.startsWith("-")) return -1;
      i += 2;
      continue;
    }
    break;
  }
  return i;
}

/**
 * Tokens after `hook <ideId>`: CLI common flags, plus one Antigravity event name.
 * @param {string[]} tokens
 * @param {number} start
 * @param {string} ideId
 * @returns {boolean}
 */
function trailingHookArgsOk(tokens, start, ideId) {
  let i = start;
  let sawAntigravityEvent = false;
  while (i < tokens.length) {
    const arg = tokens[i];
    if (ideId === "antigravity" && !sawAntigravityEvent && ANTIGRAVITY_EVENT_SET.has(arg)) {
      sawAntigravityEvent = true;
      i++;
      continue;
    }
    if (arg === "-h" || arg === "--help" || isQuietFlag(arg) || isEqualsValueFlag(arg)) {
      i++;
      continue;
    }
    if (VALUE_FLAGS.has(arg)) {
      const value = tokens[i + 1];
      if (!value || value.startsWith("-")) return false;
      i += 2;
      continue;
    }
    return false;
  }
  return true;
}

/**
 * @param {string[]} tokens
 * @param {string} ideId
 * @param {number} cliIndex
 * @returns {boolean}
 */
function invokesHook(tokens, ideId, cliIndex) {
  for (let i = cliIndex + 1; i < tokens.length; i++) {
    if (tokens[i] !== "hook") continue;
    const idIndex = skipCommonFlags(tokens, i + 1);
    if (idIndex < 0 || tokens[idIndex] !== ideId) return false;
    return trailingHookArgsOk(tokens, idIndex + 1, ideId);
  }
  return false;
}

/**
 * Known wrapper / deprecated bin as the executed command, optionally via bash/sh/zsh.
 * @param {string[]} tokens
 * @param {Set<string>} legacy
 * @returns {boolean}
 */
function isLegacyWrapperCommand(tokens, legacy) {
  let i = 0;
  while (i < tokens.length && isAssignment(tokens[i])) i++;
  if (i >= tokens.length) return false;
  if (legacy.has(tokenBasename(tokens[i]))) return true;
  if (!SHELL_INTERPRETERS.has(tokenBasename(tokens[i]))) return false;
  const next = tokens[i + 1];
  return Boolean(next && legacy.has(tokenBasename(next)));
}

/**
 * True for a Tiny Engineer hook invocation or a known wrapper / deprecated bin.
 * Substring hits in unrelated arguments do not count.
 * @param {unknown} command
 * @param {string} ideId
 * @returns {boolean}
 */
export function isOurHookCommand(command, ideId) {
  if (typeof command !== "string") return false;
  const trimmed = command.trim();
  if (!trimmed || hasUnquotedShellOperator(trimmed)) return false;
  const tokens = commandTokens(trimmed);
  if (tokens.length === 0) return false;

  const legacy = LEGACY_BASENAMES[/** @type {HookIdeId} */ (ideId)];
  if (legacy && isLegacyWrapperCommand(tokens, legacy)) {
    return true;
  }

  const cliIndex = cliLaunchIndex(tokens);
  if (cliIndex < 0) return false;
  return invokesHook(tokens, ideId, cliIndex);
}

/**
 * Collect `command` string fields from a hooks JSON value.
 * Metadata strings such as `description` are ignored.
 * @param {unknown} value
 * @param {string[]} [out]
 * @returns {string[]}
 */
function collectCommandFields(value, out = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectCommandFields(item, out);
    return out;
  }
  if (value && typeof value === "object") {
    const record = /** @type {Record<string, unknown>} */ (value);
    if (typeof record.command === "string") out.push(record.command);
    for (const [key, child] of Object.entries(record)) {
      if (key === "command") continue;
      collectCommandFields(child, out);
    }
  }
  return out;
}

/**
 * True when a hooks config object contains a Tiny Engineer command for `ideId`.
 * @param {unknown} existing
 * @param {string} ideId
 * @returns {boolean}
 */
export function configHasOurHookCommand(existing, ideId) {
  if (!existing || typeof existing !== "object") return false;
  return collectCommandFields(existing).some((command) => isOurHookCommand(command, ideId));
}
