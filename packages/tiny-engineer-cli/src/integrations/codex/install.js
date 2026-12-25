import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const CODEX_EVENTS = [
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "SubagentStart",
  "PreCompact",
  "PermissionRequest",
  "Stop",
  "Interrupt",
];

const SHORT_TIMEOUT_EVENTS = new Set(["SessionEnd", "Interrupt"]);
/** Codex always runs SessionEnd synchronously and warns when async is true. */
const SYNC_EVENTS = new Set(["SessionEnd"]);

/**
 * User-level Codex hooks file. Non-empty CODEX_HOME wins; otherwise home `.codex/hooks.json`.
 * @param {{ home?: string, env?: NodeJS.ProcessEnv }} [opts]
 * @returns {string}
 */
export function userCodexHooksPath(opts = {}) {
  const env = opts.env ?? process.env;
  const codexHome = env.CODEX_HOME;
  if (typeof codexHome === "string" && codexHome.trim()) {
    return join(codexHome, "hooks.json");
  }
  return join(opts.home ?? homedir(), ".codex", "hooks.json");
}

/**
 * @param {string} projectRoot
 * @returns {boolean}
 */
export function detect(projectRoot) {
  return (
    existsSync(join(projectRoot, ".codex")) ||
    existsSync(join(projectRoot, ".codex", "hooks.json"))
  );
}

/**
 * @returns {string}
 */
export function configRelativePath() {
  return ".codex/hooks.json";
}

/**
 * Split a hook command into shell-ish tokens, keeping quoted strings intact.
 * @param {string} command
 * @returns {string[]}
 */
function commandTokens(command) {
  /** @type {string[]} */
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match = re.exec(command);
  while (match) {
    tokens.push(match[1] ?? match[2] ?? match[3]);
    match = re.exec(command);
  }
  return tokens;
}

/**
 * @param {string} token
 * @returns {string}
 */
function tokenBasename(token) {
  const normalized = token.replaceAll("\\", "/");
  const slash = normalized.lastIndexOf("/");
  return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

/**
 * @param {string} token
 * @returns {boolean}
 */
function identifiesTinyEngineer(token) {
  const base = tokenBasename(token);
  return base === "tiny-engineer" || base === "tiny-engineer.js" || base.startsWith("tiny-engineer@");
}

/**
 * True for a Tiny Engineer Codex CLI invocation or the repo dogfood wrapper.
 * Substring hits in unrelated arguments do not count.
 * @param {string} command
 * @returns {boolean}
 */
export function isOurCommand(command) {
  if (typeof command !== "string") return false;
  const tokens = commandTokens(command.trim());
  if (tokens.length === 0) return false;
  if (tokens.some((token) => tokenBasename(token) === "tiny-engineer-codex.sh")) {
    return true;
  }
  if (tokens.length < 2) return false;
  if (tokens[tokens.length - 2] !== "hook" || tokens[tokens.length - 1] !== "codex") {
    return false;
  }
  return tokens.some(identifiesTinyEngineer);
}

/**
 * @param {unknown} eventBlock
 * @returns {boolean}
 */
function blockHasOurs(eventBlock) {
  if (!Array.isArray(eventBlock)) return false;
  for (const wrapper of eventBlock) {
    const hooks = wrapper?.hooks;
    if (!Array.isArray(hooks)) continue;
    for (const h of hooks) {
      if (isOurCommand(h?.command)) return true;
    }
  }
  return false;
}

/**
 * True when a Codex hooks object contains a Tiny Engineer command or the dogfood wrapper.
 * Metadata strings such as `description` do not count.
 * @param {unknown} existing
 * @returns {boolean}
 */
export function configHasOurHook(existing) {
  if (!existing || typeof existing !== "object") return false;
  const hooks = /** @type {{ hooks?: unknown }} */ (existing).hooks;
  if (!hooks || typeof hooks !== "object") return false;
  return Object.values(hooks).some(blockHasOurs);
}

/**
 * @param {string} path
 * @returns {object | null}
 */
function readConfig(path) {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ scope?: "project" | "user", home?: string, projectRoot?: string, env?: NodeJS.ProcessEnv }} ctx
 * @returns {string}
 */
export function hooksConfigPath(ctx) {
  if (ctx.scope === "user") {
    return userCodexHooksPath({ home: ctx.home, env: ctx.env });
  }
  return join(ctx.projectRoot ?? "", configRelativePath());
}

/**
 * @param {string} event
 * @param {number} defaultTimeout
 * @returns {number}
 */
export function timeoutForEvent(event, defaultTimeout) {
  return SHORT_TIMEOUT_EVENTS.has(event) ? 3 : defaultTimeout;
}

/**
 * @param {string} event
 * @returns {boolean}
 */
export function asyncForEvent(event) {
  return !SYNC_EVENTS.has(event);
}

/**
 * @param {string} event
 * @param {import("../types.js").InstallContext} ctx
 * @returns {{ type: "command", command: string, async: boolean, timeout: number }}
 */
