import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  DEFAULT_TRANSPORT,
  DEFAULT_URL,
  TOKEN_KEY,
  getBaseUrl,
  getSerialPort,
  listConnectionKeysInFile,
  normalizeTransport,
  resolveTransport,
} from "../config/env.js";
import { userEnvPath } from "../config/paths.js";
import { AI_USAGE_LCD_KEY } from "../integrations/cursor/lcd-usage.js";
import {
  aiUsageLcdGuide,
  aiUsageLcdPrompt,
  aiUsageLcdSkipMessage,
  budgetIdeIds,
} from "./ai-usage-lcd.js";
import { setupHelp } from "../help/setup.js";
import { isOurHookCommand } from "../integrations/hook-command.js";
import { all as allIntegrations, get as getIntegration } from "../integrations/registry.js";
import { hookCommandFor, pathSafeCodexCommand } from "./cliPath.js";
import { mergeEnvKey, readEnvKey, readJsonFile, writeJsonFile } from "./merge.js";
import { ask, confirm, multiSelect } from "./prompt.js";

/**
 * Hook command written into IDE config. Codex pins Node because desktop PATH often omits nvm.
 * @param {string} id
 * @param {string} [command]
 * @returns {string}
 */
function setupHookCommand(id, command) {
  const base = command ? `${command} hook ${id}` : hookCommandFor(id);
  return id === "codex" ? pathSafeCodexCommand(base) : base;
}

/**
 * Setup, uninstall, and doctor identify hooks by Tiny Engineer launcher name.
 * An override that detection cannot see would write hooks that later look missing.
 * @param {import("../util/output.js").Output} out
 * @param {string[]} ids
 * @param {string} [command]
 * @returns {boolean} true when the caller must stop
 */
function rejectUnidentifiableCommand(out, ids, command) {
  for (const id of ids) {
    const cliCommand = setupHookCommand(id, command);
    if (isOurHookCommand(cliCommand, id)) continue;
    if (command) {
      out.error(
        `--command ${command} is not a Tiny Engineer launcher (use tiny-engineer, tiny-engineer.js, tiny-engineer@<tag>, or a known tiny-engineer wrapper)`,
      );
    } else {
      out.error(`hook command for ${id} is not identifiable as Tiny Engineer: ${cliCommand}`);
    }
    process.exitCode = 1;
    return true;
  }
  return false;
}

/** Cold `npx` can exceed a few seconds; keep hook timeout comfortable. */
const DEFAULT_TIMEOUT = 30;

/**
 * @param {string[]} argv
 * @returns {{
 *   help: boolean,
 *   yes: boolean,
 *   all: boolean,
 *   dryRun: boolean,
 *   global: boolean,
 *   url?: string,
 *   transport?: string,
 *   port?: string,
 *   token?: string,
 *   command?: string,
 *   aiUsageLcd?: boolean,
 *   ides: string[],
 *   error?: string,
 * }}
 */
