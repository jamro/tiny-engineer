import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createPcmSink, MIC_CHUNK_SAMPLES } from "../src/audio/wav-sink.js";

/**
 * @param {number} seq
 * @param {number} sample
 * @param {number} [count]
 */
function frame(seq, sample, count = MIC_CHUNK_SAMPLES) {
  const pcm = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i++) pcm.writeInt16LE(sample, i * 2);
  const out = Buffer.alloc(2 + pcm.length);
  out.writeUInt16LE(seq, 0);
  pcm.copy(out, 2);
  return out;
}

test("wav sink inserts 441-sample silence for a gap and keeps a short tail", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-wav-"));
  const path = join(dir, "take.wav");
  const sink = createPcmSink(path);
  sink.chunk(frame(0, 1));
  sink.chunk(frame(2, 2));
  sink.chunk(frame(3, 3, 10));
  sink.finish();

  const wav = readFileSync(path);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 22050);
  assert.equal(wav.readUInt16LE(34), 16);
  const data = wav.subarray(44);
  const samples = data.length / 2;
  assert.equal(samples, MIC_CHUNK_SAMPLES * 3 + 10);
  assert.equal(data.readInt16LE(0), 1);
  assert.equal(data.readInt16LE(MIC_CHUNK_SAMPLES * 2), 0);
  assert.equal(data.readInt16LE((MIC_CHUNK_SAMPLES * 2) * 2), 2);
  assert.equal(data.readInt16LE((MIC_CHUNK_SAMPLES * 3) * 2), 3);
  assert.equal(data.readInt16LE((MIC_CHUNK_SAMPLES * 3 + 9) * 2), 3);
  rmSync(dir, { recursive: true, force: true });
});

test("a new hold is not a gap and an empty finish leaves no file", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-wav-"));
  const path = join(dir, "take.wav");
  const sink = createPcmSink(path);
  sink.chunk(frame(0, 4));
  sink.down();
  sink.chunk(frame(0, 5));
  sink.finish();
  const wav = readFileSync(path);
  const data = wav.subarray(44);
  assert.equal(data.length, MIC_CHUNK_SAMPLES * 2 * 2);
  assert.equal(data.readInt16LE(0), 4);
  assert.equal(data.readInt16LE(MIC_CHUNK_SAMPLES * 2), 5);

  const empty = join(dir, "empty.wav");
  const none = createPcmSink(empty);
  none.finish();
  assert.equal(readFileSync.length > 0, true);
  assert.throws(() => readFileSync(empty));
  rmSync(dir, { recursive: true, force: true });
});

test("a late mic.down does not insert silence into the current hold", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-wav-"));
  const path = join(dir, "take.wav");
  const sink = createPcmSink(path);
  sink.chunk(frame(0, 4));
  sink.down();
  sink.chunk(frame(1, 5));
  sink.finish();
  const data = readFileSync(path).subarray(44);
  assert.equal(data.length, MIC_CHUNK_SAMPLES * 2 * 2);
  assert.equal(data.readInt16LE(0), 4);
  assert.equal(data.readInt16LE(MIC_CHUNK_SAMPLES * 2), 5);
  rmSync(dir, { recursive: true, force: true });
});

test("mic.down before a new hold still pads a dropped first chunk", () => {
  const dir = mkdtempSync(join(tmpdir(), "te-wav-"));
  const path = join(dir, "take.wav");
  const sink = createPcmSink(path);
  sink.chunk(frame(0, 4));
  sink.chunk(frame(1, 4));
  sink.down();
  sink.chunk(frame(1, 5));
  sink.finish();
  const data = readFileSync(path).subarray(44);
  assert.equal(data.length, MIC_CHUNK_SAMPLES * 4 * 2);
  assert.equal(data.readInt16LE(0), 4);
  assert.equal(data.readInt16LE(MIC_CHUNK_SAMPLES * 2), 4);
  assert.equal(data.readInt16LE(MIC_CHUNK_SAMPLES * 2 * 2), 0);
  assert.equal(data.readInt16LE(MIC_CHUNK_SAMPLES * 3 * 2), 5);
  rmSync(dir, { recursive: true, force: true });
});

test("stdout sink is raw pcm without a riff header", () => {
  const chunks = [];
  const original = process.stdout.write;
  process.stdout.write = (chunk) => {
    chunks.push(Buffer.from(chunk));
    return true;
  };
  try {
    const sink = createPcmSink("-");
    sink.chunk(frame(0, 7, 4));
    sink.finish();
  } finally {
    process.stdout.write = original;
  }
  const raw = Buffer.concat(chunks);
  assert.equal(raw.length, 8);
  assert.equal(raw.toString("ascii", 0, 4) === "RIFF", false);
  assert.equal(raw.readInt16LE(0), 7);
});
