import test from "node:test";
import assert from "node:assert/strict";
import { NPX_CLI, pathSafeCodexCommand, resolveCliBinPath } from "../src/wizard/cliPath.js";

const execPath = "/opt/node/bin/node";
const binPath = "/repo/packages/tiny-engineer-cli/bin/tiny-engineer.js";

test("pathSafeCodexCommand pins node and local CLI for default npx", () => {
  assert.equal(
    pathSafeCodexCommand(`${NPX_CLI} hook codex`, { execPath, binPath }),
    `${JSON.stringify(execPath)} ${JSON.stringify(binPath)} hook codex`,
  );
});

test("pathSafeCodexCommand leaves an explicit npx override unchanged", () => {
  const command = "npx -y tiny-engineer@next hook codex";
  assert.equal(pathSafeCodexCommand(command, { execPath, binPath }), command);
});

test("pathSafeCodexCommand replaces a bare node prefix", () => {
  assert.equal(
    pathSafeCodexCommand(`node ${JSON.stringify(binPath)} hook codex`, { execPath, binPath }),
    `${JSON.stringify(execPath)} ${JSON.stringify(binPath)} hook codex`,
  );
});

test("pathSafeCodexCommand leaves an already absolute command", () => {
  const command = `${JSON.stringify(execPath)} ${JSON.stringify(binPath)} hook codex`;
  assert.equal(pathSafeCodexCommand(command, { execPath, binPath }), command);
});

test("default resolveCliBinPath points at this package CLI", () => {
  assert.match(resolveCliBinPath(), /tiny-engineer\.js$/);
});