export function parseSetupArgs(argv) {
  let help = false;
  let yes = false;
  let all = false;
  let dryRun = false;
  let globalHooks = false;
  /** @type {string | undefined} */
  let url;
  /** @type {string | undefined} */
  let transport;
  /** @type {string | undefined} */
  let port;
  /** @type {string | undefined} */
  let token;
  /** @type {string | undefined} */
  let command;
  /** @type {boolean | undefined} */
  let aiUsageLcd;
  /** @type {string[]} */
  const ides = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }
    if (arg === "--yes" || arg === "-y") {
      yes = true;
      continue;
    }
    if (arg === "--all") {
      all = true;
      continue;
    }
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (arg === "--global") {
      globalHooks = true;
      continue;
    }
    if (arg === "--ai-usage-lcd") {
      aiUsageLcd = true;
      continue;
    }
    if (arg === "--no-ai-usage-lcd") {
      aiUsageLcd = false;
      continue;
    }
    if (arg === "--force-url" || arg === "--force-transport") {
      return {
        help,
        yes,
        all,
        dryRun,
        global: globalHooks,
        ides,
        error: `${arg} removed; interactive setup confirms replaces, --yes keeps existing`,
      };
    }
    if (arg === "--url") {
      const next = argv[++i];
      if (!next) return { help, yes, all, dryRun, global: globalHooks, ides, error: "--url requires a value" };
      url = next;
      continue;
    }
    if (arg.startsWith("--url=")) {
      url = arg.slice("--url=".length);
      if (!url) return { help, yes, all, dryRun, global: globalHooks, ides, error: "--url requires a value" };
      continue;
    }
    if (arg === "--transport") {
      const next = argv[++i];
      if (!next) {
        return { help, yes, all, dryRun, ides, error: "--transport requires a value" };
      }
      transport = next;
      continue;
    }
    if (arg.startsWith("--transport=")) {
      transport = arg.slice("--transport=".length);
      if (!transport) {
        return { help, yes, all, dryRun, ides, error: "--transport requires a value" };
      }
      continue;
    }
    if (arg === "--port") {
      const next = argv[++i];
      if (!next) return { help, yes, all, dryRun, ides, error: "--port requires a value" };
      port = next;
      continue;
    }
    if (arg.startsWith("--port=")) {
      port = arg.slice("--port=".length);
      if (!port) return { help, yes, all, dryRun, ides, error: "--port requires a value" };
      continue;
    }
    if (arg === "--token") {
      const next = argv[++i];
      if (next === undefined) return { help, yes, all, dryRun, ides, error: "--token requires a value" };
      token = next;
      continue;
    }
    if (arg.startsWith("--token=")) {
      token = arg.slice("--token=".length);
      continue;
    }
    if (arg === "--command") {
      const next = argv[++i];
      if (!next) return { help, yes, all, dryRun, ides, error: "--command requires a value" };
      command = next;
      continue;
    }
    if (arg.startsWith("--command=")) {
      command = arg.slice("--command=".length);
      if (!command) {
        return { help, yes, all, dryRun, ides, error: "--command requires a value" };
      }
      continue;
    }
    if (arg.startsWith("-")) {
      return { help, yes, all, dryRun, ides, error: `Unknown argument: ${arg}` };
    }
    ides.push(arg);
  }

  return {
    help,
    yes,
    all,
    dryRun,
    global: globalHooks,
    url,
    transport,
    port,
    token,
    command,
    aiUsageLcd,
    ides,
  };
}

/** Integrations that can install user-level hooks via `--global`. */
const GLOBAL_HOOK_IDES = new Set(["cursor", "claude-code", "codex"]);

/**
 * Antigravity (and therefore `--all`) cannot install user-level hooks.
 * @param {import("../util/output.js").Output} out
 * @param {string[]} ids
 * @returns {boolean} true when the caller must stop
 */
function rejectUnsupportedGlobal(out, ids) {
  const rejected = ids.filter((id) => !GLOBAL_HOOK_IDES.has(id));
  if (rejected.length === 0) return false;
  out.error(`--global not supported for: ${rejected.join(", ")}`);
  process.exitCode = 1;
  return true;
}

/**
 * @param {import("../util/output.js").Output} out
 * @param {typeof ask} askFn
 * @returns {Promise<boolean | null>} true = global, false = project, null = invalid
 */
async function askHookScope(out, askFn) {
  const raw = await askFn("Hook scope (global or project)", "global");
  const scopeAnswer = String(raw ?? "").trim().toLowerCase();
  if (scopeAnswer === "global" || scopeAnswer === "g" || scopeAnswer === "") return true;
  if (scopeAnswer === "project" || scopeAnswer === "p") return false;
  out.error(`invalid hook scope ${scopeAnswer} (use global or project)`);
  process.exitCode = 1;
  return null;
}

/**
 * @param {string} projectRoot
 * @returns {{ id: string, name: string, detected: boolean }[]}
 */
export function detectIntegrations(projectRoot) {
  return allIntegrations().map((integration) => ({
    id: integration.id,
    name: integration.name,
    detected: Boolean(integration.detect?.(projectRoot)),
  }));
}

/**
 * Warn when project `.env` overrides user/global connection keys.
 * @param {import("../util/output.js").Output} out
 * @param {string} projectRoot
 */
export function warnProjectOverrides(out, projectRoot) {
  const keys = listConnectionKeysInFile(join(projectRoot, ".env"));
  if (keys.length === 0) return;
  const named = keys.map((k) => (k === TOKEN_KEY ? `${TOKEN_KEY} (set)` : k)).join(", ");
  out.info(`warning: project .env overrides user config: ${named}`);
}

/**
 * Persist one connection key to user env with confirm / --yes keep rules.
 * @param {import("../util/output.js").Output} out
 * @param {{
 *   key: string,
 *   value: string,
 *   yes: boolean,
 *   dryRun: boolean,
 *   label: string,
 *   secret?: boolean,
 *   confirmFn?: typeof confirm,
 * }} opts
 * @returns {Promise<"created" | "updated" | "skipped" | "unchanged" | "kept" | "dry-run">}
 */
