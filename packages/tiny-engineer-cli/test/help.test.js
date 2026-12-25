import test from "node:test";
import assert from "node:assert/strict";

import { daemonHelp, doctorHelp, rootHelp, setupHelp, uninstallHelp } from "../src/help/index.js";

test("rootHelp includes known global flags", () => {
  const text = rootHelp();
  assert.match(text, /--url <base>/);
  assert.match(text, /--transport <http\|serial>/);
  assert.match(text, /-h, --help/);
  assert.match(text, /tiny-engineer anim ring/);
  assert.match(text, /Interactive setup asks hook scope \(default global\)/);
  assert.doesNotMatch(text, /Without --global, IDE hooks stay in the project/);
});

test("daemonHelp includes release --yield", () => {
  const text = daemonHelp();
  assert.match(text, /release \[--yield\]/);
  assert.match(text, /daemon <start\|release\|disable\|status\|restart\|install\|uninstall\|stop>/);
});

test("setupHelp and uninstallHelp include --global", () => {
  assert.match(setupHelp(), /--global/);
  assert.match(uninstallHelp(), /--global/);
});

test("setupHelp says --command must identify as Tiny Engineer", () => {
  assert.match(setupHelp(), /--command <prefix>/);
  assert.match(setupHelp(), /must identify as Tiny Engineer/);
});

test("help lists Codex and the Codex user hooks path", () => {
  assert.match(rootHelp(), /codex/);
  assert.match(rootHelp(), /\$CODEX_HOME\/hooks\.json or ~\/\.codex\/hooks\.json/);
  assert.match(setupHelp(), /codex/);
  assert.match(setupHelp(), /\$CODEX_HOME\/hooks\.json or ~\/\.codex\/hooks\.json/);
  assert.match(setupHelp(), /\/hooks/);
  assert.match(setupHelp(), /trust them/);
  assert.match(setupHelp(), /Work mode/);
  assert.match(setupHelp(), /Chat mode does not run hooks/);
  assert.match(setupHelp(), /confirm you understand/);
  assert.match(setupHelp(), /IMPORTANT/);
  assert.match(uninstallHelp(), /codex/);
  assert.match(uninstallHelp(), /\$CODEX_HOME\/hooks\.json or ~\/\.codex\/hooks\.json/);
  assert.match(doctorHelp(), /Codex user hooks/);
});

test("doctorHelp mentions transport", () => {
  assert.match(doctorHelp(), /--transport http\|serial/);
});
