import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  CODEX_EVENTS,
  applyInstall,
  isOurCommand,
  planInstall,
  userCodexHooksPath,
} from "../src/integrations/codex/install.js";

const ctx = {
  projectRoot: "/proj",
  cliCommand: 'node "/x/bin/tiny-engineer.js" hook codex',
  timeout: 30,
};

test("planInstall project scope stays in the project", () => {
  const plan = planInstall(ctx);
  assert.equal(plan.path, join("/proj", ".codex", "hooks.json"));
  assert.equal(plan.relativePath, ".codex/hooks.json");
  assert.equal(plan.ide, "codex");
  assert.deepEqual(plan.events, CODEX_EVENTS);
});

test("planInstall user scope uses home .codex/hooks.json", () => {
  const plan = planInstall({ ...ctx, scope: "user", home: "/home/me", env: {} });
  const path = join("/home/me", ".codex", "hooks.json");
  assert.equal(plan.path, path);
  assert.equal(plan.relativePath, path);
});

test("userCodexHooksPath follows non-empty CODEX_HOME", () => {
  assert.equal(
    userCodexHooksPath({ home: "/home/me", env: { CODEX_HOME: "/custom/codex" } }),
    join("/custom/codex", "hooks.json"),
  );
  assert.equal(
    userCodexHooksPath({ home: "/home/me", env: { CODEX_HOME: "  " } }),
    join("/home/me", ".codex", "hooks.json"),
  );
});

test("applyInstall writes command shape, SessionEnd sync, timeouts, and is idempotent", () => {
  const once = applyInstall(ctx, null);
  for (const event of CODEX_EVENTS) {
    const block = once.hooks[event];
    assert.ok(Array.isArray(block), event);
    const handler = block[0].hooks[0];
    assert.equal(handler.type, "command");
    assert.equal(handler.async, event === "SessionEnd" ? false : true);
    assert.ok(handler.command.includes("hook codex"));
    assert.equal(handler.timeout, event === "SessionEnd" || event === "Interrupt" ? 3 : 30);
  }

  const twice = applyInstall(ctx, once);
  for (const event of CODEX_EVENTS) {
    assert.equal(twice.hooks[event].length, 1, event);
  }
});

test("applyInstall refreshes an existing Tiny Engineer handler", () => {
  const stale = applyInstall(ctx, null);
  stale.hooks.SessionEnd[0].hooks[0].async = true;
  stale.hooks.Stop[0].hooks[0].command = 'node "/old/tiny-engineer.js" hook codex';
  const nextCommand = 'node "/new/tiny-engineer.js" hook codex';
  const repaired = applyInstall({ ...ctx, cliCommand: nextCommand }, stale);
  assert.equal(repaired.hooks.SessionEnd.length, 1);
  assert.equal(repaired.hooks.SessionEnd[0].hooks[0].async, false);
  assert.equal(repaired.hooks.SessionEnd[0].hooks[0].command, nextCommand);
  assert.equal(repaired.hooks.Stop[0].hooks[0].command, nextCommand);
});

test("applyInstall keeps unrelated hooks", () => {
  const once = applyInstall(ctx, {
    description: "keep me",
    hooks: {
      SessionStart: [
        { hooks: [{ type: "command", command: "echo other" }] },
      ],
    },
  });
  assert.equal(once.description, "keep me");
  assert.equal(once.hooks.SessionStart.length, 2);
  assert.equal(once.hooks.SessionStart[0].hooks[0].command, "echo other");
});

test("isOurCommand matches published, pinned, and wrapper commands", () => {
  assert.equal(isOurCommand("npx -y tiny-engineer hook codex"), true);
  assert.equal(isOurCommand("npx -y tiny-engineer@next hook codex"), true);
  assert.equal(
    isOurCommand('"/opt/node/bin/node" "/repo/packages/tiny-engineer-cli/bin/tiny-engineer.js" hook codex'),
    true,
  );
  assert.equal(
    isOurCommand('"$(git rev-parse --show-toplevel)/.codex/hooks/tiny-engineer-codex.sh"'),
    true,
  );
  assert.equal(isOurCommand('logger "hook codex finished"'), false);
  assert.equal(isOurCommand("echo other"), false);
});

test("applyInstall keeps an unrelated command that mentions hook codex", () => {
  const once = applyInstall(ctx, {
    hooks: {
      Stop: [{ hooks: [{ type: "command", command: 'logger "hook codex finished"' }] }],
    },
  });
  assert.equal(once.hooks.Stop.length, 2);
  assert.equal(once.hooks.Stop[0].hooks[0].command, 'logger "hook codex finished"');
  assert.equal(once.hooks.Stop[1].hooks[0].command, ctx.cliCommand);
});

test("applyInstall does not duplicate a hook command with flags before the IDE id", () => {
  const existingCommand = "npx -y tiny-engineer hook --quiet codex";
  const once = applyInstall(ctx, {
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: existingCommand,
              async: true,
              timeout: 30,
            },
          ],
        },
      ],
    },
  });
  assert.equal(once.hooks.Stop.length, 1);
  assert.equal(once.hooks.Stop[0].hooks[0].command, ctx.cliCommand);
  const twice = applyInstall(ctx, once);
  assert.equal(twice.hooks.Stop.length, 1);
});

test("applyInstall keeps an echo command that only mentions the CLI", () => {
  const echoCommand = "echo tiny-engineer hook codex --quiet";
  const once = applyInstall(ctx, {
    hooks: {
      Stop: [{ hooks: [{ type: "command", command: echoCommand }] }],
    },
  });
  assert.equal(once.hooks.Stop.length, 2);
  assert.equal(once.hooks.Stop[0].hooks[0].command, echoCommand);
  assert.equal(once.hooks.Stop[1].hooks[0].command, ctx.cliCommand);
});

test("applyInstall refreshes a hook command with trailing --url", () => {
  const once = applyInstall(ctx, {
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "npx -y tiny-engineer hook codex --url http://192.168.1.10",
              async: true,
              timeout: 30,
            },
          ],
        },
      ],
    },
  });
  assert.equal(once.hooks.Stop.length, 1);
  assert.equal(once.hooks.Stop[0].hooks[0].command, ctx.cliCommand);
});
