import test from "node:test";
import assert from "node:assert/strict";
import { animationForEvent } from "../src/integrations/codex/map.js";
import { codex } from "../src/integrations/codex/index.js";

test("SessionStart always wakes up and never welcomes", () => {
  for (const source of ["startup", "resume", "clear", "compact", "fork", undefined]) {
    assert.equal(
      animationForEvent({ hook_event_name: "SessionStart", source }),
      "wakeup",
      String(source),
    );
  }
});

test("lifecycle events map to their poses", () => {
  assert.equal(animationForEvent({ hook_event_name: "UserPromptSubmit" }), "reading");
  assert.equal(animationForEvent({ hook_event_name: "SubagentStart" }), "thinking");
  assert.equal(animationForEvent({ hook_event_name: "PreCompact" }), "thinking");
  assert.equal(animationForEvent({ hook_event_name: "PermissionRequest" }), "attention");
  assert.equal(animationForEvent({ hook_event_name: "Stop" }), "ring");
  assert.equal(animationForEvent({ hook_event_name: "Interrupt" }), "abort");
  assert.equal(animationForEvent({ hook_event_name: "SessionEnd" }), "sleep");
});

test("PreToolUse maps typing tools to typing", () => {
  for (const tool of ["Bash", "apply_patch", "Edit", "Write"]) {
    assert.equal(
      animationForEvent({ hook_event_name: "PreToolUse", tool_name: tool }),
      "typing",
      tool,
    );
  }
});

test("PreToolUse skips unknown or missing tools", () => {
  assert.equal(
    animationForEvent({ hook_event_name: "PreToolUse", tool_name: "update_plan" }),
    null,
  );
  assert.equal(
    animationForEvent({ hook_event_name: "PreToolUse", tool_name: "mcp__x__y" }),
    null,
  );
  assert.equal(animationForEvent({ hook_event_name: "PreToolUse" }), null);
});

test("skips missing or unknown hook_event_name", () => {
  assert.equal(animationForEvent(undefined), null);
  assert.equal(animationForEvent(null), null);
  assert.equal(animationForEvent({}), null);
  assert.equal(animationForEvent({ hook_event_name: "" }), null);
  assert.equal(animationForEvent({ hook_event_name: "PostToolUse" }), null);
  assert.equal(animationForEvent({ hook_event_name: "stop" }), null);
});

test("codex.parseHook + mapToAnim round-trip Stop → ring", () => {
  const input = codex.parseHook([], '{"hook_event_name":"Stop"}');
  assert.ok(input);
  assert.equal(codex.mapToAnim(input), "ring");
});

test("codex.parseHook returns null on empty or bad JSON", () => {
  assert.equal(codex.parseHook([], "{"), null);
  assert.equal(codex.parseHook([], ""), null);
});
