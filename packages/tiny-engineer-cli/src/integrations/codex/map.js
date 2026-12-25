export const TYPING_TOOLS = new Set(["Bash", "apply_patch", "Edit", "Write"]);

const EVENT_ANIM = new Map([
  ["UserPromptSubmit", "reading"],
  ["SubagentStart", "thinking"],
  ["PreCompact", "thinking"],
  ["PermissionRequest", "attention"],
  ["Stop", "ring"],
  ["Interrupt", "abort"],
  ["SessionEnd", "sleep"],
]);

/**
 * Map a Codex hook payload to an animation name, or null to skip.
 * SessionStart always wakes up; Codex never posts welcome.
 * @param {{ hook_event_name?: string, tool_name?: string }} event
 * @returns {string | null}
 */
export function animationForEvent(event) {
  const name = event?.hook_event_name;
  if (!name) return null;

  if (name === "SessionStart") return "wakeup";

  if (name === "PreToolUse") {
    const tool = event.tool_name;
    if (typeof tool === "string" && TYPING_TOOLS.has(tool)) return "typing";
    return null;
  }

  return EVENT_ANIM.get(name) ?? null;
}
