import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { loadEnvFile, mergeEnv, parseDotEnv } from "../src/env-file.js";

test("parse keeps the first value and strips quotes", () => {
  const parsed = parseDotEnv(`
# comment
export TINY_ENGINEER_URL="http://robot.local"
TINY_ENGINEER_URL=http://other.local
OPENAI_API_KEY='sk-test'
TINY_ENGINEER_TOKEN=
`);
  assert.equal(parsed.TINY_ENGINEER_URL, "http://robot.local");
  assert.equal(parsed.OPENAI_API_KEY, "sk-test");
  assert.equal(parsed.TINY_ENGINEER_TOKEN, "");
});

test("a missing file leaves the process env alone", () => {
  const fileEnv = loadEnvFile(join(tmpdir(), "gpt-live-mic-no-such.env"));
  const merged = mergeEnv({ TINY_ENGINEER_URL: "http://from.process" }, fileEnv);
  assert.equal(merged.TINY_ENGINEER_URL, "http://from.process");
});

test("process env wins over the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "gpt-live-env-"));
  const path = join(dir, ".env");
  writeFileSync(path, "TINY_ENGINEER_URL=http://from.file\nOPENAI_API_KEY=sk-file\n");
  const merged = mergeEnv({ TINY_ENGINEER_URL: "http://from.process" }, loadEnvFile(path));
  assert.equal(merged.TINY_ENGINEER_URL, "http://from.process");
  assert.equal(merged.OPENAI_API_KEY, "sk-file");
});
