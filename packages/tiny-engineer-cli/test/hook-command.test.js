import test from "node:test";
import assert from "node:assert/strict";
import { configHasOurHookCommand, isOurHookCommand } from "../src/integrations/hook-command.js";

test("isOurHookCommand matches published, pinned, and local CLI invocations", () => {
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor", "cursor"), true);
  assert.equal(isOurHookCommand("npx -y tiny-engineer@next hook claude-code", "claude-code"), true);
  assert.equal(
    isOurHookCommand('node "/repo/packages/tiny-engineer-cli/bin/tiny-engineer.js" hook cursor', "cursor"),
    true,
  );
  assert.equal(
    isOurHookCommand('"/opt/node/bin/node" "/repo/bin/tiny-engineer.js" hook codex', "codex"),
    true,
  );
  assert.equal(
    isOurHookCommand("node packages/tiny-engineer-cli/bin/tiny-engineer.js hook antigravity Stop", "antigravity"),
    true,
  );
  assert.equal(
    isOurHookCommand("node --no-warnings /repo/bin/tiny-engineer.js hook cursor", "cursor"),
    true,
  );
});

test("isOurHookCommand matches supported flags after the hook id", () => {
  assert.equal(
    isOurHookCommand("npx -y tiny-engineer hook cursor --url http://192.168.1.10", "cursor"),
    true,
  );
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor --quiet", "cursor"), true);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor --url=http://192.168.1.10", "cursor"), true);
  assert.equal(
    isOurHookCommand("npx -y tiny-engineer hook claude-code --url http://192.168.1.10", "claude-code"),
    true,
  );
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook claude-code -q", "claude-code"), true);
  assert.equal(
    isOurHookCommand("npx -y tiny-engineer hook codex --url http://192.168.1.10", "codex"),
    true,
  );
  assert.equal(
    isOurHookCommand(
      "node packages/tiny-engineer-cli/bin/tiny-engineer.js hook antigravity Stop --url http://192.168.1.10",
      "antigravity",
    ),
    true,
  );
});

test("isOurHookCommand matches common flags between hook and the IDE id", () => {
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook --quiet codex", "codex"), true);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook --url http://x codex", "codex"), true);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook --quiet cursor --url http://192.168.1.10", "cursor"), true);
  assert.equal(
    isOurHookCommand(
      "node packages/tiny-engineer-cli/bin/tiny-engineer.js hook --quiet antigravity Stop",
      "antigravity",
    ),
    true,
  );
});

test("isOurHookCommand matches wrappers and deprecated bins", () => {
  assert.equal(isOurHookCommand(".cursor/hooks/tiny-engineer-cursor.sh", "cursor"), true);
  assert.equal(isOurHookCommand("tiny-engineer-cursor", "cursor"), true);
  assert.equal(isOurHookCommand("tiny-engineer-claude-code", "claude-code"), true);
  assert.equal(
    isOurHookCommand('"$(git rev-parse --show-toplevel)/.codex/hooks/tiny-engineer-codex.sh"', "codex"),
    true,
  );
  assert.equal(isOurHookCommand("tiny-engineer-antigravity", "antigravity"), true);
  assert.equal(isOurHookCommand("bash .codex/hooks/tiny-engineer-codex.sh", "codex"), true);
});

test("isOurHookCommand normalizes Windows paths", () => {
  assert.equal(
    isOurHookCommand('node "C:\\repo\\packages\\tiny-engineer-cli\\bin\\tiny-engineer.js" hook cursor', "cursor"),
    true,
  );
  assert.equal(isOurHookCommand("C:\\hooks\\tiny-engineer-cursor.sh", "cursor"), true);
});

test("isOurHookCommand rejects substring hits and other IDEs", () => {
  assert.equal(isOurHookCommand('logger "hook cursor finished"', "cursor"), false);
  assert.equal(isOurHookCommand('logger "hook claude-code finished"', "claude-code"), false);
  assert.equal(isOurHookCommand('logger "hook codex finished"', "codex"), false);
  assert.equal(isOurHookCommand("echo other", "cursor"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor", "claude-code"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook codex", "cursor"), false);
  assert.equal(isOurHookCommand('node "/x" hook cursor', "cursor"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor && echo done", "cursor"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor --unknown", "cursor"), false);
  assert.equal(isOurHookCommand("echo tiny-engineer hook codex", "codex"), false);
  assert.equal(isOurHookCommand("echo tiny-engineer hook codex --quiet", "codex"), false);
  assert.equal(isOurHookCommand("echo tiny-engineer-codex.sh", "codex"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook codex --url http://robot;./log-event.sh", "codex"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook codex --url=http://robot;./log-event.sh", "codex"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor --url http://x|tee", "cursor"), false);
  assert.equal(
    isOurHookCommand('npx -y tiny-engineer hook codex --url "http://robot;./log-event.sh"', "codex"),
    true,
  );
  assert.equal(
    isOurHookCommand("npx -y tiny-engineer hook cursor --url http://x?a=1&b=2", "cursor"),
    false,
  );
  assert.equal(
    isOurHookCommand('npx -y tiny-engineer hook cursor --url "http://x?a=1&b=2"', "cursor"),
    true,
  );
  assert.equal(isOurHookCommand("tiny-engineer-codex.sh & other-cmd", "codex"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook codex --url http://x>log", "codex"), false);
  assert.equal(isOurHookCommand("npx -y tiny-engineer hook cursor --url http://x<in", "cursor"), false);
  assert.equal(isOurHookCommand("tiny-engineer-codex.sh\nother-cmd", "codex"), false);
  assert.equal(isOurHookCommand("node -e tiny-engineer.js hook cursor", "cursor"), false);
  assert.equal(isOurHookCommand("", "cursor"), false);
  assert.equal(isOurHookCommand(null, "cursor"), false);
});

test("configHasOurHookCommand ignores metadata and unrelated command text", () => {
  assert.equal(
    configHasOurHookCommand({ description: "tiny-engineer hook cursor", hooks: {} }, "cursor"),
    false,
  );
  assert.equal(
    configHasOurHookCommand(
      {
        hooks: {
          stop: [{ command: 'logger "hook cursor finished"', timeout: 5 }],
        },
      },
      "cursor",
    ),
    false,
  );
  assert.equal(
    configHasOurHookCommand(
      {
        version: 1,
        hooks: { stop: [{ command: 'node "/x/tiny-engineer.js" hook cursor', timeout: 5 }] },
      },
      "cursor",
    ),
    true,
  );
  assert.equal(
    configHasOurHookCommand(
      {
        "tiny-engineer": {
          Stop: [{ command: "node packages/tiny-engineer-cli/bin/tiny-engineer.js hook antigravity Stop" }],
        },
      },
      "antigravity",
    ),
    true,
  );
  assert.equal(configHasOurHookCommand(null, "cursor"), false);
});
