import assert from "node:assert/strict";
import test from "node:test";

import { DROP_GAP_MS, IDLE_MS, PLAY_GAIN, TAIL_SAMPLES, createTurn } from "../src/turn.js";

function identity(samples) {
  return Int16Array.from(samples);
}

/**
 * @param {{ deferFinish?: boolean }} [options]
 */
function harness(options = {}) {
  const calls = [];
  const plays = [];
  const errors = [];
  /** @type {Record<number, () => void>} */
  const pending = {};
  const live = {
    start() {
      calls.push(["start"]);
    },
    append(samples) {
      calls.push(["append", Int16Array.from(samples)]);
    },
    mute() {
      calls.push(["mute"]);
    },
    unmute() {
      calls.push(["unmute"]);
    },
  };
  const turn = createTurn({
    live,
    openPlay() {
      const play = {
        writes: [],
        finished: false,
        write(samples) {
          play.writes.push(Int16Array.from(samples));
        },
        finish() {
          play.finished = true;
          if (options.deferFinish) {
            return new Promise((resolve) => {
              play.resolve = resolve;
            });
          }
          return Promise.resolve({ status: 200, error: null, preempted: false });
        },
      };
      plays.push(play);
      return play;
    },
    resampleUp: identity,
    resampleDown: identity,
    schedule(fn, ms) {
      assert.ok(ms === IDLE_MS || ms === DROP_GAP_MS);
      pending[ms] = fn;
      return fn;
    },
    clearTimer(fn) {
      for (const key of Object.keys(pending)) {
        if (pending[Number(key)] === fn) delete pending[Number(key)];
      }
    },
    onPlayError(result) {
      errors.push(result);
    },
  });
  return {
    turn,
    calls,
    plays,
    errors,
    fireTimer: () => pending[IDLE_MS]?.(),
    fireDrop: () => pending[DROP_GAP_MS]?.(),
  };
}

test("audio is forwarded before release, then a silence tail and mute", () => {
  const { turn, calls, plays } = harness();
  turn.down();
  turn.audio(Int16Array.from([4, 5, 6]));
  assert.equal(plays.length, 0);
  assert.equal(calls.some((call) => call[0] === "append"), true);
  const beforeUp = calls.length;
  turn.up();
  const tail = calls.slice(beforeUp).find((call) => call[0] === "append");
  assert.ok(tail);
  assert.equal(tail[1].length, TAIL_SAMPLES);
  assert.ok(tail[1].every((sample) => sample === 0));
  const muteAt = calls.findIndex((call, index) => index >= beforeUp && call[0] === "mute");
  const tailAt = calls.findIndex((call, index) => index >= beforeUp && call[0] === "append");
  assert.ok(muteAt > tailAt);
  assert.equal(plays.length, 0);
});

test("speak opens play only when the button is up, then idles and can start again", async () => {
  const { turn, calls, plays, errors, fireTimer } = harness();
  turn.down();
  turn.reply(Int16Array.from([1000, 1000, 1000]));
  assert.equal(plays.length, 0);
  turn.up();
  assert.equal(plays.length, 1);
  assert.equal(plays[0].writes[0][0], 1000 * PLAY_GAIN);
  assert.equal(calls.some((call) => call[0] === "append" && call[1].includes(1000)), false);

  fireTimer();
  assert.equal(plays[0].finished, true);
  await Promise.resolve();
  turn.reply(Int16Array.from([7, 8]));
  assert.equal(plays.length, 2);

  turn.down();
  await Promise.resolve();
  assert.equal(plays[1].finished, true);
  assert.equal(errors.length, 0);
  turn.audio(Int16Array.from([3, 4]));
  const forwarded = calls.filter((call) => call[0] === "append").at(-1);
  assert.deepEqual(Array.from(forwarded[1]), [3, 4]);
  const written = plays[1].writes.flatMap((chunk) => Array.from(chunk));
  assert.equal(written.includes(3), false);

  const starts = calls.filter((call) => call[0] === "start").length;
  turn.up();
  turn.down();
  assert.equal(calls.filter((call) => call[0] === "start").length, starts);
});