async function persistUserEnvKey(
  out,
  { key, value, yes, dryRun, label, secret = false, confirmFn = confirm },
) {
  const envPath = userEnvPath();
  const existing = readEnvKey(envPath, key);

  if (existing !== null && existing === value) {
    out.info(secret ? `${label}: unchanged` : `${label}=${existing} (unchanged)`);
    return "unchanged";
  }

  if (existing !== null && existing !== value) {
    if (yes) {
      out.info(`${label}: kept existing`);
      return "kept";
    }
    const prompt = secret
      ? `Replace stored ${label} in user config?`
      : `Replace user config ${label}: ${existing} → ${value}?`;
    const ok = await confirmFn(prompt, false);
    if (!ok) {
      out.info(`${label}: kept existing`);
      return "kept";
    }
  }

  if (dryRun) {
    out.info(`${label}: would write ${secret ? "(secret)" : value}`);
    return "dry-run";
  }

  const result = mergeEnvKey(envPath, key, value, { force: true, private: true });
  out.ok(`${label}: ${result}`);
  return result;
}

/**
 * @param {import("../util/output.js").Output} out
 * @param {string[]} argv
 * @param {{
 *   projectRoot?: string,
 *   home?: string,
 *   ask?: typeof ask,
 *   confirm?: typeof confirm,
 *   multiSelect?: typeof multiSelect,
 * }} [opts]
 */
