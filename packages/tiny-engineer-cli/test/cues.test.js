import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CueError,
  KAWAII_MOODS,
  formatCue,
  parseCues,
  withCueChunk,
} from "../src/robot/cues.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const fixturePath = join(repoRoot, "test", "fixtures", "stream_cues.txt");
const kawaiiPath = join(repoRoot, "src", "display", "eyes", "styles", "kawaii", "expression.cpp");
const apiDocPath = join(repoRoot, "docs", "api", "rest.md");
const integrationDocPath = join(repoRoot, "docs", "integration.md");
const cueSkillPath = join(repoRoot, "skills", "tiny-engineer-play", "cues.md");
const skillParserPath = join(repoRoot, "skills", "tiny-engineer-play", "scripts", "cues.mjs");
const skillCheckPath = join(repoRoot, "skills", "tiny-engineer-play", "scripts", "check.mjs");
const cliParserPath = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "robot", "cues.js");

/**
 * A text file with LF line ends, also in a checkout that writes CRLF.
 * @param {string} path
 * @returns {string}
 */
function readText(path) {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

/**
 * @returns {{ name: string, text: string, ok: boolean, count: number, expected: string[], error: string }[]}
 */
function loadFixture() {
  const lines = readText(fixturePath).split("\n");
  /** @type {any[]} */
  const cases = [];
  /** @type {any} */
  let current = null;
  let inExpected = false;
  for (const line of lines) {
    if (line.startsWith("@@ case ")) {
      current = { name: line.slice(8), text: "", ok: false, count: 0, expected: [], error: "" };
      cases.push(current);
      inExpected = false;
    } else if (current && line.startsWith("@@ ok ")) {
      current.ok = true;
      current.count = Number(line.slice(6));
      inExpected = true;
    } else if (current && line.startsWith("@@ error ")) {
      current.error = line.slice(9);
      current = null;
      inExpected = false;
    } else if (current && inExpected) {
      if (line !== "") current.expected.push(line);
    } else if (current) {
      current.text += `${line}\n`;
    }
  }
  return cases;
}

test("shared fixture cases match the firmware parser results", { skip: !existsSync(fixturePath) }, () => {
  const cases = loadFixture();
  assert.ok(cases.length > 20);
  for (const c of cases) {
    if (c.ok) {
      const cues = parseCues(c.text);
      assert.equal(cues.length, c.count, c.name);
      assert.deepEqual(cues.map(formatCue), c.expected, c.name);
    } else {
      assert.throws(() => parseCues(c.text), (err) => err instanceof CueError && err.message === c.error, c.name);
    }
  }
});

test("64 cues are accepted, 65 are rejected", () => {
  let text = "";
  for (let i = 0; i < 64; i++) text += `${i * 10}=blink\n`;
  assert.equal(parseCues(text).length, 64);
  assert.throws(() => parseCues(`${text}9999=blink\n`), { message: "bad cue line 0: too many cues" });
});

test("120-byte line is accepted, 121 is too long", () => {
  const line = "100=blink".padEnd(120, " ");
  assert.equal(parseCues(`${line}\n`).length, 1);
  assert.throws(() => parseCues(`${line} \n`), { message: "bad cue line 1: line too long" });
});

test("CRLF line ends and -0 match the firmware", () => {
  assert.deepEqual(parseCues("50=move head=0.1 hold=20\r\n60=blink\r\n").map(formatCue), [
    "50 move head=0.100 ease=300 hold=20",
    "60 blink",
  ]);
  assert.deepEqual(parseCues("0=move head=-0\n").map(formatCue), ["0 move head=0.000 ease=300 hold=500"]);
});

test("chunk over 8192 bytes is rejected", () => {
  assert.equal(parseCues("#\n".repeat(4096)).length, 0);
  assert.throws(() => parseCues(`${"#\n".repeat(4096)}#`), { message: "bad cue line 0: cue chunk too big" });
});

test("mood list matches the firmware kawaii mood names", { skip: !existsSync(kawaiiPath) }, () => {
  const source = readText(kawaiiPath);
  const block = /kMoodNames\[\] = \{([\s\S]*?)\};/.exec(source);
  assert.ok(block);
  const names = [...block[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(KAWAII_MOODS, names);
});

test("example cue file in docs/api/rest.md is valid", { skip: !existsSync(apiDocPath) }, () => {
  const doc = readText(apiDocPath);
  const block = /```text\n(# hello\.cues[\s\S]*?)```/.exec(doc);
  assert.ok(block, "docs/api/rest.md has the hello.cues example");
  assert.equal(parseCues(block[1]).length, 5);
});

test("example cue file in docs/integration.md is valid", { skip: !existsSync(integrationDocPath) }, () => {
  const doc = readText(integrationDocPath);
  const block = /```text\n(# clip\.cues[\s\S]*?)```/.exec(doc);
  assert.ok(block, "docs/integration.md has the clip.cues example");
  assert.equal(parseCues(block[1]).length, 4);
});

test("play skill parser copy is identical to src/robot/cues.js", { skip: !existsSync(skillParserPath) }, () => {
  assert.ok(
    readFileSync(skillParserPath).equals(readFileSync(cliParserPath)),
    "skills/tiny-engineer-play/scripts/cues.mjs differs: copy packages/tiny-engineer-cli/src/robot/cues.js over it",
  );
});

test("example cue file in the play skill cues.md is valid", { skip: !existsSync(cueSkillPath) }, () => {
  const doc = readText(cueSkillPath);
  const block = /```text\n(# morning\.cues[\s\S]*?)```/.exec(doc);
  assert.ok(block, "cues.md has the morning.cues example");
  assert.equal(parseCues(block[1]).length, 9);
});

test("play skill cues.md lists every kawaii mood a cue accepts", { skip: !existsSync(cueSkillPath) }, () => {
  const doc = readText(cueSkillPath);
  for (const mood of KAWAII_MOODS.filter((name) => name !== "asleep")) {
    assert.ok(doc.includes(`\`${mood}\``), `cues.md lists mood ${mood}`);
  }
});

/**
 * @param {{ id: string, body: Buffer, declared?: number }[]} chunks
 */
function riff(chunks) {
  const parts = [Buffer.from("RIFF\0\0\0\0WAVE", "latin1")];
  for (const { id, body, declared } of chunks) {
    const header = Buffer.alloc(8);
    header.write(id, 0, "latin1");
    header.writeUInt32LE(declared ?? body.length, 4);
    parts.push(header, body);
    if (body.length % 2 === 1) parts.push(Buffer.alloc(1));
  }
  const out = Buffer.concat(parts);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

/** @param {Buffer} wav */
function chunkIds(wav) {
  const ids = [];
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("latin1", offset, offset + 4);
    ids.push(id);
    if (id === "data") break;
    const size = wav.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2);
  }
  return ids;
}

const fmt = Buffer.alloc(16, 1);
const pcm = Buffer.from([1, 2, 3, 4, 5, 6]);

test("withCueChunk inserts tecu right before data and fixes the RIFF size", () => {
  const wav = riff([{ id: "fmt ", body: fmt }, { id: "LIST", body: Buffer.from([7, 7, 7]) }, { id: "data", body: pcm }]);
  const out = withCueChunk(wav, "0=blink\n");
  assert.deepEqual(chunkIds(out), ["fmt ", "LIST", "tecu", "data"]);
  assert.equal(out.readUInt32LE(4), out.length - 8);
  const at = out.indexOf("tecu", 12, "latin1");
  assert.equal(out.readUInt32LE(at + 4), 8);
  assert.equal(out.toString("utf8", at + 8, at + 16), "0=blink\n");
  assert.deepEqual(out.subarray(out.length - pcm.length), pcm);
});

test("withCueChunk pads an odd-length cue list", () => {
  const out = withCueChunk(riff([{ id: "fmt ", body: fmt }, { id: "data", body: pcm }]), "0=blink");
  const at = out.indexOf("tecu", 12, "latin1");
  assert.equal(out.readUInt32LE(at + 4), 7);
  assert.equal(out[at + 8 + 7], 0);
  assert.equal(out.toString("latin1", at + 16, at + 20), "data");
});

test("withCueChunk replaces an existing tecu chunk", () => {
  const wav = riff([{ id: "fmt ", body: fmt }, { id: "tecu", body: Buffer.from("0=pose none") }, { id: "data", body: pcm }]);
  const out = withCueChunk(wav, "5=blink\n");
  assert.deepEqual(chunkIds(out), ["fmt ", "tecu", "data"]);
  assert.ok(!out.includes("pose none"));
});

test("withCueChunk drops an old tecu chunk after a finite data chunk", () => {
  const pcm = Buffer.alloc(6, 7);
  const list = Buffer.from("0=pose none");
  const wav = riff([{ id: "fmt ", body: fmt }, { id: "data", body: pcm }, { id: "tecu", body: list }, { id: "LIST", body: Buffer.from("ab") }]);
  const out = withCueChunk(wav, "100=blink");
  assert.equal(out.toString("latin1").split("tecu").length - 1, 1, "one tecu chunk");
  assert.ok(out.includes(Buffer.from("100=blink")));
  assert.ok(!out.includes(list), "old cue list gone");
  assert.ok(out.includes(Buffer.from("LIST")), "other chunks kept");
  assert.equal(out.readUInt32LE(4), out.length - 8);
});

test("withCueChunk keeps a streaming data size and the bytes after data", () => {
  const wav = riff([{ id: "fmt ", body: fmt }, { id: "data", body: pcm, declared: 0 }]);
  const out = withCueChunk(wav, "0=blink\n");
  const at = out.indexOf("data", 12, "latin1");
  assert.equal(out.readUInt32LE(at + 4), 0);
});

test("withCueChunk rejects a body that is not a WAV or has no data", () => {
  assert.throws(() => withCueChunk(Buffer.from("hello world!"), "0=blink"), /not a WAV file/);
  assert.throws(() => withCueChunk(riff([{ id: "fmt ", body: fmt }]), "0=blink"), /no data chunk/);
});

test("play skill check rejects unknown, extra and empty arguments", { skip: !existsSync(skillCheckPath) }, () => {
  const dir = mkdtempSync(join(tmpdir(), "te-check-"));
  try {
    const cues = join(dir, "clip.cues");
    writeFileSync(cues, "0=blink\n");
    const check = (/** @type {string[]} */ ...args) =>
      spawnSync(process.execPath, [skillCheckPath, cues, ...args], { encoding: "utf8" });
    assert.equal(check().status, 0);
    const wav = join(dir, "clip.wav");
    const cuesHardLink = join(dir, "out-hard.wav");
    linkSync(cues, cuesHardLink);
    // Windows without Developer Mode cannot make a symbolic link: skip only that case.
    const cuesLink = join(dir, "out-link.wav");
    let canSymlink = true;
    try {
      symlinkSync(cues, cuesLink);
    } catch {
      canSymlink = false;
    }
    for (const args of [
      ["--wav"],
      ["--wav", "--embed", "out.wav"],
      ["--wav", wav, "--embed"],
      // A typo or an empty value must not skip the WAV check or the output.
      ["--wva", wav],
      ["--wav", ""],
      ["--wav", wav, "--embed", ""],
      ["--wav", wav, "extra.cues"],
      ["--wav", wav, "--wav", wav],
      // --embed must not overwrite the inputs.
      ["--wav", wav, "--embed", cues],
      ["--wav", wav, "--embed", wav],
      ...(canSymlink ? [["--wav", wav, "--embed", cuesLink]] : []),
      ["--wav", wav, "--embed", cuesHardLink],
    ]) {
      const result = check(...args);
      assert.equal(result.status, 1, args.join(" "));
      assert.match(result.stderr, /^usage:/);
    }
    // `dirLink/../clip.cues` is `sub/../clip.cues` on disk, not the input: the
    // file system decides, not the path text.
    if (canSymlink && process.platform !== "win32") {
      mkdirSync(join(dir, "sub", "deep"), { recursive: true });
      symlinkSync(join(dir, "sub", "deep"), join(dir, "dirLink"));
      // Not join(): it would drop `dirLink/..` from the text before the check sees it.
      const other = `${join(dir, "dirLink")}/../clip.cues`;
      const result = check("--wav", wav, "--embed", other);
      assert.doesNotMatch(result.stderr, /^usage:/, "a distinct output path through a link is not an input");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("play skill check reads the WAV like the firmware", { skip: !existsSync(skillCheckPath) }, () => {
  /** @param {number} channels */
  const pcmFmt = (channels) => {
    const body = Buffer.alloc(16);
    body.writeUInt16LE(1, 0);
    body.writeUInt16LE(channels, 2);
    body.writeUInt32LE(22050, 4);
    body.writeUInt32LE(22050 * 2 * channels, 8);
    body.writeUInt16LE(2 * channels, 12);
    body.writeUInt16LE(16, 14);
    return body;
  };
  const pcm = Buffer.alloc(441 * 2);
  const dir = mkdtempSync(join(tmpdir(), "te-check-wav-"));
  try {
    const cues = join(dir, "clip.cues");
    writeFileSync(cues, "0=blink\n");
    /** @param {Buffer} wav */
    const check = (wav) => {
      const wavPath = join(dir, "clip.wav");
      writeFileSync(wavPath, wav);
      return spawnSync(process.execPath, [skillCheckPath, cues, "--wav", wavPath], { encoding: "utf8" });
    };

    const good = check(riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm }]));
    assert.equal(good.status, 0, good.stderr);
    assert.match(good.stdout, /OK .*: 20 ms/);
    // The firmware starts a cue at the clip's last ms; one after it never starts.
    writeFileSync(cues, "20=blink\n21=blink\n");
    const edge = check(riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm }]));
    assert.doesNotMatch(edge.stdout, /WARN 20 ms/);
    assert.match(edge.stdout, /WARN 21 ms: after the clip ends/);
    writeFileSync(cues, "0=blink\n");
    const missing = spawnSync(process.execPath, [skillCheckPath, join(dir, "none.cues")], { encoding: "utf8" });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^INVALID .*none\.cues: cannot read \(ENOENT\)/);
    const streamed = check(riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm, declared: 0xffffffff }]));
    assert.equal(streamed.status, 0, streamed.stderr);

    // A cue after the clip end replaces no hold: the hold=0 at 0 ms still lasts to the end.
    writeFileSync(cues, "0=move head=0.5 hold=0\n30=move head=0\n");
    const late = check(riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm }]));
    assert.match(late.stdout, /WARN 30 ms: after the clip ends/);
    assert.match(late.stdout, /WARN head has hold=0 at 0 ms/);
    // A move replaced by a later one that starts is not cut by the clip end;
    // the joints the later move does not name still are.
    writeFileSync(cues, "0=move head=0.5 neck=0.5 hold=5000\n10=move head=0 ease=0 hold=1\n");
    const replaced = check(riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm }]));
    assert.doesNotMatch(replaced.stdout, /move on head is cut by the clip end/);
    assert.match(replaced.stdout, /WARN 0 ms: move on neck is cut by the clip end/);
    assert.match(replaced.stdout, /WARN 10 ms: move on head cuts the move from 0 ms short/);
    writeFileSync(cues, "0=blink\n");

    // An output that cannot be written: a short reason, no stack trace, no WROTE.
    const goodWav = join(dir, "good.wav");
    writeFileSync(goodWav, riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm }]));
    const noDir = spawnSync(process.execPath, [skillCheckPath, cues, "--wav", goodWav, "--embed", join(dir, "missing", "out.wav")], {
      encoding: "utf8",
    });
    assert.equal(noDir.status, 1);
    assert.match(noDir.stderr, /^INVALID .*out\.wav: cannot write \(ENOENT\)/);
    assert.doesNotMatch(noDir.stderr, /at .*check\.mjs/);
    assert.doesNotMatch(noDir.stdout, /WROTE/);

    const cases = [
      // A later good fmt chunk does not hide a stereo one.
      [riff([{ id: "fmt ", body: pcmFmt(2) }, { id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm }]), /channel/],
      [riff([{ id: "fmt ", body: Buffer.alloc(14) }, { id: "data", body: pcm }]), /malformed fmt chunk/],
      [riff([{ id: "fmt ", body: Buffer.alloc(0), declared: 16 }]), /file ends inside the fmt chunk/],
      [riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: pcm.subarray(0, 2), declared: 44100 }]), /data chunk says 44100 bytes/],
      // No whole sample, with a finite or a streaming size.
      [riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: Buffer.alloc(0) }]), /no audio data/],
      [riff([{ id: "fmt ", body: pcmFmt(1) }, { id: "data", body: Buffer.alloc(0), declared: 0xffffffff }]), /no audio data/],
    ];
    for (const [wav, message] of cases) {
      const result = check(/** @type {Buffer} */ (wav));
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, /** @type {RegExp} */ (message));
      assert.doesNotMatch(result.stderr, /at .*check\.mjs/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
