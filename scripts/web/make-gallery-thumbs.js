#!/usr/bin/env node
/**
 * Writes a 5:4 JPEG thumb for a gallery original.
 * Reads web/media/gallery/<file>. Writes web/media/gallery-thumbs/<stem>.jpg.
 * Center crop, capped at 1200×960, never enlarged. Does not modify the original.
 * macOS only (sips). From the repo root:
 *   node scripts/web/make-gallery-thumbs.js web/media/gallery/<file> [...]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { imageSize } from "./check-gallery.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const galleryDir = path.join(root, "web/media/gallery");
const thumbDir = path.join(root, "web/media/gallery-thumbs");
const MAX_W = 1200;
const MAX_H = 960;
const JPEG_QUALITY = "92";

export function thumbGeometry(srcW, srcH) {
  const wider = srcW * 4 > srcH * 5;
  let cropW = wider ? Math.round((srcH * 5) / 4) : srcW;
  let cropH = wider ? srcH : Math.round((srcW * 4) / 5);
  if (cropW > srcW) cropW = srcW;
  if (cropH > srcH) cropH = srcH;
  if (cropW < 1 || cropH < 1) return null;
  if (cropW <= MAX_W && cropH <= MAX_H) return { cropW, cropH, outW: cropW, outH: cropH };
  const scale = Math.min(MAX_W / cropW, MAX_H / cropH);
  return {
    cropW,
    cropH,
    outW: Math.max(1, Math.round(cropW * scale)),
    outH: Math.max(1, Math.round(cropH * scale)),
  };
}

function fail(message) {
  console.error(`gallery-thumbs: ${message}`);
  process.exit(1);
}

function sips(args) {
  const result = spawnSync("sips", args, { encoding: "utf8" });
  if (result.error) fail(result.error.code === "ENOENT" ? "sips is required (macOS)" : result.error.message);
  if (result.status !== 0) fail((result.stderr || result.stdout || "sips failed").trim());
}

function originalPath(arg) {
  const abs = path.resolve(root, arg);
  const rel = path.relative(galleryDir, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel) || rel.includes(path.sep)) {
    fail(`${arg} must be a file in web/media/gallery/`);
  }
  if (!fs.existsSync(abs) || !fs.readdirSync(galleryDir).includes(path.basename(abs))) {
    fail(`missing ${arg}`);
  }
  return abs;
}

function writeThumb(abs) {
  const buf = fs.readFileSync(abs);
  const size = imageSize(buf);
  if (!size) fail(`could not read image size (${path.basename(abs)})`);
  const geo = thumbGeometry(size.width, size.height);
  if (!geo) fail(`image is empty (${path.basename(abs)})`);

  const stem = path.basename(abs, path.extname(abs));
  const outName = `${stem}.jpg`;
  const outAbs = path.join(thumbDir, outName);
  fs.mkdirSync(thumbDir, { recursive: true });

  const tmp = path.join(os.tmpdir(), `gallery-thumb-${process.pid}-${stem}.jpg`);
  sips([
    "-s",
    "format",
    "jpeg",
    "-s",
    "formatOptions",
    JPEG_QUALITY,
    "--cropToHeightWidth",
    String(geo.cropH),
    String(geo.cropW),
    abs,
    "--out",
    tmp,
  ]);
  if (geo.outW !== geo.cropW || geo.outH !== geo.cropH) {
    sips(["-s", "format", "jpeg", "-s", "formatOptions", JPEG_QUALITY, "-z", String(geo.outH), String(geo.outW), tmp, "--out", tmp]);
  }
  fs.copyFileSync(tmp, outAbs);
  fs.unlinkSync(tmp);

  const written = imageSize(fs.readFileSync(outAbs));
  if (!written) fail(`could not read thumb (${outName})`);
  const rel = `media/gallery-thumbs/${outName}`;
  console.log(`thumb ${rel} ${written.width} ${written.height}`);
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length) fail("pass one or more files under web/media/gallery/");
  for (const arg of args) writeThumb(originalPath(arg));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