export async function runSetup(
  out,
  argv,
  {
    projectRoot = process.cwd(),
    home = homedir(),
    ask: askFn = ask,
    confirm: confirmFn = confirm,
    multiSelect: multiSelectFn = multiSelect,
  } = {},
) {
  const args = parseSetupArgs(argv);
  if (args.error) {
    out.error(args.error);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(setupHelp());
    return;
  }

  if (args.yes && !args.all && args.ides.length === 0) {
    out.error("setup --yes requires --all or at least one ide id (claude-code, cursor, codex, antigravity)");
    process.exitCode = 1;
    return;
  }

  for (const id of args.ides) {
    if (!getIntegration(id)) {
      out.error(`Unknown integration: ${id} (available: ${allIntegrations().map((i) => i.id).join(", ")})`);
      process.exitCode = 1;
      return;
    }
  }

  if (args.global && (args.all || args.ides.length > 0)) {
    const ids = args.all ? allIntegrations().map((integration) => integration.id) : args.ides;
    if (rejectUnsupportedGlobal(out, ids)) return;
  }

  const userEnv = userEnvPath();
  warnProjectOverrides(out, projectRoot);

  const detected = detectIntegrations(projectRoot);
  /** @type {string[]} */
  let selected;

  if (args.all) {
    selected = allIntegrations().map((i) => i.id);
  } else if (args.ides.length > 0) {
    selected = args.ides;
  } else if (args.yes) {
    selected = [];
  } else {
    const detectedOpts = detected.filter((d) => d.detected);
    const choices =
      detectedOpts.length > 0
        ? detectedOpts.map((d) => ({ id: d.id, label: d.name }))
        : detected.map((d) => ({ id: d.id, label: d.name }));
    selected = await multiSelectFn("\nInstall Tiny Engineer hooks for:", choices);
  }

  if (selected.length === 0) {
    out.error("no integrations selected");
    process.exitCode = 1;
    return;
  }

  if (rejectUnidentifiableCommand(out, selected, args.command)) return;

  if (!args.yes && !args.global) {
    const globalChoice = await askHookScope(out, askFn);
    if (globalChoice === null) return;
    args.global = globalChoice;
  }

  if (args.global && rejectUnsupportedGlobal(out, selected)) return;

  /** @type {"project" | "user"} */
  const scope = args.global ? "user" : "project";

  if (!(await confirmCodexTrustUnderstood(out, selected, scope, args.yes, confirmFn))) {
    return;
  }

  if (!args.yes) {
    out.info(`\nConnection, saved in ${userEnv}`);
  }

  /** @type {"http" | "serial"} */
  let transport;
  if (args.transport !== undefined) {
    const normalized = normalizeTransport(args.transport);
    if (!normalized) {
      out.error(`invalid --transport ${args.transport} (use http or serial)`);
      process.exitCode = 1;
      return;
    }
    transport = normalized;
  } else if (args.yes) {
    const resolved = resolveTransport(undefined);
    if (resolved.error) {
      out.error(resolved.error);
      process.exitCode = 1;
      return;
    }
    transport = resolved.transport;
  } else {
    const current = resolveTransport(undefined);
    const defaultTransport = current.transport ?? DEFAULT_TRANSPORT;
    const answer = await askFn("Transport (http or serial)", defaultTransport);
    const normalized = normalizeTransport(answer);
    if (!normalized) {
      out.error(`invalid transport ${answer} (use http or serial)`);
      process.exitCode = 1;
      return;
    }
    transport = normalized;
  }

  /** @type {string | undefined} */
  let url = args.url;
  /** @type {string | undefined} */
  let port = args.port;
  /** @type {string | undefined} */
  let token = args.token;

  if (transport === "http") {
    if (!args.yes) {
      url = await askFn("Robot URL", url || getBaseUrl() || DEFAULT_URL);
      // Prompt only when --token absent so Enter cannot wipe the flag.
      if (args.token === undefined) {
        const tokenAnswer = await askFn("Access token, or empty to skip", "");
        token = tokenAnswer || undefined;
      }
    } else {
      url = url || getBaseUrl();
    }
  } else if (!args.yes) {
    const portDefault = port || getSerialPort() || "";
    const answer = await askFn("Serial port to connect, empty = autodetect", portDefault);
    port = answer || undefined;
  }

  const budgetIdes = budgetIdeIds(selected);
  /** @type {boolean | undefined} */
  let aiUsageLcd = args.aiUsageLcd;
  if (budgetIdes.length === 0) {
    if (aiUsageLcd !== undefined) out.info(aiUsageLcdSkipMessage(selected));
    aiUsageLcd = undefined;
  } else if (aiUsageLcd === undefined && !args.yes) {
    aiUsageLcd = await confirmFn(aiUsageLcdPrompt(budgetIdes), false);
  }

  /** @type {import("../integrations/types.js").InstallPlan[]} */
  const plans = [];

  for (const id of selected) {
    const integration = getIntegration(id);
    if (!integration?.planInstall || !integration.applyInstall) {
      out.error(`integration ${id} does not support setup`);
      process.exitCode = 1;
      return;
    }

    const cliCommand = setupHookCommand(id, args.command);

    const ctx = {
      projectRoot,
      cliCommand,
      timeout: DEFAULT_TIMEOUT,
      url,
      scope,
      home,
    };
    plans.push(integration.planInstall(ctx));
  }

  if (!args.yes) {
    const hookWhere = [...new Set(plans.map((plan) => plan.relativePath))].join(", ");
    const ok = await confirmFn(`\nWrite hooks to ${hookWhere}?`, true);
    if (!ok) {
      out.info("setup cancelled");
      process.exitCode = 0;
      return;
    }
  }

  /** @type {boolean | undefined} */
  const aiUsageLcdPreview = aiUsageLcd;

  if (args.dryRun) {
    out.ok("dry-run — no files written");
    out.info(scope === "user" ? "User hooks:" : "Project hooks:");
    for (const plan of plans) {
      out.info(`  ${plan.relativePath}`);
      out.info(`    events: ${plan.events.join(", ")}`);
      out.info(`    command: ${plan.commandPreview}`);
    }
    out.info(`User config (global): ${userEnv}`);
    out.info(`  TINY_ENGINEER_TRANSPORT=${transport}`);
    if (transport === "http" && url) {
      out.info(`  TINY_ENGINEER_URL=${url}`);
    }
    if (transport === "http" && token) {
      out.info(`  TINY_ENGINEER_TOKEN=(secret)`);
    }
    if (transport === "serial" && port) {
      out.info(`  TINY_ENGINEER_PORT=${port}`);
    }
    if (aiUsageLcdPreview !== undefined) {
      out.info(`  ${AI_USAGE_LCD_KEY}=${aiUsageLcdPreview ? "1" : "0"}`);
      if (aiUsageLcdPreview) {
        for (const line of aiUsageLcdGuide(budgetIdes)) out.info(line);
      }
    }
    printCodexTrustReminder(out, selected, scope);
    process.exitCode = 0;
    return;
  }

  let codexWrote = false;
  let codexTrustReminderPrinted = false;
  const remindCodexTrust = () => {
    if (codexTrustReminderPrinted || !selected.includes("codex")) return;
    printCodexTrustReminder(out, selected, scope);
    codexTrustReminderPrinted = true;
  };

  for (const plan of plans) {
    const integration = getIntegration(plan.ide);
    const cliCommand = setupHookCommand(plan.ide, args.command);
    const ctx = {
      projectRoot,
      cliCommand,
      timeout: DEFAULT_TIMEOUT,
      url,
      scope,
      home,
    };
    const abs = plan.path;
    const existing = readJsonFile(abs);
    if (existing === null && existsSync(abs)) {
      if (codexWrote) remindCodexTrust();
      out.error(`${plan.relativePath} is not valid JSON; fix it before running setup`);
      process.exitCode = 1;
      return;
    }
    if (!integration?.applyInstall) {
      if (codexWrote) remindCodexTrust();
      out.error(`integration ${plan.ide} does not support setup`);
      process.exitCode = 1;
      return;
    }
    const merged = integration.applyInstall(ctx, existing);
    writeJsonFile(abs, merged);
    out.ok(plan.relativePath);
    if (plan.ide === "codex") {
      codexWrote = true;
      remindCodexTrust();
    }
  }

  if (args.yes) out.info(`User config: ${userEnv}`);
  await persistUserEnvKey(out, {
    key: "TINY_ENGINEER_TRANSPORT",
    value: transport,
    yes: args.yes,
    dryRun: false,
    label: "TINY_ENGINEER_TRANSPORT",
    confirmFn,
  });

  if (transport === "http" && url) {
    await persistUserEnvKey(out, {
      key: "TINY_ENGINEER_URL",
      value: url,
      yes: args.yes,
      dryRun: false,
      label: "TINY_ENGINEER_URL",
      confirmFn,
    });
  }

  if (transport === "http" && token) {
    await persistUserEnvKey(out, {
      key: TOKEN_KEY,
      value: token,
      yes: args.yes,
      dryRun: false,
      label: "TINY_ENGINEER_TOKEN",
      secret: true,
      confirmFn,
    });
  }

  if (transport === "serial" && port) {
    await persistUserEnvKey(out, {
      key: "TINY_ENGINEER_PORT",
      value: port,
      yes: args.yes,
      dryRun: false,
      label: "TINY_ENGINEER_PORT",
      confirmFn,
    });
  }

  if (aiUsageLcd !== undefined) {
    const budgetWrite = await persistUserEnvKey(out, {
      key: AI_USAGE_LCD_KEY,
      value: aiUsageLcd ? "1" : "0",
      yes: args.yes,
      dryRun: false,
      label: AI_USAGE_LCD_KEY,
      confirmFn,
    });
    if (aiUsageLcd && budgetWrite !== "kept") {
      for (const line of aiUsageLcdGuide(budgetIdes)) out.info(line);
    }
  }

  remindCodexTrust();
  out.ok("setup complete — run: tiny-engineer doctor");
  process.exitCode = 0;
}

