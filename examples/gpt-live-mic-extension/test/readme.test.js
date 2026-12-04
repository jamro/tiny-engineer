import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("readme tells the operator how to run the example", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /mic/);
  assert.match(readme, /TINY_ENGINEER_URL/);
  assert.match(readme, /TINY_ENGINEER_TOKEN/);
  assert.match(readme, /OPENAI_API_KEY/);
  assert.match(readme, /node src\/main\.js/);
  assert.match(readme, /\.env/);
  assert.match(readme, /Hold the microphone button/);
  assert.match(readme, /interrupt/i);
  assert.match(readme, /ws:\/\/<host>:81\/play/);
  assert.match(readme, /not `POST \/play`/);
  assert.match(readme, /firmware must serve that path/);
  assert.match(readme, /6 WebSocket clients/);
  assert.match(readme, /dt=/);
  assert.match(readme, /latency reply/);
  assert.match(readme, /latency speak/);
  assert.match(readme, /wall_ms/);
  assert.match(readme, /play open/);
  assert.match(readme, /robot down/);
  assert.match(readme, /not part of `tiny-engineer`/);
  assert.match(readme, /does not use the host daemon/);
  assert.doesNotMatch(readme, /tiny-engineer daemon/);
});
