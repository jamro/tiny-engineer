import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { createLogStamp, robotSocketUrls, runSession } from "../src/main.js";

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

test("socket urls use port 81 and drop an http port", () => {
  assert.deepEqual(robotSocketUrls("http://robot.local:8080", "sekret"), {
    mic: "ws://robot.local:81/mic?token=sekret",
    events: "ws://robot.local:81/events?token=sekret",
  });
  assert.deepEqual(robotSocketUrls("http://robot.local", ""), {
    mic: "ws://robot.local:81/mic",
    events: "ws://robot.local:81/events",
  });
});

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

/**
 * @returns {typeof FakeSocket}
 */
function robotSockets() {
  /** @type {InstanceType<typeof FakeSocket>[]} */
  const created = [];
  class FakeSocket extends EventEmitter {
    /**
     * @param {string} url
     */
    constructor(url) {
      super();
      this.url = url;
      created.push(this);
    }

    close() {}
  }
  return { FakeSocket, created };
}

test("a robot socket error is logged once as down and keeps the error code", async () => {
  const { FakeSocket, created } = robotSockets();
  const io = capture();
  /** @type {Record<string, () => void>} */
  const signals = {};
  const code = runSession({
    env: { TINY_ENGINEER_URL: "http://robot.local", OPENAI_API_KEY: KEY, TINY_ENGINEER_TOKEN: TOKEN },
    log: io.log,
    error: io.error,
    openLive() {
      return { start() {}, append() {}, mute() {}, unmute() {}, close() {} };
    },
    WebSocketImpl: FakeSocket,
    bindSignal(name, fn) {
      signals[name] = fn;
    },
  });
  assert.equal(created.length, 2);
  const fault = new Error("connect ETIMEDOUT 10.0.0.5:81");
  fault.code = "ETIMEDOUT";
  created[0]?.emit("error", fault);
  created[0]?.emit("close", 1006, Buffer.from(""));
  created[1]?.emit("error", fault);
  created[1]?.emit("close", 1006, Buffer.from(""));
  const output = io.lines.join("\n");
  assert.match(output, /mic error ETIMEDOUT connect ETIMEDOUT 10\.0\.0\.5:81/);
  assert.match(output, /events error ETIMEDOUT connect ETIMEDOUT 10\.0\.0\.5:81/);
  assert.equal(output.match(/robot down, no reconnect/g)?.length, 1);
  assert.equal(output.includes(TOKEN), false);
  signals.SIGINT?.();
  assert.equal(await code, 0);
});

test("an intentional stop does not log robot down", async () => {
  const { FakeSocket, created } = robotSockets();
  const io = capture();
  /** @type {Record<string, () => void>} */
  const signals = {};
  const code = runSession({
    env: { TINY_ENGINEER_URL: "http://robot.local", OPENAI_API_KEY: KEY },
    log: io.log,
    error: io.error,
    openLive() {
      return { start() {}, append() {}, mute() {}, unmute() {}, close() {} };
    },
    WebSocketImpl: FakeSocket,
    bindSignal(name, fn) {
      signals[name] = fn;
    },
  });
  signals.SIGINT?.();
  created[0]?.emit("close", 1000, Buffer.from(""));
  created[1]?.emit("close", 1000, Buffer.from(""));
  assert.equal(io.lines.some((line) => line.includes("robot down")), false);
  assert.equal(await code, 0);
});
