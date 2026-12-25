import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  DEFAULT_URL,
  TOKEN_KEY,
  getBaseUrl,
  getToken,
  listConnectionKeysInFile,
  resolveTransport,
} from "../config/env.js";
import { userEnvPath } from "../config/paths.js";
import { doctorHelp } from "../help/doctor.js";
import { configHasOurHook, userCodexHooksPath } from "../integrations/codex/install.js";
import { all as allIntegrations } from "../integrations/registry.js";
import { robotHealth } from "../robot/transport.js";
import { parseCommonArgs } from "../util/args.js";
import { readJsonFile } from "./merge.js";

/**
 * @param {unknown} value
 * @returns {string}
 */
function collectCommands(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(collectCommands).join("\n");
  if (value && typeof value === "object") {
    return Object.values(value).map(collectCommands).join("\n");
  }
  return "";
}

/**
 * @param {string} projectRoot
 * @param {string} ideId
 * @param {string} relativePath
 * @returns {boolean}
 */
export function configHasHook(projectRoot, ideId, relativePath) {
  return configHasHookAt(join(projectRoot, relativePath), ideId);
}

/**
 * @param {string} absPath
 * @param {string} ideId
 * @returns {boolean}
 */
export function configHasHookAt(absPath, ideId) {
  const data = readJsonFile(absPath);
  if (!data) return false;
  if (ideId === "codex") return configHasOurHook(data);
  const blob = collectCommands(data);
  return blob.includes(`hook ${ideId}`) || blob.includes(`tiny-engineer-${ideId}`);
}

/**
 * @param {string} baseUrl
 * @returns {Promise<{ ok: boolean, detail: string }>}
 */
export async function checkHealth(baseUrl) {
  return robotHealth({ url: baseUrl, transport: "http" });
}

/**
 * @param {import("../util/output.js").Output} out
 * @param {string} projectRoot
 */
export function reportProjectOverrides(out, projectRoot) {
  const keys = listConnectionKeysInFile(join(projectRoot, ".env"));
  if (keys.length === 0) {
    out.info("project .env overrides: none");
    return;
  }
  const named = keys.map((k) => (k === TOKEN_KEY ? `${TOKEN_KEY} (set)` : k)).join(", ");
  out.info(`project .env overrides user config: ${named}`);
}

/**
 * @param {import("../util/output.js").Output} out
 * @param {string[]} argv
 * @param {{ projectRoot?: string, home?: string }} [opts]
 */
export async function runDoctor(out, argv, { projectRoot = process.cwd(), home = homedir() } = {}) {
  const args = parseCommonArgs(argv);
  if (args.error) {
    out.error(args.error);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(doctorHelp());
    return;
  }
  if (args.rest.length > 0) {
    out.error(`Unexpected argument: ${args.rest[0]}`);
    process.exitCode = 1;
    return;
  }

  const resolved = resolveTransport(args.transport);
  if (resolved.error) {
    out.error(resolved.error);
    process.exitCode = 1;
    return;
  }

  const url = args.url ?? getBaseUrl() ?? DEFAULT_URL;
  const token = getToken();
  const userEnv = userEnvPath();

  out.ok(`transport: ${resolved.transport}`);
  if (resolved.transport === "http") {
    out.ok(`url: ${url}`);
    out.info(`token: ${token ? "set" : "not set"}`);
  } else if (args.port) {
    out.info(`port: ${args.port}`);
  }

  out.info(`user config: ${userEnv}${existsSync(userEnv) ? " (present)" : " (absent)"}`);
  reportProjectOverrides(out, projectRoot);

  for (const integration of allIntegrations()) {
    const detected = Boolean(integration.detect?.(projectRoot));
    const rel = integration.configRelativePath?.() ?? "";
    const wired = rel ? configHasHook(projectRoot, integration.id, rel) : false;
    const mark = wired ? "hooks ok" : detected ? "detected, hooks missing" : "not detected";
    out.info(`${integration.id}: ${mark}${rel ? ` (${rel})` : ""}`);
  }

  const userHooksPath = join(home, ".cursor", "hooks.json");
  const userWired = configHasHook(home, "cursor", ".cursor/hooks.json");
  out.info(`cursor user: ${userWired ? "hooks ok" : "hooks absent"} (${userHooksPath})`);

  const claudeUserHooksPath = join(home, ".claude", "settings.json");
  const claudeUserWired = configHasHook(home, "claude-code", ".claude/settings.json");
  out.info(
    `claude-code user: ${claudeUserWired ? "hooks ok" : "hooks absent"} (${claudeUserHooksPath})`,
  );

  const codexUserHooksPath = userCodexHooksPath({ home });
  const codexUserWired = configHasHookAt(codexUserHooksPath, "codex");
  out.info(
    `codex user: ${codexUserWired ? "hooks ok" : "hooks absent"} (${codexUserHooksPath})`,
  );

  try {
    readFileSync(join(projectRoot, ".env"), "utf8");
    out.info("project .env: present");
  } catch {
    out.info("project .env: absent");
  }

  const health = await robotHealth({
    url: args.url,
    transport: args.transport,
    port: args.port,
  });
  if (health.ok) {
    out.ok(`health: ok (${health.detail.slice(0, 80)})`);
  } else {
    out.error(`health: ${health.detail}`);
  }
  process.exitCode = 0;
}
