import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { PLAY_AHEAD_SAMPLES, PLAY_FRAME_SAMPLES, playSocketUrl, startPlay } from "../src/play.js";

/**
 * @returns {typeof FakeSocket}
 */
function fakeSockets() {
  /** @type {InstanceType<typeof FakeSocket>[]} */
  const created = [];
  class FakeSocket extends EventEmitter {
    static OPEN = 1;

    /**
     * @param {string} url
     */
    constructor(url) {
      super();
      this.url = url;
      this.readyState = 0;
      /** @type {Array<string | Buffer>} */
      this.sent = [];
      created.push(this);
    }

    /**
     * @param {string | Buffer} data
     */
    send(data) {
      this.sent.push(data);
    }

    close() {
      this.readyState = 3;
    }
  }
  return { FakeSocket, created };
}

test("play socket url uses port 81 and the token query", () => {
  assert.equal(playSocketUrl("http://robot.local", "sekret"), "ws://robot.local:81/play?token=sekret");
  assert.equal(playSocketUrl("http://robot.local", ""), "ws://robot.local:81/play");
});

test("reply audio is raw PCM on the play socket and never HTTP", async () => {
  const { FakeSocket, created } = fakeSockets();
  const play = startPlay({
    baseUrl: "http://robot.local",
    token: "sekret",
    WebSocketImpl: FakeSocket,
  });
  const socket = created[0];
  assert.ok(socket);
  assert.equal(socket.url, "ws://robot.local:81/play?token=sekret");
  assert.equal(socket.url.includes("Bearer"), false);

  play.write(Int16Array.from([1, -2]));
  play.write(Int16Array.from([3]));
  const finished = play.finish();
  socket.readyState = FakeSocket.OPEN;
  socket.emit("open");

  assert.deepEqual(socket.sent.slice(0, 3).map((frame) => (Buffer.isBuffer(frame) ? "bin" : frame)), [
    '{"name":"talking"}',
    "bin",
    "bin",
  ]);
  assert.equal(socket.sent.filter((frame) => frame === '{"name":"talking"}').length, 1);
  assert.equal(socket.sent[1].readInt16LE(0), 1);
  assert.equal(socket.sent[1].readInt16LE(2), -2);
  assert.equal(socket.sent[2].readInt16LE(0), 3);
  assert.equal(socket.sent[3], '{"end":true}');
  assert.equal(
    socket.sent.some((frame) => String(frame).includes("POST") || String(frame).includes("RIFF")),
    false,
  );

  socket.emit("message", Buffer.from('{"ok":true,"played_ms":1}'));
  const result = await finished;
  assert.equal(result.status, 200);
  assert.equal(result.preempted, false);
  assert.equal(socket.readyState, 3);
});

test("a preempted text frame completes the turn", async () => {
  const { FakeSocket, created } = fakeSockets();
  const play = startPlay({
    baseUrl: "http://robot.local",
    token: null,
    WebSocketImpl: FakeSocket,
  });
  const socket = created[0];
  assert.ok(socket);
  socket.readyState = FakeSocket.OPEN;
  play.write(Int16Array.from([4]));
  socket.emit("message", '{"ok":false,"error":"preempted"}');
  const result = await play.finish();
  assert.equal(result.preempted, true);
  assert.equal(result.error, "preempted");
});

test("a long reply is split under the frame cap and end waits for the paced frames", () => {
  const { FakeSocket, created } = fakeSockets();
  let now = 0;
  /** @type {Array<{ fn: () => void, ms: number }>} */
  const timers = [];
  const play = startPlay({
    baseUrl: "http://robot.local",
    token: null,
    WebSocketImpl: FakeSocket,
    now: () => now,
    schedule(fn, ms) {
      const timer = { fn, ms };
      timers.push(timer);
      return timer;
    },
    clearSchedule(timer) {
      const index = timers.indexOf(/** @type {{ fn: () => void, ms: number }} */ (timer));
      if (index >= 0) timers.splice(index, 1);
    },
  });
  const socket = created[0];
  assert.ok(socket);
  socket.readyState = FakeSocket.OPEN;

  const samples = new Int16Array(PLAY_FRAME_SAMPLES * 3);
  samples[0] = 7;
  samples[PLAY_FRAME_SAMPLES] = 8;
  samples[PLAY_FRAME_SAMPLES * 2] = 9;
  play.write(samples);
  play.finish();

  const bins = socket.sent.filter((frame) => Buffer.isBuffer(frame));
  assert.equal(bins.length, 2);
  assert.equal(bins[0].length, PLAY_FRAME_SAMPLES * 2);
  assert.ok(bins[0].length <= 15 * 1024);
  assert.equal(bins[0].readInt16LE(0), 7);
  assert.equal(bins[1].readInt16LE(0), 8);
  assert.equal(socket.sent.includes('{"end":true}'), false);

  now += 1000;
  for (const timer of timers.splice(0)) timer.fn();

  const binsAfter = socket.sent.filter((frame) => Buffer.isBuffer(frame));
  assert.equal(binsAfter.length, 3);
  assert.equal(binsAfter[2].readInt16LE(0), 9);
  assert.equal(socket.sent.at(-1), '{"end":true}');
});

test("silence after a drained buffer does not finance a later burst", () => {
  const { FakeSocket, created } = fakeSockets();
  let now = 0;
  /** @type {Array<{ fn: () => void, ms: number }>} */
  const timers = [];
  const play = startPlay({
    baseUrl: "http://robot.local",
    token: null,
    WebSocketImpl: FakeSocket,
    now: () => now,
    schedule(fn, ms) {
      const timer = { fn, ms };
      timers.push(timer);
      return timer;
    },
    clearSchedule(timer) {
      const index = timers.indexOf(/** @type {{ fn: () => void, ms: number }} */ (timer));
      if (index >= 0) timers.splice(index, 1);
    },
  });
  const socket = created[0];
  assert.ok(socket);
  socket.readyState = FakeSocket.OPEN;

  play.write(new Int16Array(PLAY_AHEAD_SAMPLES));
  const first = socket.sent.filter((frame) => Buffer.isBuffer(frame));
  assert.equal(first.length, PLAY_AHEAD_SAMPLES / PLAY_FRAME_SAMPLES);

  now = 900;
  play.write(new Int16Array(PLAY_FRAME_SAMPLES * 9));
  const bins = socket.sent.filter((frame) => Buffer.isBuffer(frame));
  assert.equal(bins.length, first.length * 2);
  const burstSamples = bins.slice(first.length).reduce((sum, frame) => sum + frame.length / 2, 0);
  assert.equal(burstSamples, PLAY_AHEAD_SAMPLES);
  assert.equal(timers.length, 1);
});

test("play open is logged on handshake and an error keeps its code", async () => {
  const { FakeSocket, created } = fakeSockets();
  /** @type {string[]} */
  const lines = [];
  const play = startPlay({
    baseUrl: "http://robot.local",
    token: "sekret",
    WebSocketImpl: FakeSocket,
    log: (line) => lines.push(line),
  });
  const socket = created[0];
  assert.ok(socket);
  socket.emit("open");
  const fault = new Error("connect ECONNREFUSED 127.0.0.1:81?token=sekret");
  fault.code = "ECONNREFUSED";
  socket.emit("error", fault);
  await play.done;
  assert.equal(lines[0], "play open");
  assert.match(lines[1], /^play error ECONNREFUSED connect ECONNREFUSED 127\.0\.0\.1:81/);
  assert.equal(lines.join("\n").includes("sekret"), false);
});
