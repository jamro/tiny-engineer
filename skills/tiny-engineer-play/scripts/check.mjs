// Checks a Tiny Engineer voice cue file with the same parser as the CLI and
// the firmware, warns about timing problems, and can write a WAV with the
// cues inside (a `tecu` chunk before `data`).
//
// Usage (through the `check` wrapper next to this file):
//   check <clip.cues>                          rules only
//   check <clip.cues> --wav <clip.wav>         rules + clip format + timing
//   check <clip.cues> --wav <clip.wav> --embed <out.wav>
//
// Exit 0 = valid (warnings may print), 1 = invalid or usage error.

import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

// cues.mjs is a byte-for-byte copy of packages/tiny-engineer-cli/src/robot/cues.js
// (a CLI test fails when they differ), so this skill works without the repo.
import { CUE_JOINTS, CueError, formatCue, parseCues, withCueChunk } from "./cues.mjs";

const { cuesPath, wavPath, embedPath } = parseArgs(process.argv.slice(2));

/**
 * Reads `<clip.cues> [--wav <clip.wav> [--embed <out.wav>]]`, or exits 1 with
 * the usage line: an unknown option, an extra operand, or an option without a
 * value (missing, empty, or another option) must not skip a check.
 * @param {string[]} args
 * @returns {{ cuesPath: string, wavPath: string | undefined, embedPath: string | undefined }}
 */
function parseArgs(args) {
  /** @type {Record<string, string>} */
  const options = {};
  /** @type {string[]} */
  const operands = [];
  let ok = true;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--wav" || arg === "--embed") {
      const value = args[++i];
      if (!value || value.startsWith("-") || arg in options) ok = false;
      else options[arg] = value;
    } else if (arg.startsWith("-") || arg === "") {
      ok = false;
    } else {
      operands.push(arg);
    }
  }
  const embed = options["--embed"];
  // --embed must not overwrite the inputs, also through a link.
  const overwrites = embed !== undefined && [operands[0], options["--wav"]].some((p) => p && sameFile(p, embed));
  if (!ok || operands.length !== 1 || (embed && !options["--wav"]) || overwrites) {
    console.error("usage: check <clip.cues> [--wav <clip.wav> [--embed <out.wav>]]");
    process.exit(1);
  }
  return { cuesPath: operands[0], wavPath: options["--wav"], embedPath: options["--embed"] };
}

const text = readOrExit(cuesPath);
let cues;
try {
  cues = parseCues(text);
} catch (err) {
  if (err instanceof CueError) {
    console.error(`INVALID ${cuesPath}:${err.line}: ${err.reason}`);
    process.exit(1);
  }
  throw err;
}

console.log(`OK ${cuesPath}: ${cues.length} cue${cues.length === 1 ? "" : "s"}, ${text.length} bytes`);
for (const cue of cues) console.log(`  ${formatCue(cue)}`);

/** @type {string[]} */
const warnings = [];

// The clip length in ms; with no WAV every cue counts as started.
let durationMs = Infinity;
if (wavPath) {
  const wav = readOrExit(wavPath);
  const info = wavInfo(wav);
  if (typeof info === "string") {
    console.error(`INVALID ${wavPath}: ${info}`);
    process.exit(1);
  }
  if (!isRobotFormat(info)) {
    console.error(
      `INVALID ${wavPath}: ${info.bits}-bit, ${info.channels} channel(s), ${info.rate} Hz; the robot needs 16-bit mono PCM at 22050 Hz.\n` +
        `  Fix: ffmpeg -y -i ${wavPath} -ac 1 -ar 22050 -c:a pcm_s16le -map_metadata -1 -fflags +bitexact -flags:a +bitexact <out.wav>`,
    );
    process.exit(1);
  }
  // No whole sample: the robot plays nothing and starts no cue.
  if (info.dataBytes < 2) {
    console.error(`INVALID ${wavPath}: no audio data`);
    process.exit(1);
  }
  // Same clock as the firmware: whole samples, ms rounded down.
  durationMs = Math.floor((Math.floor(info.dataBytes / 2) * 1000) / info.rate);
  console.log(`OK ${wavPath}: ${durationMs} ms`);

  if (embedPath) {
    try {
      writeFileSync(embedPath, withCueChunk(wav, text));
    } catch (err) {
      console.error(`INVALID ${embedPath}: cannot write (${/** @type {NodeJS.ErrnoException} */ (err).code ?? err})`);
      process.exit(1);
    }
    console.log(`WROTE ${embedPath} (WAV with the cues inside; play it with POST /play or the tiny-engineer-play skill)`);
  }
}

// The firmware starts a cue on the last batch when cue.ms <= the clip's ms.
for (const cue of cues) {
  if (cue.ms > durationMs) warnings.push(`${cue.ms} ms: after the clip ends (${durationMs} ms); this cue never starts`);
}

