import assert from "node:assert/strict";
import test from "node:test";

import { MIC_CHUNK_SAMPLES, createHoldAssembler, parseMicFrame } from "../src/mic.js";

/** @param {number} sequence @param {number[]} samples */
function frame(sequence, samples) {
  const buf = Buffer.alloc(2 + samples.length * 2);
  buf.writeUInt16LE(sequence, 0);
  samples.forEach((sample, index) => buf.writeInt16LE(sample, 2 + index * 2));
  return buf;
}

test("a missing sequence inserts 441 silent samples and stays one hold", () => {
  const assembler = createHoldAssembler();
  const first = assembler.push(parseMicFrame(frame(0, [7])));
  const second = assembler.push(parseMicFrame(frame(2, [8])));
  assert.equal(first.newHold, true);
  assert.equal(second.newHold, false);
  assert.equal(second.samples.length, MIC_CHUNK_SAMPLES + 1);
  assert.equal(second.samples[0], 0);
  assert.equal(second.samples[MIC_CHUNK_SAMPLES - 1], 0);
  assert.equal(second.samples[MIC_CHUNK_SAMPLES], 8);
});

test("a sequence restart is a new hold with no gap fill", () => {
  const assembler = createHoldAssembler();
  assembler.push(parseMicFrame(frame(3, [1])));
  const restarted = assembler.push(parseMicFrame(frame(0, [4])));
  assert.equal(restarted.newHold, true);
  assert.equal(restarted.samples.length, 1);
  assert.equal(restarted.samples[0], 4);
});
