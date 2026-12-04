import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runRecord } from "../src/commands/record.js";
import { createSerialLink } from "../src/daemon/link.js";
import { createOutput } from "../src/util/output.js";

test("record rejects two destinations and unknown options", async () => {
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const prev = process.exitCode;
  await runRecord(out, ["take.wav", "-"]);
  assert.equal(process.exitCode, 1);
  assert.match(lines.join("\n"), /one destination/);

  lines.length = 0;
  process.exitCode = 0;
  await runRecord(out, ["-", "--nope"]);
  assert.equal(process.exitCode, 1);
  assert.match(lines.join("\n"), /Unknown argument: --nope/);
  process.exitCode = prev;
});

test("record --transport - serial rejects the dash transport", async () => {
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const prev = process.exitCode;
  let followed = false;
  await runRecord(out, ["--transport", "-", "serial"], {
    follow: async () => {
      followed = true;
      return "stop";
    },
  });
  assert.equal(followed, false);
  assert.equal(process.exitCode, 1);
  assert.match(lines.join("\n"), /invalid --transport - \(use http or serial\)/);

  lines.length = 0;
  process.exitCode = 0;
  /** @type {string | undefined} */
  let dest;
  /** @type {string | null | undefined} */
  let port;
  await runRecord(out, ["--port", "-", "take.wav", "--transport", "serial", "--once"], {
    createSink: (path) => {
      dest = path;
      return {
        bytes: 0,
        chunk() {},
        down() {},
        finish() {},
      };
    },
    follow: async (opts) => {
      port = opts.port;
      return "stop";
    },
  });
  assert.equal(dest, "take.wav");
  assert.equal(port, "-");
  assert.equal(process.exitCode ?? 0, 0);
  process.exitCode = prev;
});

test("record - writes raw pcm on serial and reaches http sockets", async () => {
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const frame = Buffer.alloc(4);
  frame.writeUInt16LE(0, 0);
  frame.writeInt16LE(25, 2);
  /** @type {Buffer[]} */
  const chunks = [];
  const original = process.stdout.write;
  process.stdout.write = (chunk, encoding, cb) => {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
    return original.call(process.stdout, chunk, encoding, cb);
  };
  try {
    await runRecord(out, ["-", "--transport", "serial", "--once"], {
      follow: async (opts) => {
        if (opts.channel === "serial.audio") opts.onLine(frame.toString("base64"));
        if (opts.channel === "serial.events") {
          opts.onLine('{"v":1,"type":"mic.down"}');
          opts.onLine('{"v":1,"type":"mic.up"}');
        }
        return "stop";
      },
    });
    assert.equal(process.exitCode ?? 0, 0);
    const sample = Buffer.from([25, 0]);
    assert.equal(chunks.some((chunk) => chunk.equals(sample)), true);

    chunks.length = 0;
    lines.length = 0;
    /** @type {{ handlers: Record<string, (data?: unknown) => void> }[]} */
    const sockets = [];
    await runRecord(out, ["--transport", "http", "-", "--url", "http://robot.local", "--once"], {
      connectTimeoutMs: 5000,
      loadWebSocket: async () => ({
        default: class FakeSocket {
          constructor() {
            this.handlers = {};
            sockets.push(this);
            if (sockets.length !== 2) return;
            queueMicrotask(() => {
              sockets[0].handlers.open?.();
              sockets[1].handlers.open?.();
              sockets[0].handlers.message?.(frame);
              sockets[1].handlers.message?.(Buffer.from('{"v":1,"type":"mic.down"}'));
              sockets[1].handlers.message?.(Buffer.from('{"v":1,"type":"mic.up"}'));
            });
          }
          /**
           * @param {string} event
           * @param {(data?: unknown) => void} fn
           */
          on(event, fn) {
            this.handlers[event] = fn;
          }
          close() {}
          terminate() {}
        },
      }),
    });
    assert.equal(sockets.length, 2);
    assert.equal(process.exitCode ?? 0, 0);
    assert.doesNotMatch(lines.join("\n"), /Unknown argument/);
    assert.equal(chunks.some((chunk) => chunk.equals(sample)), true);
  } finally {
    process.stdout.write = original;
    process.exitCode = prev;
  }
});

test("record without a path exits and opens no link", async () => {
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const prev = process.exitCode;
  await runRecord(out, []);
  assert.equal(process.exitCode, 1);
  assert.match(lines.join("\n"), /destination/);
  process.exitCode = prev;
});

test("record rejects an https robot URL", async () => {
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const prev = process.exitCode;
  const prevUrl = process.env.TINY_ENGINEER_URL;
  process.env.TINY_ENGINEER_URL = "https://robot.example";
  try {
    await runRecord(out, ["take.wav", "--transport", "http"]);
    assert.equal(process.exitCode, 1);
    assert.match(lines.join("\n"), /https:|no TLS/i);
    assert.equal(existsSync("take.wav"), false);
  } finally {
    process.exitCode = prev;
    if (prevUrl === undefined) delete process.env.TINY_ENGINEER_URL;
    else process.env.TINY_ENGINEER_URL = prevUrl;
  }
});

