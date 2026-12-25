import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { applyUninstall, planUninstall } from "../src/integrations/codex/install.js";

test("planUninstall user scope reads home Codex hooks", () => {
  const plan = planUninstall("/proj", { scope: "user", home: "/home/me", env: {} });
  assert.equal(plan.path, join("/home/me", ".codex", "hooks.json"));
  assert.equal(plan.removeCount, 0);
});

test("applyUninstall keeps unrelated Stop hook and strips ours", () => {
  const existing = {
    description: "keep me",
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: 'node "/x/tiny-engineer.js" hook codex',
              async: true,
              timeout: 30,
            },
            {
              type: "command",
              command: "echo other",
              async: true,
            },
          ],
        },
      ],
    },
  };
  const once = applyUninstall(existing);
  assert.equal(once.description, "keep me");
  assert.equal(once.hooks.Stop.length, 1);
  assert.equal(once.hooks.Stop[0].hooks.length, 1);
  assert.equal(once.hooks.Stop[0].hooks[0].command, "echo other");

  const twice = applyUninstall(once);
  assert.equal(twice.hooks.Stop[0].hooks.length, 1);
});

test("applyUninstall strips the dogfood wrapper command", () => {
  const existing = {
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: '"$(git rev-parse --show-toplevel)/.codex/hooks/tiny-engineer-codex.sh"',
              async: true,
              timeout: 30,
            },
          ],
        },
      ],
    },
  };
  const next = applyUninstall(existing);
  assert.equal(next.hooks.Stop, undefined);
});

test("applyUninstall keeps an unrelated command that mentions hook codex", () => {
  const existing = {
    hooks: {
      Stop: [
        {
          hooks: [
            { type: "command", command: 'node "/x/tiny-engineer.js" hook codex', async: true },
            { type: "command", command: 'logger "hook codex finished"', async: true },
          ],
        },
      ],
    },
  };
  const next = applyUninstall(existing);
  assert.equal(next.hooks.Stop.length, 1);
  assert.equal(next.hooks.Stop[0].hooks.length, 1);
  assert.equal(next.hooks.Stop[0].hooks[0].command, 'logger "hook codex finished"');
});

test("applyUninstall removes a hook command with flags before the IDE id", () => {
  const existing = {
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "npx -y tiny-engineer hook --quiet codex",
              async: true,
            },
            { type: "command", command: "echo tiny-engineer hook codex --quiet", async: true },
          ],
        },
      ],
    },
  };
  const next = applyUninstall(existing);
  assert.equal(next.hooks.Stop.length, 1);
  assert.equal(next.hooks.Stop[0].hooks.length, 1);
  assert.equal(next.hooks.Stop[0].hooks[0].command, "echo tiny-engineer hook codex --quiet");
});

test("applyUninstall removes a hook command with trailing --url", () => {
  const existing = {
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "npx -y tiny-engineer hook codex --url http://192.168.1.10",
              async: true,
            },
            { type: "command", command: 'logger "hook codex finished"', async: true },
          ],
        },
      ],
    },
  };
  const next = applyUninstall(existing);
  assert.equal(next.hooks.Stop.length, 1);
  assert.equal(next.hooks.Stop[0].hooks.length, 1);
  assert.equal(next.hooks.Stop[0].hooks[0].command, 'logger "hook codex finished"');
});