test("latency is button-down to first audio and button-up to playback", () => {
  let t = 0;
  const lines = [];
  const timed = createTurn({
    live: { start() {}, append() {}, mute() {}, unmute() {} },
    openPlay() {
      return {
        write() {},
        finish() {
          return Promise.resolve({ status: 200, preempted: false });
        },
      };
    },
    resampleUp: identity,
    resampleDown: identity,
    schedule() {
      return null;
    },
    clearTimer() {},
    log(line) {
      lines.push(line);
    },
    now: () => t,
  });
  timed.down();
  t = 500;
  timed.up();
  assert.equal(lines.some((line) => line.startsWith("latency speak")), false);
  t = 800;
  timed.reply(Int16Array.from([1]));
  assert.equal(lines.includes("latency reply 800ms after down"), true);
  assert.equal(lines.includes("latency speak 300ms after up"), true);
  timed.reply(Int16Array.from([2]));
  assert.equal(lines.filter((line) => line.startsWith("latency")).length, 2);
});

test("a press drops audio until release, then the next reply plays", () => {
  const { turn, plays } = harness();
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1]));
  assert.equal(plays.length, 1);

  turn.down();
  turn.reply(Int16Array.from([9, 9]));
  turn.up();
  assert.equal(plays.length, 1);

  turn.reply(Int16Array.from([4]));
  assert.equal(plays.length, 2);
  assert.equal(plays[1].writes[0][0], 4 * PLAY_GAIN);
});

test("a reply during drain waits, then plays on the next socket", async () => {
  const { turn, plays, errors, fireTimer } = harness({ deferFinish: true });
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1, 1]));
  assert.equal(plays.length, 1);

  fireTimer();
  turn.reply(Int16Array.from([2, 2]));
  turn.reply(Int16Array.from([3]));
  assert.equal(plays.length, 1);

  plays[0].resolve({ status: 200, error: null, preempted: false });
  await Promise.resolve();
  assert.equal(plays.length, 2);
  assert.deepEqual(Array.from(plays[1].writes[0]), [2 * PLAY_GAIN, 2 * PLAY_GAIN, 3 * PLAY_GAIN]);
  assert.equal(errors.length, 0);
});

test("a preempted drain drops audio that arrived while the clip finished", async () => {
  const { turn, plays, errors, fireTimer } = harness({ deferFinish: true });
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1]));
  fireTimer();
  turn.reply(Int16Array.from([5]));
  plays[0].resolve({ status: 409, error: "preempted", preempted: true });
  await Promise.resolve();
  assert.equal(plays.length, 1);
  assert.equal(errors.length, 0);

  turn.reply(Int16Array.from([6]));
  assert.equal(plays.length, 2);
  assert.equal(plays[1].writes[0][0], 6 * PLAY_GAIN);
});

test("a reply after release plays when the draining clip is preempted", async () => {
  const { turn, plays, errors, fireTimer } = harness({ deferFinish: true });
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1]));
  fireTimer();
  turn.reply(Int16Array.from([9]));
  turn.down();
  turn.reply(Int16Array.from([8]));
  turn.up();
  turn.reply(Int16Array.from([5, 5]));
  plays[0].resolve({ status: 409, error: "preempted", preempted: true });
  await Promise.resolve();
  assert.equal(plays.length, 2);
  assert.deepEqual(Array.from(plays[1].writes[0]), [5 * PLAY_GAIN, 5 * PLAY_GAIN]);
  assert.equal(errors.length, 0);
});

test("a reply after release plays when the draining clip fails", async () => {
  const { turn, plays, errors, fireTimer } = harness({ deferFinish: true });
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1]));
  fireTimer();
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([4]));
  plays[0].resolve({ status: 400, error: "closed", preempted: false });
  await Promise.resolve();
  assert.equal(plays.length, 2);
  assert.equal(plays[1].writes[0][0], 4 * PLAY_GAIN);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].status, 400);
});

test("button down drops audio parked while a clip drains", async () => {
  const { turn, plays, fireTimer } = harness({ deferFinish: true });
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1]));
  fireTimer();
  turn.reply(Int16Array.from([5]));
  turn.down();
  plays[0].resolve({ status: 200, error: null, preempted: false });
  await Promise.resolve();
  assert.equal(plays.length, 1);

  turn.up();
  turn.reply(Int16Array.from([6]));
  assert.equal(plays.length, 2);
  assert.equal(plays[1].writes[0][0], 6 * PLAY_GAIN);
});

test("reply playback is gained and clamped to int16", () => {
  const { turn, plays } = harness();
  turn.down();
  turn.up();
  turn.reply(Int16Array.from([1000, 20000, -20000]));
  assert.deepEqual(Array.from(plays[0].writes[0]), [3000, 32767, -32768]);
  assert.equal(PLAY_GAIN, 3);
});
