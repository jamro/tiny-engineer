import { isQuietFlag } from "../util/args.js";
import { ANTIGRAVITY_EVENTS } from "./antigravity/install.js";

/** @typedef {"cursor" | "claude-code" | "codex" | "antigravity"} HookIdeId */

const ANTIGRAVITY_EVENT_SET = new Set(ANTIGRAVITY_EVENTS);

/** Flags from parseCommonArgs that take a following value. */
const VALUE_FLAGS = new Set(["--url", "--transport", "--port"]);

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
 * @returns {boolean}
 */
function invokesHook(tokens, ideId) {
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i] === "hook" && tokens[i + 1] === ideId) {
      return trailingHookArgsOk(tokens, i + 2, ideId);
    }
  }
  return false;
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
  const tokens = commandTokens(command.trim());
  if (tokens.length === 0) return false;

  const legacy = LEGACY_BASENAMES[/** @type {HookIdeId} */ (ideId)];
  if (legacy && tokens.some((token) => legacy.has(tokenBasename(token)))) {
    return true;
  }

  if (!invokesHook(tokens, ideId)) return false;
  return tokens.some(identifiesTinyEngineerCli);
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
