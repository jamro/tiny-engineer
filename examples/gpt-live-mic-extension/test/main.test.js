import assert from "node:assert/strict";
import test from "node:test";

import { createLogStamp, runSession } from "../src/main.js";

const TOKEN = "sekret-token";
const KEY = "sk-test-key";

function capture() {
  const lines = [];
  return {
    lines,
    log(line) {
      lines.push(line);
    },
    error(line) {
      lines.push(line);
    },
  };
}

test("log lines carry a clock, elapsed time, and the gap since the previous line", () => {
  let t = 1000;
  const stamp = createLogStamp(
    () => t,
    () => new Date(2026, 11, 3, 13, 59, 1, 234),
  );
  assert.equal(stamp("listening"), "13:59:01.234 +0ms dt=0ms listening");
  t = 1412;
  assert.equal(stamp("mic open"), "13:59:01.234 +412ms dt=412ms mic open");
});

test("missing key exits before any socket", async () => {
  let opened = false;
  const io = capture();
  const code = await runSession({
    env: { TINY_ENGINEER_URL: "http://robot.local" },
    log: io.log,
    error: io.error,
    openLive() {
      opened = true;
      throw new Error("should not connect");
    },
  });
  assert.equal(code, 1);
  assert.equal(opened, false);
  assert.equal(io.lines.some((line) => line.includes(KEY)), false);
});

test("https url exits before any socket", async () => {
  let opened = false;
  const io = capture();
  const code = await runSession({
    env: { TINY_ENGINEER_URL: "https://robot.local", OPENAI_API_KEY: KEY, TINY_ENGINEER_TOKEN: TOKEN },
    log: io.log,
    error: io.error,
    openLive() {
      opened = true;
      throw new Error("should not connect");
    },
  });
  assert.equal(code, 1);
  assert.equal(opened, false);
  assert.equal(io.lines.join("\n").includes(TOKEN), false);
  assert.equal(io.lines.join("\n").includes(KEY), false);
});

test("secrets stay off the output while the session runs", async () => {
  const io = capture();
  /** @type {Record<string, () => void>} */
  const signals = {};
  /** @type {{ mic: string, events: string } | null} */
  let urls = null;
  const code = runSession({
    env: { TINY_ENGINEER_URL: "http://robot.local", OPENAI_API_KEY: KEY, TINY_ENGINEER_TOKEN: TOKEN },
    log: io.log,
    error: io.error,
    openLive() {
      return { start() {}, append() {}, mute() {}, unmute() {}, close() {} };
    },
    connect(endpoints) {
      urls = endpoints;
      return { close() {} };
    },
    bindSignal(name, fn) {
      signals[name] = fn;
    },
  });
  assert.ok(urls.mic.includes(`token=${TOKEN}`));
  assert.ok(urls.events.includes(`token=${TOKEN}`));
  signals.SIGINT();
  assert.equal(await code, 0);
  const output = io.lines.join("\n");
  assert.equal(output.includes(TOKEN), false);
  assert.equal(output.includes(KEY), false);
  assert.match(output, /listening mic=ws:\/\/robot\.local:81\/mic\/? /);
  assert.doesNotMatch(output, /token=/);
});