function desiredHandler(event, ctx) {
  return {
    type: "command",
    command: ctx.cliCommand,
    async: asyncForEvent(event),
    timeout: timeoutForEvent(event, ctx.timeout),
  };
}

/**
 * Refresh Tiny Engineer handlers already present for this event.
 * @param {unknown} eventBlock
 * @param {{ type: "command", command: string, async: boolean, timeout: number }} handler
 * @returns {unknown[] | null}
 */
function refreshOurs(eventBlock, handler) {
  if (!Array.isArray(eventBlock) || !blockHasOurs(eventBlock)) return null;
  return eventBlock.map((wrapper) => {
    if (!wrapper || typeof wrapper !== "object" || !Array.isArray(wrapper.hooks)) return wrapper;
    return {
      ...wrapper,
      hooks: wrapper.hooks.map((hook) =>
        isOurCommand(hook?.command) ? { ...hook, ...handler } : hook,
      ),
    };
  });
}

/**
 * @param {import("../types.js").InstallContext} ctx
 * @returns {import("../types.js").InstallPlan}
 */
export function planInstall(ctx) {
  const path = hooksConfigPath(ctx);
  return {
    ide: "codex",
    path,
    relativePath: ctx.scope === "user" ? path : configRelativePath(),
    events: [...CODEX_EVENTS],
    commandPreview: ctx.cliCommand,
  };
}

/**
 * @param {import("../types.js").InstallContext} ctx
 * @param {object | null} existing
 * @returns {object}
 */
export function applyInstall(ctx, existing) {
  /** @type {Record<string, unknown>} */
  const root =
    existing && typeof existing === "object" ? structuredClone(existing) : {};

  /** @type {Record<string, unknown>} */
  const hooks =
    root.hooks && typeof root.hooks === "object"
      ? /** @type {Record<string, unknown>} */ (root.hooks)
      : {};

  for (const event of CODEX_EVENTS) {
    const handler = desiredHandler(event, ctx);
    const refreshed = refreshOurs(hooks[event], handler);
    if (refreshed) {
      hooks[event] = refreshed;
      continue;
    }
    const list = Array.isArray(hooks[event]) ? [...hooks[event]] : [];
    list.push({ hooks: [handler] });
    hooks[event] = list;
  }

  root.hooks = hooks;
  return root;
}

/**
 * @param {object | null} existing
 * @returns {number}
 */
function countOurs(existing) {
  if (!existing?.hooks || typeof existing.hooks !== "object") return 0;
  let n = 0;
  for (const eventBlock of Object.values(existing.hooks)) {
    if (!Array.isArray(eventBlock)) continue;
    for (const wrapper of eventBlock) {
      const hooks = wrapper?.hooks;
      if (!Array.isArray(hooks)) continue;
      for (const h of hooks) {
        if (isOurCommand(h?.command)) n++;
      }
    }
  }
  return n;
}

/**
 * @param {string} projectRoot
 * @param {{ scope?: "project" | "user", home?: string, env?: NodeJS.ProcessEnv }} [opts]
 * @returns {import("../types.js").UninstallPlan}
 */
export function planUninstall(projectRoot, opts = {}) {
  const user = opts.scope === "user";
  const path = hooksConfigPath({
    scope: user ? "user" : "project",
    home: opts.home,
    projectRoot,
    env: opts.env,
  });
  const relativePath = user ? path : configRelativePath();
  const existing = readConfig(path);
  const removeCount = countOurs(existing);
  return {
    ide: "codex",
    path,
    relativePath,
    removeCount,
    detail: removeCount === 1 ? "1 hook entry" : `${removeCount} hook entries`,
  };
}

/**
 * @param {object | null} existing
 * @returns {object}
 */
export function applyUninstall(existing) {
  if (!existing || typeof existing !== "object") {
    return { hooks: {} };
  }

  /** @type {Record<string, unknown>} */
  const root = structuredClone(existing);
  /** @type {Record<string, unknown>} */
  const hooks =
    root.hooks && typeof root.hooks === "object"
      ? /** @type {Record<string, unknown>} */ (root.hooks)
      : {};

  /** @type {Record<string, unknown>} */
  const next = {};
  for (const [event, eventBlock] of Object.entries(hooks)) {
    if (!Array.isArray(eventBlock)) continue;
    /** @type {object[]} */
    const keptWrappers = [];
    for (const wrapper of eventBlock) {
      if (!wrapper || typeof wrapper !== "object") continue;
      const inner = Array.isArray(wrapper.hooks) ? wrapper.hooks : [];
      const keptInner = inner.filter((h) => !isOurCommand(h?.command));
      if (keptInner.length === 0) continue;
      keptWrappers.push({ ...wrapper, hooks: keptInner });
    }
    if (keptWrappers.length > 0) next[event] = keptWrappers;
  }
  root.hooks = next;
  return root;
}
