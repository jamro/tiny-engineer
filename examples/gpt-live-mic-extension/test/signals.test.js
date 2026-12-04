import assert from "node:assert/strict";
import test from "node:test";

import { runSession } from "../src/main.js";

test("SIGINT closes the session and play with exit 0", async () => {
  /** @type {Record<string, () => void>} */
  const signals = {};
  let liveClosed = false;
  let playFinished = false;
  /** @type {{ emitEvent: (event: object) => void, emitFrame: (frame: Buffer) => void }} */
  let robot;
  const done = runSession({
    env: {
      TINY_ENGINEER_URL: "http://robot.local",
      OPENAI_API_KEY: "sk-test-key",
      TINY_ENGINEER_TOKEN: "sekret-token",
    },
    log() {},
    error() {},
    openLive(opts) {
      return {
        start() {},
        append() {},
        mute() {},
        unmute() {},
        close() {
          liveClosed = true;
        },
        push(samples) {
          opts.onPcm(samples);
        },
      };
    },
    openPlay() {
      return {
        write() {},
        finish() {
          playFinished = true;
          return Promise.resolve({ status: 200, body: "{\"ok\":true}", error: null, preempted: false });
        },
      };
    },
    connect() {
      robot = { close() {}, emitEvent() {}, emitFrame() {} };
      return robot;
    },
    bindSignal(name, fn) {
      signals[name] = fn;
    },
  });
  // The session object returned by connect is the same object main annotates.
  robot.emitEvent({ type: "mic.down" });
  robot.emitEvent({ type: "mic.up" });
  signals.SIGINT();
  assert.equal(await done, 0);
  assert.equal(liveClosed, true);
  assert.equal(playFinished, false);
});

test("a live socket close exits non-zero and ends play", async () => {
  /** @type {() => void} */
  let drop = () => {};
  let playFinished = false;
  /** @type {{ emitEvent: (event: object) => void }} */
  let robot;
  /** @type {(samples: Int16Array) => void} */
  let push = () => {};
  const done = runSession({
    env: { TINY_ENGINEER_URL: "http://robot.local", OPENAI_API_KEY: "sk-test-key" },
    log() {},
    error() {},
    openLive(opts) {
      drop = () => opts.onClose();
      push = (samples) => opts.onPcm(samples);
      return { start() {}, append() {}, mute() {}, unmute() {}, close() {} };
    },
    openPlay() {
      return {
        write() {},
        finish() {
          playFinished = true;
          return Promise.resolve({ status: 200, body: "", error: null, preempted: false });
        },
      };
    },
    connect() {
      robot = { close() {}, emitEvent() {}, emitFrame() {} };
      return robot;
    },
    bindSignal() {},
  });
  robot.emitEvent({ type: "mic.down" });
  robot.emitEvent({ type: "mic.up" });
  push(Int16Array.from({ length: 160 }, () => 1000));
  drop();
  assert.equal(await done, 1);
  assert.equal(playFinished, true);
});
