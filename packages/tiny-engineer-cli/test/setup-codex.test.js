import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOutput } from "../src/util/output.js";
import { createStyle } from "../src/util/style.js";
import { runSetup } from "../src/wizard/setup.js";
import { resolveCliBinPath } from "../src/wizard/cliPath.js";

function expectedCodexCommand() {
  return `${JSON.stringify(process.execPath)} ${JSON.stringify(resolveCliBinPath())} hook codex`;
}

function quietOut() {
  return createOutput({
    quiet: true,
    style: createStyle({ color: false }),
    log: () => {},
    error: () => {},
  });
}

test("runSetup codex --yes writes project .codex/hooks.json", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  try {
    await runSetup(quietOut(), ["codex", "--yes", "--url", "http://robot.test"], {
      projectRoot: dir,
    });
    assert.equal(process.exitCode, 0);
    const hooks = JSON.parse(readFileSync(join(dir, ".codex", "hooks.json"), "utf8"));
    assert.equal(hooks.hooks.Stop[0].hooks[0].command, expectedCodexCommand());
    assert.equal(hooks.hooks.Stop[0].hooks[0].async, true);
    assert.equal(hooks.hooks.Stop[0].hooks[0].timeout, 30);
    assert.equal(hooks.hooks.SessionEnd[0].hooks[0].async, false);
    assert.equal(hooks.hooks.SessionEnd[0].hooks[0].timeout, 3);
    assert.equal(existsSync(join(dir, ".codex", "config.toml")), false);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup codex --command keeps an explicit npx override", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  try {
    await runSetup(
      quietOut(),
      ["codex", "--yes", "--url", "http://robot.test", "--command", "npx -y tiny-engineer@next"],
      { projectRoot: dir },
    );
    assert.equal(process.exitCode, 0);
    const hooks = JSON.parse(readFileSync(join(dir, ".codex", "hooks.json"), "utf8"));
    assert.equal(hooks.hooks.Stop[0].hooks[0].command, "npx -y tiny-engineer@next hook codex");
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup codex rejects --command that detection cannot identify", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  /** @type {string[]} */
  const errs = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: () => {},
    error: (m) => errs.push(String(m)),
  });
  try {
    await runSetup(
      out,
      ["codex", "--yes", "--url", "http://robot.test", "--command", "te-dev"],
      { projectRoot: dir },
    );
    assert.equal(process.exitCode, 1);
    assert.ok(errs.some((e) => e.includes("--command te-dev") && e.includes("Tiny Engineer launcher")));
    assert.equal(existsSync(join(dir, ".codex", "hooks.json")), false);
    assert.equal(existsSync(join(cfg, "env")), false);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup --global --yes writes only user Codex hooks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prevCfg = process.env.TINY_ENGINEER_CONFIG_DIR;
  const prevCodex = process.env.CODEX_HOME;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  delete process.env.CODEX_HOME;
  try {
    await runSetup(quietOut(), ["codex", "--yes", "--global", "--url", "http://robot.test"], {
      projectRoot: dir,
      home,
    });
    assert.equal(process.exitCode, 0);
    const hooks = JSON.parse(readFileSync(join(home, ".codex", "hooks.json"), "utf8"));
    assert.equal(hooks.hooks.Stop[0].hooks[0].command, expectedCodexCommand());
    assert.equal(existsSync(join(dir, ".codex", "hooks.json")), false);
  } finally {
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

test("runSetup --global follows CODEX_HOME", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const codexHome = mkdtempSync(join(tmpdir(), "te-codex-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prevCfg = process.env.TINY_ENGINEER_CONFIG_DIR;
  const prevCodex = process.env.CODEX_HOME;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  process.env.CODEX_HOME = codexHome;
  try {
    await runSetup(quietOut(), ["codex", "--yes", "--global", "--url", "http://robot.test"], {
      projectRoot: dir,
      home,
    });
    assert.equal(process.exitCode, 0);
    const hooks = JSON.parse(readFileSync(join(codexHome, "hooks.json"), "utf8"));
    assert.equal(hooks.hooks.Stop[0].hooks[0].command, expectedCodexCommand());
    assert.equal(existsSync(join(home, ".codex", "hooks.json")), false);
    assert.equal(existsSync(join(dir, ".codex", "hooks.json")), false);
  } finally {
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

test("runSetup --global still rejects antigravity and --all", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  /** @type {string[]} */
  const errs = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: () => {},
    error: (m) => errs.push(String(m)),
  });
  try {
    await runSetup(out, ["antigravity", "--yes", "--global"], { projectRoot: dir, home });
    assert.equal(process.exitCode, 1);
    assert.ok(errs.some((e) => e.includes("not supported") && e.includes("antigravity")));
    errs.length = 0;
    process.exitCode = 0;
    await runSetup(out, ["--all", "--yes", "--global"], { projectRoot: dir, home });
    assert.equal(process.exitCode, 1);
    assert.ok(errs.some((e) => e.includes("not supported") && e.includes("antigravity")));
    assert.equal(existsSync(join(home, ".codex", "hooks.json")), false);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup Codex prints the trust reminder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const home = mkdtempSync(join(tmpdir(), "te-home-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prevCfg = process.env.TINY_ENGINEER_CONFIG_DIR;
  const prevCodex = process.env.CODEX_HOME;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  delete process.env.CODEX_HOME;
  /** @type {string[]} */
  const infos = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: () => {},
    error: (m) => infos.push(String(m)),
  });
  try {
    await runSetup(out, ["codex", "--yes", "--url", "http://robot.test"], { projectRoot: dir, home });
    const projectText = infos.join("\n");
    assert.match(projectText, /\/hooks/);
    assert.match(projectText, /Review hooks/);
    assert.match(projectText, /Settings → Hooks/);
    assert.match(projectText, /project is trusted/);
    assert.match(projectText, /review again after setup/);
    assert.match(projectText, /Work mode/);
    assert.match(projectText, /Chat mode does not run hooks/);
    assert.equal(infos.filter((line) => line === "IMPORTANT").length, 1);

    infos.length = 0;
    await runSetup(out, ["codex", "--yes", "--global", "--dry-run", "--url", "http://robot.test"], {
      projectRoot: dir,
      home,
    });
    const dryText = infos.join("\n");
    assert.match(dryText, /\/hooks/);
    assert.match(dryText, /Settings → Hooks/);
    assert.match(dryText, /Work mode/);
    assert.doesNotMatch(dryText, /project is trusted/);

    infos.length = 0;
    await runSetup(out, ["codex", "--yes", "--global", "--url", "http://robot.test"], {
      projectRoot: dir,
      home,
    });
    const globalText = infos.join("\n");
    assert.match(globalText, /\/hooks/);
    assert.match(globalText, /Settings → Hooks/);
    assert.match(globalText, /untrusted project/);
    assert.match(globalText, /Chat mode does not run hooks/);
    assert.doesNotMatch(globalText, /project is trusted/);
  } finally {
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

test("interactive Codex setup asks the user to confirm they understand hook review", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  /** @type {string[]} */
  const infos = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: () => {},
    error: (m) => infos.push(String(m)),
  });
  /** @type {string[]} */
  const confirms = [];
  try {
    await runSetup(out, ["codex", "--url", "http://robot.test"], {
      projectRoot: dir,
      ask: async (q, def = "") => {
        if (String(q).includes("Access token")) return "";
        if (String(q).includes("Hook scope")) return "project";
        return def || "http";
      },
      confirm: async (q, defaultYes = true) => {
        confirms.push(String(q));
        if (String(q).includes("I understand Codex")) {
          assert.equal(defaultYes, false);
        }
        return true;
      },
    });
    assert.equal(process.exitCode, 0);
    assert.equal(
      confirms.some((q) => q.includes("I understand Codex will skip these hooks until I review them")),
      true,
    );
    const text = infos.join("\n");
    assert.match(text, /IMPORTANT/);
    assert.match(text, /\/hooks/);
    assert.match(text, /project is trusted/);
    assert.match(text, /Work mode/);
    assert.match(text, /Chat mode does not run hooks/);
    assert.equal(existsSync(join(dir, ".codex", "hooks.json")), true);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("interactive Codex setup repeats IMPORTANT until the user confirms", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  /** @type {string[]} */
  const infos = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: () => {},
    error: (m) => infos.push(String(m)),
  });
  let understandAsks = 0;
  try {
    await runSetup(out, ["codex", "--url", "http://robot.test"], {
      projectRoot: dir,
      ask: async (q, def = "") => {
        if (String(q).includes("Access token")) return "";
        if (String(q).includes("Hook scope")) return "project";
        return def || "http";
      },
      confirm: async (q) => {
        if (!String(q).includes("I understand Codex")) return true;
        understandAsks += 1;
        assert.equal(existsSync(join(dir, ".codex", "hooks.json")), false);
        return understandAsks >= 2;
      },
    });
    assert.equal(process.exitCode, 0);
    assert.equal(understandAsks, 2);
    assert.ok(infos.filter((line) => line === "IMPORTANT").length >= 2);
    assert.equal(existsSync(join(dir, ".codex", "hooks.json")), true);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("interactive Codex setup never asks about AI budget", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  const out = createOutput({
    quiet: true,
    style: createStyle({ color: false }),
    log: () => {},
    error: () => {},
  });
  /** @type {string[]} */
  const questions = [];
  try {
    await runSetup(out, ["codex", "--url", "http://robot.test"], {
      projectRoot: dir,
      ask: async (q, def = "") => {
        if (String(q).includes("Access token")) return "";
        if (String(q).includes("Hook scope")) return "project";
        return def || "http";
      },
      confirm: async (q) => {
        questions.push(String(q));
        return true;
      },
    });
    assert.equal(process.exitCode, 0);
    assert.equal(questions.some((q) => q.includes("AI budget")), false);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup --all --yes installs Codex project hooks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  try {
    await runSetup(quietOut(), ["--all", "--yes", "--url", "http://robot.test"], {
      projectRoot: dir,
    });
    assert.equal(process.exitCode, 0);
    const hooks = JSON.parse(readFileSync(join(dir, ".codex", "hooks.json"), "utf8"));
    assert.equal(hooks.hooks.Stop[0].hooks[0].command, expectedCodexCommand());
    assert.equal(existsSync(join(dir, ".cursor", "hooks.json")), true);
    assert.equal(existsSync(join(dir, ".claude", "settings.json")), true);
    assert.equal(existsSync(join(dir, ".agents", "hooks.json")), true);
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup project Codex keeps unrelated hooks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  mkdirSync(join(dir, ".codex"), { recursive: true });
  writeFileSync(
    join(dir, ".codex", "hooks.json"),
    JSON.stringify({
      hooks: {
        Stop: [{ hooks: [{ type: "command", command: "echo other" }] }],
      },
    }),
    "utf8",
  );
  try {
    await runSetup(quietOut(), ["codex", "--yes", "--url", "http://robot.test"], {
      projectRoot: dir,
    });
    const hooks = JSON.parse(readFileSync(join(dir, ".codex", "hooks.json"), "utf8"));
    assert.equal(hooks.hooks.Stop.length, 2);
    assert.equal(hooks.hooks.Stop[0].hooks[0].command, "echo other");
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});

test("runSetup --all --yes prints Codex trust reminder when a later IDE file is invalid", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-setup-"));
  const cfg = mkdtempSync(join(tmpdir(), "te-ucfg-"));
  const prev = process.env.TINY_ENGINEER_CONFIG_DIR;
  process.env.TINY_ENGINEER_CONFIG_DIR = cfg;
  mkdirSync(join(dir, ".agents"), { recursive: true });
  writeFileSync(join(dir, ".agents", "hooks.json"), "{not json", "utf8");
  /** @type {string[]} */
  const lines = [];
  const out = createOutput({
    quiet: false,
    style: createStyle({ color: false }),
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  try {
    await runSetup(out, ["--all", "--yes", "--url", "http://robot.test"], { projectRoot: dir });
    assert.equal(process.exitCode, 1);
    assert.equal(existsSync(join(dir, ".codex", "hooks.json")), true);
    const text = lines.join("\n");
    assert.match(text, /IMPORTANT/);
    assert.match(text, /\/hooks/);
    assert.match(text, /Chat mode does not run hooks/);
    assert.ok(lines.some((line) => line.includes("not valid JSON")));
  } finally {
    if (prev === undefined) delete process.env.TINY_ENGINEER_CONFIG_DIR;
    else process.env.TINY_ENGINEER_CONFIG_DIR = prev;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
    process.exitCode = 0;
  }
});
