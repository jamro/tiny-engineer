import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runRecord } from "../src/commands/record.js";
import { createSerialLink } from "../src/daemon/link.js";
import { createOutput } from "../src/util/output.js";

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
