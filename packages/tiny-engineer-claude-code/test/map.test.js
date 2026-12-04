import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../src/cli.js";

test("parseArgs reads --url in both forms and rejects unknown args", () => {
  assert.deepEqual(parseArgs([]), { help: false, url: undefined });
  assert.equal(parseArgs(["--url", "http://10.0.0.5"]).url, "http://10.0.0.5");
  assert.equal(parseArgs(["--url=http://10.0.0.5"]).url, "http://10.0.0.5");
  assert.equal(parseArgs(["-h"]).help, true);
  assert.match(parseArgs(["--url"]).error, /requires a value/);
  assert.match(parseArgs(["ring"]).error, /Unknown argument/);
});