test("serial.audio is base64 and serial.events stays text", async () => {
  /** @type {(frame: Buffer) => void} */
  let onMic = () => {};
  /** @type {(payload: Buffer) => void} */
  let onEvent = () => {};
  const link = createSerialLink({
    connect: async () => ({
      port: "/dev/fake",
      client: {
        request: async () => ({ ok: true }),
        play: async () => ({ ok: true }),
        setEventHandler(fn) { onEvent = fn; },
        setLogHandler() {},
        setMicHandler(fn) { onMic = fn; },
        setCloseHandler() {},
        close: async () => {},
      },
    }),
  });
  /** @type {string[]} */
  const audio = [];
  /** @type {string[]} */
  const events = [];
  link.subscribe("serial.audio", (line) => audio.push(line));
  link.subscribe("serial.events", (line) => events.push(line));
  await link.ensure(null);
  const frame = Buffer.from([0x01, 0x00, 0x02, 0x00]);
  onMic(frame);
  onEvent(Buffer.from('{"v":1,"type":"mic.down"}'));
  assert.equal(audio[0], frame.toString("base64"));
  assert.equal(events[0], '{"v":1,"type":"mic.down"}');
  assert.equal(JSON.parse(events[0]).type, "mic.down");
  await link.close();
});

test("serial record writes a wav from daemon channel payloads", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-record-"));
  const dest = join(dir, "take.wav");
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const frame = Buffer.alloc(4);
  frame.writeUInt16LE(0, 0);
  frame.writeInt16LE(25, 2);
  let openedTty = false;
  try {
    await runRecord(out, ["--transport", "serial", dest, "--once"], {
      follow: async (opts) => {
        if (opts.channel === "serial.audio") opts.onLine(frame.toString("base64"));
        if (opts.channel === "serial.events") {
          opts.onLine('{"v":1,"type":"mic.down"}');
          opts.onLine('{"v":1,"type":"mic.up"}');
        }
        return "stop";
      },
    });
    assert.equal(openedTty, false);
    assert.equal(process.exitCode ?? 0, 0);
    assert.match(lines.join("\n"), /record serial/);
    const wav = readFileSync(dest);
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readInt16LE(44), 25);
  } finally {
    process.exitCode = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("serial record patches the wav when one follow rejects", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-record-"));
  const dest = join(dir, "take.wav");
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const frame = Buffer.alloc(4);
  frame.writeUInt16LE(0, 0);
  frame.writeInt16LE(25, 2);
  try {
    await runRecord(out, ["--transport", "serial", dest], {
      follow: async (opts) => {
        if (opts.channel === "serial.audio") {
          opts.onLine(frame.toString("base64"));
          await new Promise((resolve) => {
            opts.signal?.addEventListener("abort", () => resolve("stop"));
          });
          return "stop";
        }
        throw new Error("daemon connection lost");
      },
    });
    assert.equal(process.exitCode, 1);
    assert.match(lines.join("\n"), /daemon connection lost/);
    const wav = readFileSync(dest);
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(40), 2);
    assert.equal(wav.readInt16LE(44), 25);
  } finally {
    process.exitCode = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record does not open sockets when SIGINT arrives during the ws import", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-record-"));
  const dest = join(dir, "take.wav");
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  let opened = 0;
  try {
    await runRecord(out, ["--transport", "http", dest, "--url", "http://robot.local"], {
      loadWebSocket: async () => {
        process.emit("SIGINT");
        return {
          default: class FakeSocket {
            constructor() {
              opened += 1;
            }
            on() {}
            close() {}
          },
        };
      },
    });
    assert.equal(opened, 0);
    assert.equal(process.exitCode, 0);
    assert.equal(existsSync(dest), false);
  } finally {
    process.exitCode = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record gives up when the robot never accepts the sockets", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-record-"));
  const dest = join(dir, "take.wav");
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  /** @type {{ terminated: boolean }[]} */
  const sockets = [];
  try {
    await runRecord(out, ["--transport", "http", dest, "--url", "http://robot.local", "--once"], {
      connectTimeoutMs: 30,
      loadWebSocket: async () => ({
        default: class FakeSocket {
          constructor() {
            this.terminated = false;
            sockets.push(this);
          }
          on() {}
          close() {}
          terminate() {
            this.terminated = true;
          }
        },
      }),
    });
    assert.equal(process.exitCode, 1);
    assert.equal(sockets.length, 2);
    assert.equal(sockets.every((sock) => sock.terminated), true);
    assert.match(lines.join("\n"), /timed out waiting for the robot/);
    assert.equal(existsSync(dest), false);
  } finally {
    process.exitCode = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SIGINT while the sockets are still connecting terminates them", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-record-"));
  const dest = join(dir, "take.wav");
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  /** @type {{ terminated: boolean }[]} */
  const sockets = [];
  try {
    await runRecord(out, ["--transport", "http", dest, "--url", "http://robot.local", "--once"], {
      connectTimeoutMs: 5000,
      loadWebSocket: async () => ({
        default: class FakeSocket {
          constructor() {
            this.terminated = false;
            sockets.push(this);
            if (sockets.length === 2) process.emit("SIGINT");
          }
          on() {}
          close() {}
          terminate() {
            this.terminated = true;
          }
        },
      }),
    });
    assert.equal(process.exitCode, 0);
    assert.equal(sockets.length, 2);
    assert.equal(sockets.every((sock) => sock.terminated), true);
  } finally {
    process.exitCode = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed audio write finalizes the partial take and still closes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "te-record-"));
  const dest = join(dir, "take.wav");
  const prev = process.exitCode;
  const lines = [];
  const out = createOutput({
    log: (m) => lines.push(String(m)),
    error: (m) => lines.push(String(m)),
  });
  const frame = Buffer.alloc(4);
  frame.writeUInt16LE(0, 0);
  frame.writeInt16LE(1, 2);
  /**
   * @param {{ finishThrows?: boolean }} [options]
   */
  function fakeSink(options = {}) {
    let chunks = 0;
    return {
      chunks: () => chunks,
      finishes: 0,
      bytes: 2,
      down() {},
      chunk() {
        chunks += 1;
        if (chunks === 2) throw new Error("disk full");
      },
      finish() {
        this.finishes += 1;
        if (options.finishThrows) throw new Error("header failed");
      },
    };
  }
  /**
   * @param {AbortSignal | undefined} signal
   */
  function waitAbort(signal) {
    if (signal?.aborted) return Promise.resolve("stop");
    return new Promise((resolve) => {
      signal?.addEventListener("abort", () => resolve("stop"), { once: true });
    });
  }
  try {
    const sink = fakeSink();
    /** @type {AbortSignal | undefined} */
    let signal;
    await runRecord(out, ["--transport", "serial", dest], {
      createSink: () => sink,
      follow: async (opts) => {
        signal = opts.signal;
        if (opts.channel === "serial.audio") {
          opts.onLine(frame.toString("base64"));
          frame.writeUInt16LE(1, 0);
          opts.onLine(frame.toString("base64"));
        }
        return waitAbort(opts.signal);
      },
    });
    assert.equal(sink.chunks(), 2);
    assert.equal(sink.finishes, 1);
    assert.equal(signal?.aborted, true);
    assert.equal(process.exitCode, 1);
    assert.match(lines.join("\n"), /disk full/);

    lines.length = 0;
    const serialFail = fakeSink({ finishThrows: true });
    /** @type {AbortSignal | undefined} */
    let serialSignal;
    await runRecord(out, ["--transport", "serial", dest], {
      createSink: () => serialFail,
      follow: async (opts) => {
        serialSignal = opts.signal;
        if (opts.channel === "serial.audio") {
          opts.onLine(frame.toString("base64"));
          frame.writeUInt16LE(2, 0);
          opts.onLine(frame.toString("base64"));
        }
        return waitAbort(opts.signal);
      },
    });
    assert.equal(serialFail.finishes, 1);
    assert.equal(serialSignal?.aborted, true);
    assert.equal(process.exitCode, 1);
    assert.match(lines.join("\n"), /header failed/);

    lines.length = 0;
    const failing = fakeSink({ finishThrows: true });
    /** @type {{ terminated: boolean }[]} */
    const sockets = [];
    await runRecord(out, ["--transport", "http", dest, "--url", "http://robot.local"], {
      createSink: () => failing,
      connectTimeoutMs: 5000,
      loadWebSocket: async () => ({
        default: class FakeSocket {
          constructor() {
            this.handlers = {};
            this.terminated = false;
            sockets.push(this);
            if (sockets.length !== 2) return;
            queueMicrotask(() => {
              sockets[0].handlers.message?.(Buffer.from(frame));
              frame.writeUInt16LE(2, 0);
              sockets[0].handlers.message?.(Buffer.from(frame));
            });
          }
          /**
           * @param {string} event
           * @param {(data?: unknown) => void} fn
           */
          on(event, fn) {
            this.handlers[event] = fn;
          }
          close() {}
          terminate() {
            this.terminated = true;
          }
        },
      }),
    });
    assert.equal(failing.chunks(), 2);
    assert.equal(failing.finishes, 1);
    assert.equal(sockets.length, 2);
    assert.equal(sockets.every((sock) => sock.terminated), true);
    assert.equal(process.exitCode, 1);
    assert.match(lines.join("\n"), /disk full/);
    assert.match(lines.join("\n"), /header failed/);
  } finally {
    process.exitCode = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});
