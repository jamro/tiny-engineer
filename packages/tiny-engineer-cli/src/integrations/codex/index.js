import {
  applyInstall,
  applyUninstall,
  configRelativePath,
  detect,
  planInstall,
  planUninstall,
} from "./install.js";
import { animationForEvent } from "./map.js";

/**
 * @param {string} stdinText
 * @returns {Record<string, unknown> | null}
 */
function parseStdinJson(stdinText) {
  if (!stdinText.trim()) return null;
  try {
    return JSON.parse(stdinText);
  } catch {
    return null;
  }
}

/** @type {import("../types.js").Integration} */
export const codex = {
  id: "codex",
  name: "Codex",
  hardExitAfterPost: true,

  /**
   * @param {string[]} _argv
   * @param {string} stdinText
   */
  parseHook(_argv, stdinText) {
    const event = parseStdinJson(stdinText);
    if (!event || typeof event !== "object") return null;

    const name = event.hook_event_name;
    if (typeof name !== "string" || !name) return null;

    return {
      event: name,
      tool: typeof event.tool_name === "string" ? event.tool_name : undefined,
      meta: {
        source: event.source,
        reason: event.reason,
        raw: event,
      },
    };
  },

  /**
   * @param {import("../types.js").HookInput} input
   */
  mapToAnim(input) {
    const raw = input.meta?.raw;
    if (raw && typeof raw === "object") {
      return animationForEvent(
        /** @type {Parameters<typeof animationForEvent>[0]} */ (raw),
      );
    }
    return animationForEvent({
      hook_event_name: input.event,
      tool_name: input.tool,
    });
  },

  // Codex adds SessionStart / UserPromptSubmit stdout to the model context.
  // Stop and Interrupt treat plain text as invalid. Keep stdout empty.
  respond() {},

  detect,
  configRelativePath,
  planInstall,
  applyInstall,
  planUninstall,
  applyUninstall,
};
