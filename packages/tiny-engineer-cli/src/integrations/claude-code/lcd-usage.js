import {
  AI_USAGE_LCD_KEY,
  CLAUDE_BUDGET_LABEL,
  OVERALL_TIMEOUT_MS,
  STEP_TIMEOUT_MS,
  postBudgetLcd,
  postClaudeLoginLcd,
} from "../ai-usage-lcd.js";
import { fetchClaudeUsageResult } from "./usage-api.js";
import { remainingBudgetPercent } from "./usage-remaining.js";
import { resolveClaudeAccessToken } from "./usage-session.js";

export { AI_USAGE_LCD_KEY };

/**
 * @typedef {{
 *   url?: string,
 *   transport?: string,
 *   port?: string | null,
 * }} TransportOpts
 */

/**
 * @typedef {{
 *   resolveToken?: (opts?: { signal?: AbortSignal }) => Promise<string | null>,
 *   fetchUsage?: (token: string, opts?: { timeoutMs?: number, signal?: AbortSignal }) => Promise<{ json: Record<string, unknown> | null, loginNeeded: boolean }>,
 *   postLcd?: (pct: number, transport: TransportOpts) => Promise<unknown>,
 *   postLoginNeeded?: (transport: TransportOpts) => Promise<unknown>,
 *   overallTimeoutMs?: number,
 *   stepTimeoutMs?: number,
 *   env?: NodeJS.ProcessEnv,
 * }} LcdUsageDeps
 */

/**
 * After a completed Claude Code turn (`ring`), optionally show remaining plan budget.
 * A missing `/login`, HTTP 401, HTTP 429, or a payload with no plan window posts `LOGIN NEEDED`.
 * Fail-open: never throws; capped wall time; network and robot errors stay silent.
 *
 * @param {TransportOpts} [transport]
 * @param {LcdUsageDeps} [deps]
 * @returns {Promise<void>}
 */
export async function maybeShowClaudeUsageOnLcd(transport = {}, deps = {}) {
  const env = deps.env ?? process.env;
  if (env[AI_USAGE_LCD_KEY] !== "1") return;

  const overallTimeoutMs = deps.overallTimeoutMs ?? OVERALL_TIMEOUT_MS;
  const stepTimeoutMs = deps.stepTimeoutMs ?? STEP_TIMEOUT_MS;
  const resolveToken = deps.resolveToken ?? resolveClaudeAccessToken;
  const fetchUsage = deps.fetchUsage ?? fetchClaudeUsageResult;
  const postLcd = deps.postLcd ?? ((pct, opts) => postBudgetLcd(pct, opts, stepTimeoutMs, CLAUDE_BUDGET_LABEL));
  const postLoginNeeded = deps.postLoginNeeded ?? ((opts) => postClaudeLoginLcd(opts, stepTimeoutMs));

  const ac = new AbortController();
  let cancelled = false;
  const run = (async () => {
    const token = await resolveToken({ signal: ac.signal });
    if (cancelled || ac.signal.aborted) return;
    if (!token) {
      await postLoginNeeded(transport);
      return;
    }

    const usage = await fetchUsage(token, { timeoutMs: stepTimeoutMs, signal: ac.signal });
    if (cancelled || ac.signal.aborted) return;
    if (usage?.loginNeeded) {
      await postLoginNeeded(transport);
      return;
    }
    if (!usage?.json) return;

    const pct = remainingBudgetPercent(usage.json);
    if (cancelled || ac.signal.aborted) return;
    if (pct == null) {
      await postLoginNeeded(transport);
      return;
    }

    await postLcd(pct, transport);
  })();

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let overallTimer;
  const overallDeadline = new Promise((resolve) => {
    overallTimer = setTimeout(resolve, overallTimeoutMs);
  });

  try {
    await Promise.race([run.catch(() => {}), overallDeadline]);
  } catch {
    // fail-open
  } finally {
    cancelled = true;
    ac.abort();
    if (overallTimer !== undefined) clearTimeout(overallTimer);
  }
}
