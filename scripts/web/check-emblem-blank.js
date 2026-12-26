#!/usr/bin/env node
/**
 * Checks that the letterless blank, after the baked PRINT_LAYOUT/AiEmblem
 * transform and wing leveling, sits on Z 0–3 mm with wings along X and the
 * face-up side on +Y. Stock AiEmblem keeps the print-layout bed angle, so XY
 * bounds are compared by wing span rather than axis-aligned extents.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseBinaryStl, meshBounds } from "../../web/js/emblem/stl.js";
import { orientBlankMesh } from "../../web/js/emblem/blank.js";
import { meshXyCenter, rotateMeshZ, wingLevelDegrees } from "../../web/js/emblem/pose.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const blankPath = path.join(root, "3d_models/emblem/EmblemBlank.stl");
const stockPath = path.join(root, "3d_models/parts/sg90/stl/AiEmblem.stl");
const SPAN_TOL = 0.2;
const Z_TOL = 0.05;
const ANGLE_TOL_DEG = 0.5;

function fail(message) {
  console.error(`emblem-blank: ${message}`);
  process.exit(1);
}

function wingHoles(vertProperties) {
  const pts = [];
  const seen = new Set();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < vertProperties.length; i += 3) {
    const x = vertProperties[i];
    const y = vertProperties[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (vertProperties[i + 2] > 0.15) continue;
    const key = `${x.toFixed(2)},${y.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pts.push([x, y]);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const left = pts.filter((p) => p[0] < cx - 30);
  const right = pts.filter((p) => p[0] > cx + 30);
  if (left.length < 8 || right.length < 8) {
    fail("could not find both wing ends after leveling");
  }
  const centroid = (arr) => [
    arr.reduce((sum, p) => sum + p[0], 0) / arr.length,
    arr.reduce((sum, p) => sum + p[1], 0) / arr.length,
  ];
  const cL = centroid(left);
  const cR = centroid(right);
  return {
    cx,
    cy,
    angleDeg: (Math.atan2(cR[1] - cL[1], cR[0] - cL[0]) * 180) / Math.PI,
    span: Math.hypot(cR[0] - cL[0], cR[1] - cL[1]),
  };
}

function letterBandSpan(vertProperties, y0, y1) {
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < vertProperties.length; i += 3) {
    if (vertProperties[i + 2] < 3.2) continue;
    const y = vertProperties[i + 1];
    if (y < y0 || y > y1) continue;
    minX = Math.min(minX, vertProperties[i]);
    maxX = Math.max(maxX, vertProperties[i]);
  }
  return maxX - minX;
}

function longSpan(vertProperties) {
  let best = 0;
  for (let deg = 0; deg < 180; deg += 0.25) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < vertProperties.length; i += 3) {
      if (vertProperties[i + 2] > 0.2) continue;
      const t = vertProperties[i] * c + vertProperties[i + 1] * s;
      if (t < min) min = t;
      if (t > max) max = t;
    }
    best = Math.max(best, max - min);
  }
  return best;
}

const blank = orientBlankMesh(fs.readFileSync(blankPath));
const blankBox = meshBounds(blank.vertProperties);
const stock = parseBinaryStl(fs.readFileSync(stockPath));

if (Math.abs(blankBox.min[2] - 0) > Z_TOL || Math.abs(blankBox.max[2] - 3) > Z_TOL) {
  fail(`transformed blank Z is ${blankBox.min[2]}–${blankBox.max[2]}, expected 0–3 mm`);
}

const holes = wingHoles(blank.vertProperties);
if (Math.abs(holes.angleDeg) > ANGLE_TOL_DEG) {
  fail(`wings are ${holes.angleDeg.toFixed(2)}° off horizontal, expected level`);
}
// Stock letters are the face-up cue the letterless blank does not carry.
const stockLeveled = parseBinaryStl(fs.readFileSync(stockPath));
const [sx, sy] = meshXyCenter(stockLeveled.vertProperties);
rotateMeshZ(stockLeveled.vertProperties, wingLevelDegrees(), sx, sy);
let letterMinY = Infinity;
let letterMaxY = -Infinity;
for (let i = 0; i < stockLeveled.vertProperties.length; i += 3) {
  if (stockLeveled.vertProperties[i + 2] < 3.2) continue;
  letterMinY = Math.min(letterMinY, stockLeveled.vertProperties[i + 1]);
  letterMaxY = Math.max(letterMaxY, stockLeveled.vertProperties[i + 1]);
}
const letterH = letterMaxY - letterMinY;
const footSpan = letterBandSpan(stockLeveled.vertProperties, letterMinY, letterMinY + 0.2 * letterH);
const topSpan = letterBandSpan(stockLeveled.vertProperties, letterMaxY - 0.2 * letterH, letterMaxY);
if (!(footSpan > topSpan + 0.5)) {
  fail(`leveled stock letters are not face-up: foot span ${footSpan.toFixed(2)} mm, top span ${topSpan.toFixed(2)} mm`);
}

const blankSpan = longSpan(blank.vertProperties);
const stockSpan = longSpan(stock.vertProperties);
if (Math.abs(blankSpan - stockSpan) > SPAN_TOL) {
  fail(`wing span ${blankSpan.toFixed(3)} mm differs from stock ${stockSpan.toFixed(3)} mm`);
}

console.log(
  `emblem-blank OK — Z ${blankBox.min[2].toFixed(3)}–${blankBox.max[2].toFixed(3)} mm, wings ${holes.angleDeg.toFixed(2)}°, span within ${SPAN_TOL} mm of AiEmblem`,
);
