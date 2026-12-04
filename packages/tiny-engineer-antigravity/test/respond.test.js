import test from "node:test";
import assert from "node:assert/strict";
import { defaultResponseForHook } from "../src/map.js";

test("defaultResponseForHook allows PreToolUse and Stop", () => {
  assert.deepEqual(defaultResponseForHook("PreToolUse"), { decision: "allow" });
  assert.deepEqual(defaultResponseForHook("Stop"), { decision: "allow" });
  assert.deepEqual(defaultResponseForHook("PreInvocation"), {});
});
