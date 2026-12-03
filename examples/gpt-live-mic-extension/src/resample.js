function clamp16(value) {
  if (value > 32767) return 32767;
  if (value < -32768) return -32768;
  return value;
}

/**
 * Linear resampler. Output count follows floor(inputCount * toRate / fromRate)
 * in integer arithmetic, and the fractional phase carries across process() calls.
 * @param {number} fromRate
 * @param {number} toRate
 */
export function createResampler(fromRate, toRate) {
  /** @type {number[]} */
  let pending = [];
  let received = 0;
  let emitted = 0;

  return {
    /**
     * @param {ArrayLike<number>} samples
     * @returns {Int16Array}
     */
    process(samples) {
      for (let i = 0; i < samples.length; i++) pending.push(samples[i]);
      received += samples.length;
      const target = Number((BigInt(received) * BigInt(toRate)) / BigInt(fromRate));
      /** @type {number[]} */
      const out = [];
      while (emitted < target) {
        const num = BigInt(emitted) * BigInt(fromRate);
        const den = BigInt(toRate);
        const index = Number(num / den);
        const rem = Number(num % den);
        const local = index - (received - pending.length);
        if (local < 0 || local >= pending.length) break;
        const frac = rem / toRate;
        let value;
        if (rem === 0) {
          value = pending[local];
        } else if (local + 1 < pending.length) {
          value = pending[local] * (1 - frac) + pending[local + 1] * frac;
        } else if (index + 1 === received) {
          value = pending[local];
        } else {
          break;
        }
        out.push(clamp16(Math.round(value)));
        emitted += 1;
      }
      const nextIndex = Number((BigInt(emitted) * BigInt(fromRate)) / BigInt(toRate));
      const drop = nextIndex - (received - pending.length);
      if (drop > 0) pending = pending.slice(drop);
      return Int16Array.from(out);
    },
  };
}

export function createUpsampler() {
  return createResampler(22050, 24000);
}

export function createDownsampler() {
  return createResampler(24000, 22050);
}
