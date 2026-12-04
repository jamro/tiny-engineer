export const MIC_CHUNK_SAMPLES = 441;

/**
 * @param {Buffer | Uint8Array} buffer
 * @returns {{ sequence: number, samples: Int16Array }}
 */
export function parseMicFrame(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 2 || (buf.length - 2) % 2 !== 0) {
    throw new Error("bad mic frame");
  }
  const sequence = buf.readUInt16LE(0);
  const samples = new Int16Array((buf.length - 2) / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(2 + i * 2);
  return { sequence, samples };
}

export function createHoldAssembler() {
  /** @type {number | null} */
  let previous = null;
  return {
    reset() {
      previous = null;
    },
    /**
     * @param {{ sequence: number, samples: Int16Array }} frame
     * @returns {{ newHold: boolean, samples: Int16Array }}
     */
    push(frame) {
      const { sequence, samples } = frame;
      if (previous === null || sequence <= previous) {
        previous = sequence;
        return { newHold: true, samples };
      }
      const missing = sequence - previous - 1;
      previous = sequence;
      if (missing === 0) return { newHold: false, samples };
      const out = new Int16Array(missing * MIC_CHUNK_SAMPLES + samples.length);
      out.set(samples, missing * MIC_CHUNK_SAMPLES);
      return { newHold: false, samples: out };
    },
  };
}
