#!/usr/bin/env node
/**
 * Writes a WebP at most 960 px wide next to each card JPEG.
 * Wider sources are scaled down. Narrower ones keep their pixels.
 * Does not modify the JPEG. Uses cwebp (sips on this Mac cannot write WebP).
 *
 * Usage: node scripts/web/make-card-images.js
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CARD_MAX, cardWebpRel } from "./card-image.js";
import { imageSize } from "./check-gallery.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const web = path.join(root, "web");
const QUALITY = "82";

const CUSTOMISE = [
  "media/customise/magnetic-hats.jpg",
  "media/customise/eyes.jpg",
  "media/customise/lcd-cabinet.jpg",
  "media/customise/microphone.jpg",
  "media/customise/bell-button.jpg",
  "media/customise/halloween.jpg",
  "media/customise/screen_print.jpg",
  "media/customise/custom-emblems.jpg",
];

function fail(message) {
  console.error(`card-images: ${message}`);
  process.exit(1);
}

const CWEBP_CANDIDATES = [
  "/opt/homebrew/bin/cwebp",
  "/usr/local/bin/cwebp",
  "/usr/bin/cwebp",
];

function cwebpBin() {
  return CWEBP_CANDIDATES.find((bin) => fs.existsSync(bin)) || "";
}

function cwebp(args) {
  const bin = cwebpBin();
  if (!bin) fail("cwebp is required");
  const result = spawnSync(bin, args, { encoding: "utf8" });
  if (result.error) fail(result.error.message);
  if (result.status !== 0) fail((result.stderr || result.stdout || "cwebp failed").trim());
}

function sourcesIn(dir) {
  return fs
    .readdirSync(path.join(web, dir))
    .filter((name) => /\.jpe?g$/i.test(name) && !name.endsWith("-960.webp"))
    .sort()
    .map((name) => `${dir}/${name}`);
}

function writeCard(rel) {
  const abs = path.join(web, rel);
  const size = imageSize(fs.readFileSync(abs));
  if (!size) fail(`could not read image size (${rel})`);
  const outRel = cardWebpRel(rel);
  const outAbs = path.join(web, outRel);
  const args = ["-q", QUALITY, "-quiet"];
  if (size.width > CARD_MAX) args.push("-resize", String(CARD_MAX), "0");
  args.push(abs, "-o", outAbs);
  cwebp(args);
  const written = imageSize(fs.readFileSync(outAbs));
  if (!written || written.width < 1 || written.height < 1 || written.width > CARD_MAX) {
    fail(`${outRel} is ${written ? `${written.width}x${written.height}` : "unreadable"}`);
  }
  console.log(`card ${outRel} ${written.width} ${written.height}`);
}

function main() {
  const sources = [
    ...sourcesIn("media/gallery-thumbs"),
    ...sourcesIn("media/community"),
    ...CUSTOMISE,
  ];
  for (const rel of sources) writeCard(rel);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
