import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { disableDaemon } from "../src/daemon/client.js";
import { daemonPaths } from "../src/daemon/paths.js";
import { delay } from "../src/daemon/proc.js";
import { serveDaemon } from "../src/daemon/server.js";
import { createOutput } from "../src/util/output.js";
import { createStyle } from "../src/util/style.js";
import { checkHealth, configHasHook, configHasHookAt, runDoctor } from "../src/wizard/doctor.js";

test("configHasHook ignores Cursor metadata and unrelated marker text", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  try {
    mkdirSync(join(dir, ".cursor"), { recursive: true });
    const path = join(dir, ".cursor", "hooks.json");
    writeFileSync(path, JSON.stringify({ description: "tiny-engineer hook cursor", hooks: {} }), "utf8");
    assert.equal(configHasHook(dir, "cursor", ".cursor/hooks.json"), false);
    assert.equal(configHasHookAt(path, "cursor"), false);

    writeFileSync(
      path,
      JSON.stringify({
        version: 1,
        hooks: { stop: [{ command: 'logger "hook cursor finished"', timeout: 5 }] },
      }),
      "utf8",
    );
    assert.equal(configHasHookAt(path, "cursor"), false);

    writeFileSync(
      path,
      JSON.stringify({
        version: 1,
        hooks: { stop: [{ command: ".cursor/hooks/tiny-engineer-cursor.sh", timeout: 30 }] },
      }),
      "utf8",
    );
    assert.equal(configHasHookAt(path, "cursor"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("configHasHook finds hook cursor command", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  try {
    mkdirSync(join(dir, ".cursor"), { recursive: true });
    writeFileSync(
      join(dir, ".cursor", "hooks.json"),
      JSON.stringify({
        version: 1,
        hooks: { stop: [{ command: 'node "/x/tiny-engineer.js" hook cursor', timeout: 5 }] },
      }),
      "utf8",
    );
    assert.equal(configHasHook(dir, "cursor", ".cursor/hooks.json"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("configHasHook finds hook codex and does not treat Codex as Antigravity", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  try {
    mkdirSync(join(dir, ".codex"), { recursive: true });
    writeFileSync(
      join(dir, ".codex", "hooks.json"),
      JSON.stringify({
        hooks: {
          Stop: [{ hooks: [{ type: "command", command: 'node "/x/tiny-engineer.js" hook codex', async: true }] }],
        },
      }),
      "utf8",
    );
    assert.equal(configHasHook(dir, "codex", ".codex/hooks.json"), true);
    assert.equal(configHasHook(dir, "antigravity", ".codex/hooks.json"), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("configHasHook ignores Codex metadata and unrelated marker text", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  try {
    mkdirSync(join(dir, ".codex"), { recursive: true });
    const path = join(dir, ".codex", "hooks.json");
    writeFileSync(path, JSON.stringify({ description: "tiny-engineer hook codex", hooks: {} }), "utf8");
    assert.equal(configHasHook(dir, "codex", ".codex/hooks.json"), false);
    assert.equal(configHasHookAt(path, "codex"), false);

    writeFileSync(
      path,
      JSON.stringify({
        hooks: {
          Stop: [{ hooks: [{ type: "command", command: 'logger "hook codex finished"', async: true }] }],
        },
      }),
      "utf8",
    );
    assert.equal(configHasHookAt(path, "codex"), false);

    writeFileSync(
      path,
      JSON.stringify({
        hooks: {
          Stop: [
            {
              hooks: [
                {
                  type: "command",
                  command: '"/opt/node/bin/node" "/repo/bin/tiny-engineer.js" hook codex',
                  async: true,
                },
              ],
            },
          ],
        },
      }),
      "utf8",
    );
    assert.equal(configHasHookAt(path, "codex"), true);

    writeFileSync(
      path,
      JSON.stringify({
        hooks: {
          Stop: [
            {
              hooks: [
                {
                  type: "command",
                  command: '"$(git rev-parse --show-toplevel)/.codex/hooks/tiny-engineer-codex.sh"',
                  async: true,
                },
              ],
            },
          ],
        },
      }),
      "utf8",
    );
    assert.equal(configHasHookAt(path, "codex"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runDoctor reports Codex project and default user hooks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prevCfg = process.env.TINY_ENGINEER_CONFIG_DIR;
  const prevCodex = process.env.CODEX_HOME;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  delete process.env.CODEX_HOME;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  mkdirSync(join(dir, ".codex"), { recursive: true });
  mkdirSync(join(home, ".codex"), { recursive: true });
  const body = JSON.stringify({
    hooks: {
      Stop: [{ hooks: [{ type: "command", command: "npx -y tiny-engineer hook codex", async: true }] }],
    },
  });
  writeFileSync(join(dir, ".codex", "hooks.json"), body, "utf8");
  writeFileSync(join(home, ".codex", "hooks.json"), body, "utf8");
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    await runDoctor(out, [], { projectRoot: dir, home });
    assert.ok(lines.some((l) => l.includes("codex:") && l.includes("hooks ok")));
    const userLine = lines.find((l) => l.includes("codex user:"));
    assert.ok(userLine?.includes("hooks ok"));
    assert.ok(userLine?.includes(join(home, ".codex", "hooks.json")));
  } finally {
    globalThis.fetch = original;
    if (prevCfg === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prevCfg;
    if (prevCodex === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prevCodex;
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runDoctor does not treat Codex metadata as wired hooks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prevCfg = process.env.TINY_ENGINEER_CONFIG_DIR;
  const prevCodex = process.env.CODEX_HOME;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  delete process.env.CODEX_HOME;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  mkdirSync(join(dir, ".codex"), { recursive: true });
  mkdirSync(join(home, ".codex"), { recursive: true });
  const body = JSON.stringify({ description: "tiny-engineer hook codex", hooks: {} });
  writeFileSync(join(dir, ".codex", "hooks.json"), body, "utf8");
  writeFileSync(join(home, ".codex", "hooks.json"), body, "utf8");
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    await runDoctor(out, [], { projectRoot: dir, home });
    assert.ok(lines.some((l) => l.includes("codex:") && l.includes("hooks missing")));
    const userLine = lines.find((l) => l.includes("codex user:"));
    assert.ok(userLine?.includes("hooks absent"));
  } finally {
    globalThis.fetch = original;
    if (prevCfg === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prevCfg;
    if (prevCodex === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prevCodex;
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runDoctor follows CODEX_HOME for user hooks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const codexHome = mkdtempSync(join(tmpdir(), "te-codex-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prevCfg = process.env.TINY_ENGINEER_CONFIG_DIR;
  const prevCodex = process.env.CODEX_HOME;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  process.env.CODEX_HOME = codexHome;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  writeFileSync(
    join(codexHome, "hooks.json"),
    JSON.stringify({
      hooks: {
        Stop: [{ hooks: [{ type: "command", command: "npx -y tiny-engineer hook codex", async: true }] }],
      },
    }),
    "utf8",
  );
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    await runDoctor(out, [], { projectRoot: dir, home });
    const userLine = lines.find((l) => l.includes("codex user:"));
    assert.ok(userLine?.includes("hooks ok"));
    assert.ok(userLine?.includes(join(codexHome, "hooks.json")));
    assert.equal(configHasHookAt(join(codexHome, "hooks.json"), "codex"), true);
  } finally {
    globalThis.fetch = original;
    if (prevCfg === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prevCfg;
    if (prevCodex === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prevCodex;
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    rmSync(codexHome, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runDoctor reports cursor user hooks when present", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  mkdirSync(join(home, ".cursor"), { recursive: true });
  writeFileSync(
    join(home, ".cursor", "hooks.json"),
    JSON.stringify({
      version: 1,
      hooks: { stop: [{ command: 'node "/x/tiny-engineer.js" hook cursor', timeout: 5 }] },
    }),
    "utf8",
  );
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    await runDoctor(out, [], { projectRoot: dir, home });
    const userLine = lines.find((l) => l.includes("cursor user:"));
    assert.ok(userLine?.includes("hooks ok"));
    assert.ok(userLine?.includes(join(home, ".cursor", "hooks.json")));
    const claudeLine = lines.find((l) => l.includes("claude-code user:"));
    assert.ok(claudeLine?.includes("hooks absent"));
    assert.ok(claudeLine?.includes(join(home, ".claude", "settings.json")));
  } finally {
    globalThis.fetch = original;
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runDoctor reports claude-code user hooks when present", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  mkdirSync(join(home, ".claude"), { recursive: true });
  writeFileSync(
    join(home, ".claude", "settings.json"),
    JSON.stringify({
      hooks: {
        Stop: [{ hooks: [{ type: "command", command: "npx -y tiny-engineer hook claude-code", async: true }] }],
      },
    }),
    "utf8",
  );
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    await runDoctor(out, [], { projectRoot: dir, home });
    const userLine = lines.find((l) => l.includes("claude-code user:"));
    assert.ok(userLine?.includes("hooks ok"));
    assert.ok(userLine?.includes(join(home, ".claude", "settings.json")));
  } finally {
    globalThis.fetch = original;
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("checkHealth returns ok on 200", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    /** @type {Response} */ ({
      ok: true,
      status: 200,
      text: async () => '{"ok":true}',
    });
  try {
    const result = await checkHealth("http://robot.test");
    assert.equal(result.ok, true);
  } finally {
    globalThis.fetch = original;
  }
});

test("checkHealth returns fail on throw", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  try {
    const result = await checkHealth("http://robot.test");
    assert.equal(result.ok, false);
    assert.ok(result.detail.includes("offline"));
  } finally {
    globalThis.fetch = original;
  }
});

test("runDoctor prints without throwing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    writeFileSync(join(dir, ".env"), "TINY_ENGINEER_URL=http://override\nTINY_ENGINEER_TOKEN=sekrit\n", "utf8");
    await runDoctor(out, [], { projectRoot: dir, home: dir });
    assert.ok(lines.some((l) => l.includes("cursor user:") && l.includes("hooks absent")));
    assert.ok(lines.some((l) => l.includes("claude-code user:") && l.includes("hooks absent")));
    assert.ok(lines.some((l) => l.includes("url:")));
    assert.ok(lines.some((l) => l.includes("cursor:")));
    assert.ok(lines.some((l) => l.includes("user config:")));
    assert.ok(lines.some((l) => l.includes("overrides") && l.includes("TINY_ENGINEER_URL")));
    assert.ok(lines.some((l) => l.includes("TINY_ENGINEER_TOKEN (set)")));
    assert.ok(!lines.some((l) => l.includes("sekrit")));
  } finally {
    globalThis.fetch = original;
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runDoctor serial uses the daemon and does not need HTTP", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-doc-"));
  const cfg = mkdtempSync(join(existsSync("/tmp") ? "/tmp" : tmpdir(), "te-doc-cfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  const original = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = async () => {
    fetches += 1;
    throw new Error("http");
  };
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const serving = serveDaemon({
    configDir: cfg,
    exitProcess: false,
    connect: async () => ({
      port: "/dev/fake",
      client: {
        request: async () => ({ ok: true }),
        play: async () => ({ ok: true }),
        setEventHandler() {},
        setLogHandler() {},
        setCloseHandler() {},
        close: async () => {},
      },
    }),
  });
  try {
    for (let i = 0; i < 50 && !existsSync(daemonPaths(cfg).sock); i += 1) await delay(20);
    await runDoctor(out, ["--transport", "serial"], { projectRoot: dir, home: dir });
    assert.equal(fetches, 0);
    assert.ok(lines.some((line) => line.includes("transport: serial")));
    assert.ok(lines.some((line) => line.includes("health: ok")));
    assert.equal(lines.some((line) => line.includes("url:")), false);
  } finally {
    globalThis.fetch = original;
    await disableDaemon({ configDir: cfg }).catch(() => {});
    await serving;
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});