/**
 * Codex skips unreviewed hooks. Remind after a Codex install or dry-run.
 * @param {import("../util/output.js").Output} out
 * @param {string[]} selected
 * @param {"project" | "user"} scope
 */
function printCodexTrustReminder(out, selected, scope) {
  if (!selected.includes("codex")) return;
  printCodexImportant(out, scope);
}

/**
 * Print the Codex trust block under an IMPORTANT header so it stands apart
 * from the rest of setup output. Quiet mode still shows this required notice.
 * @param {import("../util/output.js").Output} out
 * @param {"project" | "user"} scope
 */
function printCodexImportant(out, scope) {
  const write = (line) => {
    if (out.quiet) console.error(line);
    else out.info(line);
  };
  write("");
  write(out.style.bold("IMPORTANT"));
  for (const line of codexTrustLines(scope)) write(line);
  write("");
}

/**
 * @param {"project" | "user"} scope
 * @returns {string[]}
 */
function codexTrustLines(scope) {
  const lines = [
    "Codex skips new or changed hooks until you review and trust them. Trust follows the hook definition, so review again after setup writes or edits hooks.",
    "In the Codex CLI run /hooks. In the Codex desktop app use Review hooks or Settings → Hooks.",
    "Codex hooks run in the Codex CLI and in ChatGPT Desktop Work mode. Chat mode does not run hooks.",
  ];
  if (scope === "project") {
    lines.push("Project Codex hooks run only after the project is trusted.");
  } else {
    lines.push(
      "User Codex hooks load in an untrusted project, but Codex still skips them until you review them.",
    );
  }
  return lines;
}

/**
 * Interactive Codex setup prints the trust rules and waits for an explicit yes.
 * A no or empty answer reprints the IMPORTANT block and asks again.
 * `--yes` prints the same rules later and does not prompt.
 * @param {import("../util/output.js").Output} out
 * @param {string[]} selected
 * @param {"project" | "user"} scope
 * @param {boolean} yes
 * @param {typeof confirm} confirmFn
 * @returns {Promise<boolean>}
 */
async function confirmCodexTrustUnderstood(out, selected, scope, yes, confirmFn) {
  if (!selected.includes("codex") || yes) return true;
  for (;;) {
    printCodexImportant(out, scope);
    const ok = await confirmFn(
      "I understand Codex will skip these hooks until I review them",
      false,
    );
    if (ok) return true;
  }
}

