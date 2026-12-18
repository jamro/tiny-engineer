import test from "node:test";
import assert from "node:assert/strict";

import { budgetLcdBody, CLAUDE_BUDGET_LABEL, loginNeededLcdBody } from "../src/integrations/ai-usage-lcd.js";
import { claudeCode } from "../src/integrations/claude-code/index.js";
import {
  AI_USAGE_LCD_KEY,
  maybeShowClaudeUsageOnLcd,
} from "../src/integrations/claude-code/lcd-usage.js";

const USAGE = {
  five_hour: { utilization: 20 },
  seven_day: { utilization: 40 },
};

/**
 * @param {Record<string, unknown> | null} json
 * @param {boolean} [loginNeeded]
 */
function usageResult(json, loginNeeded = false) {
  return async () => ({ json, loginNeeded });
}

test("maybeShowClaudeUsageOnLcd skips when unset", async () => {
  let posted = 0;
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: {},
      resolveToken: async () => "token",
      fetchUsage: usageResult(USAGE),
      postLcd: async () => {
        posted += 1;
      },
      postLoginNeeded: async () => {
        posted += 1;
      },
    },
  );
  assert.equal(posted, 0);
});

test("maybeShowClaudeUsageOnLcd skips when set to 0", async () => {
  let posted = 0;
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "0" },
      resolveToken: async () => "token",
      fetchUsage: usageResult(USAGE),
      postLcd: async () => {
        posted += 1;
      },
      postLoginNeeded: async () => {
        posted += 1;
      },
    },
  );
  assert.equal(posted, 0);
});

test("maybeShowClaudeUsageOnLcd posts one remaining percent", async () => {
  /** @type {number | null} */
  let pct = null;
  let loginPosts = 0;
  await maybeShowClaudeUsageOnLcd(
    { url: "http://robot.local" },
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => "token",
      fetchUsage: usageResult(USAGE),
      postLcd: async (value) => {
        pct = value;
      },
      postLoginNeeded: async () => {
        loginPosts += 1;
      },
    },
  );
  assert.equal(pct, 60);
  assert.equal(loginPosts, 0);
  assert.deepEqual(budgetLcdBody(/** @type {number} */ (pct), CLAUDE_BUDGET_LABEL), {
    line1: { text: "CLAUDE BUDGET" },
    line2: { text: "60.00%", align: "right" },
  });
});

test("maybeShowClaudeUsageOnLcd posts LOGIN NEEDED when the payload has no windows", async () => {
  let pctPosts = 0;
  let loginPosts = 0;
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => "token",
      fetchUsage: usageResult({}),
      postLcd: async () => {
        pctPosts += 1;
      },
      postLoginNeeded: async () => {
        loginPosts += 1;
      },
    },
  );
  assert.equal(loginPosts, 1);
  assert.equal(pctPosts, 0);
  assert.deepEqual(loginNeededLcdBody(), {
    line1: { text: "CLAUDE BUDGET" },
    line2: { text: "LOGIN NEEDED" },
  });
});

test("maybeShowClaudeUsageOnLcd posts LOGIN NEEDED when no login", async () => {
  let pctPosts = 0;
  let loginPosts = 0;
  let fetches = 0;
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => null,
      fetchUsage: async () => {
        fetches += 1;
        return { json: USAGE, loginNeeded: false };
      },
      postLcd: async () => {
        pctPosts += 1;
      },
      postLoginNeeded: async () => {
        loginPosts += 1;
      },
    },
  );
  assert.equal(loginPosts, 1);
  assert.equal(pctPosts, 0);
  assert.equal(fetches, 0);
});

test("maybeShowClaudeUsageOnLcd posts LOGIN NEEDED on HTTP 401", async () => {
  let pctPosts = 0;
  let loginPosts = 0;
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => "token",
      fetchUsage: usageResult(null, true),
      postLcd: async () => {
        pctPosts += 1;
      },
      postLoginNeeded: async () => {
        loginPosts += 1;
      },
    },
  );
  assert.equal(loginPosts, 1);
  assert.equal(pctPosts, 0);
});

test("maybeShowClaudeUsageOnLcd stays quiet when usage is unavailable", async () => {
  let posted = 0;
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => "token",
      fetchUsage: usageResult(null, false),
      postLcd: async () => {
        posted += 1;
      },
      postLoginNeeded: async () => {
        posted += 1;
      },
    },
  );
  assert.equal(posted, 0);
});

test("maybeShowClaudeUsageOnLcd swallows post errors", async () => {
  await assert.doesNotReject(() => maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => "token",
      fetchUsage: usageResult(USAGE),
      postLcd: async () => {
        throw new Error("lcd down");
      },
    },
  ));
  await assert.doesNotReject(() => maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: async () => null,
      postLoginNeeded: async () => {
        throw new Error("lcd down");
      },
    },
  ));
});

test("maybeShowClaudeUsageOnLcd respects overall timeout", async () => {
  let posted = 0;
  const started = Date.now();
  await maybeShowClaudeUsageOnLcd(
    {},
    {
      env: { [AI_USAGE_LCD_KEY]: "1" },
      resolveToken: () => new Promise((resolve) => setTimeout(() => resolve("token"), 80)),
      fetchUsage: usageResult(USAGE),
      postLcd: async () => {
        posted += 1;
      },
      postLoginNeeded: async () => {
        posted += 1;
      },
      overallTimeoutMs: 30,
    },
  );
  assert.ok(Date.now() - started < 200);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(posted, 0);
});

test("afterAnim skips budget when the animation is not ring", async () => {
  const prev = process.env[AI_USAGE_LCD_KEY];
  process.env[AI_USAGE_LCD_KEY] = "1";
  try {
    const started = Date.now();
    await claudeCode.afterAnim({ anim: "error" });
    assert.ok(Date.now() - started < 100);
  } finally {
    if (prev === undefined) delete process.env[AI_USAGE_LCD_KEY];
    else process.env[AI_USAGE_LCD_KEY] = prev;
  }
});
