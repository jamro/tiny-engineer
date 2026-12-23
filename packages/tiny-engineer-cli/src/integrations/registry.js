import { antigravity } from "./antigravity/index.js";
import { claudeCode } from "./claude-code/index.js";
import { codex } from "./codex/index.js";
import { cursor } from "./cursor/index.js";

/** @type {Map<string, import("./types.js").Integration>} */
const byId = new Map([
  [cursor.id, cursor],
  [claudeCode.id, claudeCode],
  [antigravity.id, antigravity],
  [codex.id, codex],
]);

/**
 * @param {string} id
 * @returns {import("./types.js").Integration | undefined}
 */
export function get(id) {
  return byId.get(id);
}

/**
 * @returns {string[]}
 */
export function list() {
  return [...byId.keys()];
}

/**
 * @returns {import("./types.js").Integration[]}
 */
export function all() {
  return [...byId.values()];
}
