import assert from "node:assert/strict";
import test from "node:test";

import { createResampler } from "../src/resample.js";

test("147 samples at 22050 Hz become 160 at 24000 Hz", () => {
  const up = createResampler(22050, 24000);
  const out = up.process(new Int16Array(147).fill(1000));
  assert.equal(out.length, 160);
  assert.ok(out.every((sample) => sample === 1000));
});

test("160 samples at 24000 Hz become 147 at 22050 Hz", () => {
  const down = createResampler(24000, 22050);
  const out = down.process(new Int16Array(160).fill(-2000));
  assert.equal(out.length, 147);
  assert.ok(out.every((sample) => sample === -2000));
});

test("phase carries across calls", () => {
  const whole = createResampler(22050, 24000).process(new Int16Array(147).fill(5));
  const split = createResampler(22050, 24000);
  const first = split.process(new Int16Array(100).fill(5));
  const second = split.process(new Int16Array(47).fill(5));
  assert.equal(first.length + second.length, whole.length);
  assert.equal(first.length + second.length, 160);
});
