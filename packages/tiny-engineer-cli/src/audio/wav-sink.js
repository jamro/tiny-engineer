import { closeSync, existsSync, openSync, unlinkSync, writeSync } from "node:fs";

export const MIC_SAMPLE_RATE = 22050;
export const MIC_CHUNK_SAMPLES = 441;

/**
 * @param {number} dataBytes
 * @returns {Buffer}
 */
function wavHeader(dataBytes) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(MIC_SAMPLE_RATE, 24);
  header.writeUInt32LE(MIC_SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

/**
 * WAV file (22050 Hz mono s16le) or raw stdout (`-`).
 * The file is created on the first sample. `finish` patches RIFF sizes.
 * @param {string} dest
 */
export function createPcmSink(dest) {
  const raw = dest === "-";
  /** @type {number | null} */
  let fd = null;
  let bytes = 0;
  /** @type {number | null} */
  let lastSeq = null;
  let pendingDown = false;
  let finished = false;

  function ensure() {
    if (raw || fd !== null) return;
    fd = openSync(dest, "w");
    writeSync(fd, wavHeader(0));
  }

  /**
   * @param {Buffer} pcm
   */
  function writeSamples(pcm) {
    if (pcm.length === 0 || finished) return;
    ensure();
    if (raw) {
      process.stdout.write(pcm);
    } else if (fd !== null) {
      writeSync(fd, pcm);
    }
    bytes += pcm.length;
  }

  /**
   * @param {number} chunks
   */
  function silence(chunks) {
    if (chunks <= 0) return;
    writeSamples(Buffer.alloc(chunks * MIC_CHUNK_SAMPLES * 2));
  }

  return {
    get bytes() {
      return bytes;
    },
    down() {
      pendingDown = true;
    },
    /**
     * @param {Buffer} frame sequence uint16 LE, then s16le samples
     */
    chunk(frame) {
      if (finished || frame.length < 2) return;
      const seq = frame.readUInt16LE(0);
      const pcm = frame.subarray(2);
      if (pendingDown) {
        pendingDown = false;
        const contiguous = lastSeq !== null && seq === ((lastSeq + 1) & 0xffff);
        if (!contiguous) lastSeq = null;
      }
      if (lastSeq === null) {
        silence(seq);
      } else if (seq > lastSeq) {
        silence(seq - lastSeq - 1);
      }
      lastSeq = seq;
      writeSamples(pcm);
    },
    finish() {
      if (finished) return;
      finished = true;
      if (raw || fd === null) return;
      if (bytes === 0) {
        closeSync(fd);
        fd = null;
        if (existsSync(dest)) unlinkSync(dest);
        return;
      }
      const header = wavHeader(bytes);
      writeSync(fd, header, 0, header.length, 0);
      closeSync(fd);
      fd = null;
    },
  };
}