// A later move on the same joint replaces the earlier one while it still holds.
// Only cues that start take part: one after the clip end replaces nothing.
/** @type {Record<string, { ms: number, end: number }>} */
const busy = {};
for (const cue of cues) {
  if (cue.kind !== "move" || cue.ms > durationMs) continue;
  for (const joint of Object.keys(cue.joints ?? {})) {
    const prev = busy[joint];
    if (prev && prev.end !== Infinity && cue.ms < prev.end) {
      warnings.push(`${cue.ms} ms: move on ${joint} cuts the move from ${prev.ms} ms short (it still holds until ~${prev.end} ms)`);
    }
    busy[joint] = { ms: cue.ms, end: cue.hold === 0 ? Infinity : cue.ms + (cue.ease ?? 0) + (cue.hold ?? 0) };
  }
}
// The last move on each joint is the only one the clip end can cut.
for (const joint of CUE_JOINTS) {
  const last = busy[joint];
  if (!last) continue;
  if (last.end === Infinity) {
    warnings.push(`${joint} has hold=0 at ${last.ms} ms: it stays there until the clip ends`);
  } else if (last.end > durationMs) {
    warnings.push(`${last.ms} ms: move on ${joint} is cut by the clip end (${durationMs} ms); the joint goes back when the clip ends`);
  }
}

for (const warning of warnings) console.log(`WARN ${warning}`);

/**
 * Reads the chunks like the firmware does: the first unsupported `fmt ` chunk
 * fails, and a later one cannot hide it.
 * @param {Buffer} wav
 * @returns {{ format: number, channels: number, rate: number, bits: number, dataBytes: number } | string}
 *   the format and PCM byte count, or why the file is not a WAV the robot reads
 */
function wavInfo(wav) {
  if (wav.length < 12 || wav.toString("latin1", 0, 4) !== "RIFF" || wav.toString("latin1", 8, 12) !== "WAVE") {
    return "not a WAV file";
  }
  let offset = 12;
  /** @type {{ format: number, channels: number, rate: number, bits: number } | null} */
  let fmt = null;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("latin1", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const body = offset + 8;
    const available = wav.length - body;
    if (id === "fmt ") {
      if (size < 16) return "malformed fmt chunk";
      if (available < 16) return "file ends inside the fmt chunk";
      const extensible = wav.readUInt16LE(body) === 0xfffe && size >= 26;
      if (extensible && available < 26) return "file ends inside the fmt chunk";
      fmt = {
        format: extensible ? wav.readUInt16LE(body + 24) : wav.readUInt16LE(body),
        channels: wav.readUInt16LE(body + 2),
        rate: wav.readUInt32LE(body + 4),
        bits: wav.readUInt16LE(body + 14),
      };
      // An unsupported format fails at once (the caller prints the fix).
      if (!isRobotFormat(fmt)) return { ...fmt, dataBytes: 0 };
    }
    if (id === "data") {
      if (!fmt) return "data chunk before fmt chunk";
      // Streaming encoders write 0 or 0xffffffff when the length is not known.
      if (size === 0 || size === 0xffffffff) return { ...fmt, dataBytes: available };
      if (size > available) return `data chunk says ${size} bytes, the file has ${available}`;
      return { ...fmt, dataBytes: size };
    }
    offset = body + size + (size % 2);
  }
  return fmt ? "no data chunk" : "no fmt chunk";
}

/**
 * @param {{ format: number, channels: number, rate: number, bits: number }} fmt
 * @returns {boolean} true for 16-bit mono PCM at 22050 Hz
 */
function isRobotFormat(fmt) {
  return fmt.format === 1 && fmt.channels === 1 && fmt.bits === 16 && fmt.rate === 22050;
}

/**
 * @param {string} path
 * @returns {Buffer} the file, or exit 1 with a short reason
 */
function readOrExit(path) {
  try {
    return readFileSync(path);
  } catch (err) {
    console.error(`INVALID ${path}: cannot read (${/** @type {NodeJS.ErrnoException} */ (err).code ?? err})`);
    process.exit(1);
  }
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {boolean} true when both paths name one existing file (the same
 *   path, or a symbolic or hard link to it). The file system decides, not the
 *   path text: `link/../x` need not be `x`.
 */
function sameFile(a, b) {
  if (onDisk(a) === onDisk(b)) return true;
  try {
    const sa = statSync(a);
    const sb = statSync(b);
    return sa.dev === sb.dev && sa.ino === sb.ino;
  } catch {
    return false; // one of them does not exist yet
  }
}

/**
 * @param {string} path
 * @returns {string} the path with its folder resolved by the OS (links and
 *   `..` as the file system sees them); the path as written when the folder
 *   does not exist
 */
function onDisk(path) {
  try {
    return resolve(realpathSync.native(dirname(path)), basename(path));
  } catch {
    return resolve(path);
  }
}
