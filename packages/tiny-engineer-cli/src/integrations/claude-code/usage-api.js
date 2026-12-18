import { spawn } from "node:child_process";

export const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
export const OAUTH_BETA = "oauth-2025-04-20";

/** Marker curl appends after the body. Token stays out of this string. */
export const CURL_STATUS_MARK = "__TE_HTTP_";

/**
 * @typedef {{ json: Record<string, unknown> | null, loginNeeded: boolean }} ClaudeUsageResult
 */

/**
 * @returns {string[]}
 */
export function curlArgs() {
  return ["--config", "-", "-w", `\n${CURL_STATUS_MARK}%{http_code}`];
}

/**
 * Split curl stdout into a usage object and whether the status needs `/login` on the LCD.
 * HTTP 401 and 429 set `loginNeeded`. Any other status, missing marker, or non-object body
 * yields `json: null` and `loginNeeded: false`.
 *
 * @param {string} stdout
 * @returns {ClaudeUsageResult}
 */
export function parseCurlUsage(stdout) {
  const idx = stdout.lastIndexOf(CURL_STATUS_MARK);
  if (idx < 0) return { json: null, loginNeeded: false };
  const status = Number(stdout.slice(idx + CURL_STATUS_MARK.length).trim());
  if (status === 401 || status === 429) return { json: null, loginNeeded: true };
  if (!Number.isFinite(status) || status < 200 || status >= 300) {
    return { json: null, loginNeeded: false };
  }
  const body = stdout.slice(0, idx).trim();
  if (!body) return { json: null, loginNeeded: false };
  try {
    const json = JSON.parse(body);
    if (!json || typeof json !== "object") return { json: null, loginNeeded: false };
    return { json, loginNeeded: false };
  } catch {
    return { json: null, loginNeeded: false };
  }
}

/**
 * Bearer stays in the config body, not in argv.
 * @param {string} token
 * @param {number} timeoutSec
 * @returns {string | null}
 */
export function curlConfig(token, timeoutSec) {
  if (!token || /[\r\n"]/.test(token)) return null;
  return [
    `header = "Authorization: Bearer ${token}"`,
    `header = "anthropic-beta: ${OAUTH_BETA}"`,
    `url = "${USAGE_URL}"`,
    "silent",
    `max-time = ${timeoutSec}`,
    "",
  ].join("\n");
}

/**
 * @param {AbortSignal | undefined} signal
 * @param {number} timeoutMs
 * @returns {{ signal: AbortSignal, done: () => void }}
 */
function composeSignal(signal, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const onAbort = () => ac.abort();
  if (signal?.aborted) ac.abort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: ac.signal,
    done() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} token
 * @param {number} timeoutMs
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<{ kind: "ok", json: Record<string, unknown> } | { kind: "unauthorized" } | { kind: "retry" } | { kind: "fail" }>}
 */
async function requestFetch(fetchImpl, token, timeoutMs, signal) {
  const composed = composeSignal(signal, timeoutMs);
  try {
    const res = await fetchImpl(USAGE_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "anthropic-beta": OAUTH_BETA,
        Accept: "application/json",
      },
      signal: composed.signal,
    });
    if (res.status === 401 || res.status === 429) return { kind: "unauthorized" };
    if (res.status === 403) return { kind: "retry" };
    if (!res.ok) return { kind: "fail" };
    const json = await res.json();
    if (!json || typeof json !== "object") return { kind: "fail" };
    return { kind: "ok", json: /** @type {Record<string, unknown>} */ (json) };
  } catch {
    if (signal?.aborted) return { kind: "fail" };
    return { kind: "retry" };
  } finally {
    composed.done();
  }
}

/**
 * @param {string} token
 * @param {{ timeoutMs: number, signal?: AbortSignal }} opts
 * @returns {Promise<ClaudeUsageResult>}
 */
function defaultSpawnCurl(token, opts) {
  const empty = { json: null, loginNeeded: false };
  const config = curlConfig(token, Math.max(opts.timeoutMs / 1000, 0.1));
  if (!config || opts.signal?.aborted) return Promise.resolve(empty);

  return new Promise((resolve) => {
    /** @type {import("node:child_process").ChildProcessWithoutNullStreams} */
    let child;
    try {
      child = spawn("curl", curlArgs(), { stdio: ["pipe", "pipe", "ignore"] });
    } catch {
      resolve(empty);
      return;
    }

    let settled = false;
    let out = "";
    const signal = opts.signal;

    /** @param {ClaudeUsageResult} value */
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };

    const onAbort = () => {
      child.kill("SIGKILL");
      finish(empty);
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(empty);
    }, opts.timeoutMs);

    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", () => finish(empty));
    child.on("close", () => {
      finish(parseCurlUsage(out));
    });
    child.stdin.write(config);
    child.stdin.end();
  });
}

/**
 * @param {string} token
 * @param {{
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   fetchImpl?: typeof fetch,
 *   spawnCurl?: (token: string, opts: { timeoutMs: number, signal?: AbortSignal }) => Promise<Record<string, unknown> | null>,
 * }} [opts]
 * @returns {Promise<ClaudeUsageResult>}
 */
export async function fetchClaudeUsageResult(token, opts = {}) {
  const empty = { json: null, loginNeeded: false };
  if (opts.signal?.aborted) return empty;
  const timeoutMs = opts.timeoutMs ?? 1500;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const primary = await requestFetch(fetchImpl, token, timeoutMs, opts.signal);
  if (primary.kind === "ok") return { json: primary.json, loginNeeded: false };
  if (primary.kind === "unauthorized") return { json: null, loginNeeded: true };
  if (primary.kind !== "retry" || opts.signal?.aborted) return empty;
  if (opts.spawnCurl) {
    const json = await opts.spawnCurl(token, { timeoutMs, signal: opts.signal });
    return { json: json && typeof json === "object" ? json : null, loginNeeded: false };
  }
  return defaultSpawnCurl(token, { timeoutMs, signal: opts.signal });
}

/**
 * Fetch Claude subscription usage. Node fetch first; one curl retry on 403 or network error.
 * HTTP 401 and 429 are `null` here; {@link fetchClaudeUsageResult} reports `loginNeeded` for those statuses.
 *
 * @param {string} token
 * @param {{
 *   timeoutMs?: number,
 *   signal?: AbortSignal,
 *   fetchImpl?: typeof fetch,
 *   spawnCurl?: (token: string, opts: { timeoutMs: number, signal?: AbortSignal }) => Promise<Record<string, unknown> | null>,
 * }} [opts]
 * @returns {Promise<Record<string, unknown> | null>}
 */
export async function fetchClaudeUsage(token, opts = {}) {
  const result = await fetchClaudeUsageResult(token, opts);
  return result.json;
}
