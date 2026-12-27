#!/usr/bin/env node
/**
 * Geometry fixtures for the emblem editor: default 23 mm fit, gear clip,
 * island bridges, 1 mm reject, union solid, open holes, logo Z 4.5 mm.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Module from "../../web/vendor/manifold/manifold.js";
import { parseFilledSvg, polygonBounds } from "../../web/js/emblem/svg.js";
import {
  FIT_MM,
  MIN_WALL_MM,
  LOGO_HEIGHT_MM,
  BRIDGE_HEIGHT_MM,
  defaultFitPolygons,
  applyScalePan,
  crossSectionFromSvg,
  clipToGear,
} from "../../web/js/emblem/layout.js";
import { makePrintableLogo, bindPrintability } from "../../web/js/emblem/printability.js";
import { prepareBlank, buildEmblem } from "../../web/js/emblem/build.js";
import { parseBinaryStl, meshBounds } from "../../web/js/emblem/stl.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function fail(message) {
  console.error(`emblem-geom: ${message}`);
  process.exit(1);
}

function svgDoc(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`;
}

const wasm = await Module();
wasm.setup();
bindPrintability(wasm);
const blankBuf = fs.readFileSync(path.join(root, "3d_models/emblem/EmblemBlank.stl"));
const blank = prepareBlank(wasm, blankBuf);
const { mask, ring, center } = blank;
const gearBounds = mask.bounds();

const square = parseFilledSvg(svgDoc('<rect x="10" y="10" width="80" height="80" fill="#000"/>'));
const fitted = defaultFitPolygons(square.polygons, center);
const fitBox = polygonBounds(fitted);
const fitW = fitBox.max[0] - fitBox.min[0];
const fitH = fitBox.max[1] - fitBox.min[1];
if (Math.abs(fitW - FIT_MM) > 0.05 || Math.abs(fitH - FIT_MM) > 0.05) {
  fail(`default fit is ${fitW.toFixed(2)}×${fitH.toFixed(2)} mm, expected ${FIT_MM} mm square`);
}
if (
  fitBox.min[0] < center[0] - FIT_MM / 2 - 0.05 ||
  fitBox.max[0] > center[0] + FIT_MM / 2 + 0.05 ||
  fitBox.min[1] < center[1] - FIT_MM / 2 - 0.05 ||
  fitBox.max[1] > center[1] + FIT_MM / 2 + 0.05
) {
  fail("default fit left the 23 mm square");
}

const overflow = applyScalePan(fitted, center, 2.4, 0, 0);
const overflowCs = clipToGear(crossSectionFromSvg(wasm, { polygons: overflow, fillRule: "nonzero" }), mask);
const overflowBox = overflowCs.bounds();
if (
  overflowBox.min[0] < gearBounds.min[0] - 0.05 ||
  overflowBox.max[0] > gearBounds.max[0] + 0.05 ||
  overflowBox.min[1] < gearBounds.min[1] - 0.05 ||
  overflowBox.max[1] > gearBounds.max[1] + 0.05
) {
  fail("clipped overflow still extends past the gear outline");
}

const wingProbe = wasm.CrossSection.square([8, 8], true).translate(
  gearBounds.max[0] + 6,
  center[1],
);
const wingHit = overflowCs.intersect(wingProbe);
if (wingHit.area() > 1e-3) fail("logo geometry landed on a wing");

try {
  parseFilledSvg(svgDoc('<path d="M0 0 L10 0" fill="none" stroke="#000"/>'));
  fail("stroke-only SVG should be rejected");
} catch (err) {
  if (err.code !== "svg") throw err;
}

const islandCs = clipToGear(
  wasm.CrossSection.square([4, 4], true).translate(center[0], center[1]),
  mask,
);
if (islandCs.intersect(ring).area() > 1e-3) {
  fail("island fixture unexpectedly touched the ring before bridging");
}
const bridged = makePrintableLogo(wasm, islandCs, mask, ring);
if (!bridged.ok) fail(`island fixture failed: ${bridged.reason}`);
if (!bridged.bridged || !bridged.bridges) fail("disconnected island did not get a bridge");
const bridgeParts = bridged.bridges.decompose();
if (bridgeParts.length < 2) {
  fail(`disconnected island got ${bridgeParts.length} bridge(s), expected opposite pair`);
}
for (const part of bridgeParts) part.delete();
const bridgeBox = bridged.bridges.bounds();
const bridgeSpan = Math.hypot(
  bridgeBox.max[0] - bridgeBox.min[0],
  bridgeBox.max[1] - bridgeBox.min[1],
);
if (bridgeSpan < 8) {
  fail(`opposite bridges span only ${bridgeSpan.toFixed(2)} mm`);
}
const bridgedReach = bridged.logo.add(bridged.bridges);
if (bridgedReach.intersect(ring).area() < 1e-3) {
  fail("bridged island still does not reach the ring");
}
bridgedReach.delete();

const islandSvg = svgDoc('<rect x="46" y="46" width="8" height="8" fill="#000"/>');
const islandBuilt = buildEmblem(wasm, blank, islandSvg, { scale: 0.35, panX: 0, panY: 0 });
if (!islandBuilt.ok) fail(`scaled island failed: ${islandBuilt.reason}`);
if (!islandBuilt.bridged || !islandBuilt.bridges) fail("scaled island did not get a bridge");
const below = islandBuilt.solid.slice(BRIDGE_HEIGHT_MM - 0.1);
const above = islandBuilt.solid.slice(BRIDGE_HEIGHT_MM + 0.1);
const blankBelow = blank.solid.slice(BRIDGE_HEIGHT_MM - 0.1);
const blankAbove = blank.solid.slice(BRIDGE_HEIGHT_MM + 0.1);
const addedBelow = below.area() - blankBelow.area();
const addedAbove = above.area() - blankAbove.area();
below.delete();
above.delete();
blankBelow.delete();
blankAbove.delete();
if (addedBelow < islandBuilt.logo.area() + 0.5) {
  fail(`bridge is missing below ${BRIDGE_HEIGHT_MM} mm`);
}
if (Math.abs(addedAbove - islandBuilt.logo.area()) > 0.4) {
  fail(`bridge is still present above ${BRIDGE_HEIGHT_MM} mm`);
}
if (Math.abs(islandBuilt.bounds.max[2] - LOGO_HEIGHT_MM) > 0.05) {
  fail(`island logo Z max is ${islandBuilt.bounds.max[2]}, expected ${LOGO_HEIGHT_MM}`);
}
islandBuilt.logo.delete();
islandBuilt.bridges.delete();
islandBuilt.solid.delete();

const hairSvg = svgDoc('<rect x="20" y="49.6" width="60" height="0.8" fill="#000"/>');
const hair = buildEmblem(wasm, blank, hairSvg, { scale: 1, panX: 0, panY: 0 });
if (hair.ok) fail("hairline fixture should block download");
if (!/\b1 mm\b/.test(hair.reason || "")) {
  fail(`hairline fixture reason did not mention 1 mm: ${hair.reason}`);
}

const mmSvg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 23 23">${inner}</svg>`;
const stroke1 = buildEmblem(wasm, blank, mmSvg('<rect x="0" y="11" width="23" height="1" fill="#000"/>'));
if (!stroke1.ok) fail(`fitted 1.00 mm stroke should pass: ${stroke1.reason}`);
stroke1.logo.delete();
stroke1.bridges?.delete();
stroke1.solid.delete();

const stroke08 = buildEmblem(wasm, blank, mmSvg('<rect x="0" y="11.1" width="23" height="0.8" fill="#000"/>'));
if (stroke08.ok) fail("fitted 0.8 mm hairline should block download");
if (!/\b1 mm\b/.test(stroke08.reason || "")) {
  fail(`0.8 mm hairline reason did not mention 1 mm: ${stroke08.reason}`);
}

const hole1 = buildEmblem(
  wasm,
  blank,
  mmSvg('<path fill="#000" fill-rule="evenodd" d="M1 1H22V22H1Z M11 11h1v1h-1z"/>'),
);
if (!hole1.ok) fail(`fitted 1.00 mm hole should pass: ${hole1.reason}`);
hole1.logo.delete();
hole1.bridges?.delete();
hole1.solid.delete();

const hole03 = buildEmblem(
  wasm,
  blank,
  mmSvg('<path fill="#000" fill-rule="evenodd" d="M1 1H22V22H1Z M11 11h0.3v0.3h-0.3z"/>'),
);
if (hole03.ok) fail("fitted 0.3 mm hole should block download");
if (!/\b1 mm\b/.test(hole03.reason || "")) {
  fail(`0.3 mm hole reason did not mention 1 mm: ${hole03.reason}`);
}

const holeSlot = '<path fill="#000" fill-rule="evenodd" d="M1 1H22V22H1Z M7.5 11.25h8v0.5h-8z"/>';
const holeSlotAligned = buildEmblem(wasm, blank, mmSvg(holeSlot));
if (holeSlotAligned.ok) fail("aligned 8×0.5 mm hole should block download");
if (!/\b1 mm\b/.test(holeSlotAligned.reason || "")) {
  fail(`aligned 8×0.5 mm hole reason did not mention 1 mm: ${holeSlotAligned.reason}`);
}
const holeSlotRotated = buildEmblem(
  wasm,
  blank,
  mmSvg(`<g transform="rotate(45 11.5 11.5)">${holeSlot}</g>`),
);
if (holeSlotRotated.ok) fail("rotated 8×0.5 mm hole should block download");
if (!/\b1 mm\b/.test(holeSlotRotated.reason || "")) {
  fail(`rotated 8×0.5 mm hole reason did not mention 1 mm: ${holeSlotRotated.reason}`);
}

const triangleHole = buildEmblem(
  wasm,
  blank,
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 23 23"><path fill="#000" fill-rule="evenodd" d="M0 0H23V23H0Z M8.117 4.973 L8.859 3.451 L9.333 4.693 Z"/></svg>',
);
if (triangleHole.ok) fail("triangle hole thinner than 1 mm should block download");
if (!/\b1 mm\b/.test(triangleHole.reason || "")) {
  fail(`triangle hole reason did not mention 1 mm: ${triangleHole.reason}`);
}

const tail = buildEmblem(
  wasm,
  blank,
  '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0H8V3.75H23V4.25H8V8H0Z" fill="#000"/></svg>',
);
if (tail.ok) fail("thin tail fixture should block download");
if (!/\b1 mm\b/.test(tail.reason || "")) {
  fail(`tail fixture reason did not mention 1 mm: ${tail.reason}`);
}

const slot = buildEmblem(
  wasm,
  blank,
  '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0H23V12H11.75V4H11.25V12H0Z" fill="#000"/></svg>',
);
if (slot.ok) fail("open-slot fixture should block download");
if (!/\b1 mm\b/.test(slot.reason || "")) {
  fail(`slot fixture reason did not mention 1 mm: ${slot.reason}`);
}

const midSvg = svgDoc('<rect x="10" y="47.9" width="80" height="4.2" fill="#000"/>');
const mid = buildEmblem(wasm, blank, midSvg, { scale: 1, panX: 0, panY: 0 });
if (!mid.ok) fail(`1.2 mm stroke should pass the 1 mm wall check: ${mid.reason}`);
mid.logo.delete();
mid.bridges?.delete();
mid.solid.delete();

const okSvg = svgDoc('<circle cx="50" cy="50" r="18" fill="#000"/>');
const built = buildEmblem(wasm, blank, okSvg);
if (!built.ok) fail(`valid circle failed: ${built.reason}`);
const parts = built.solid.decompose();
if (parts.length !== 1) fail(`union is ${parts.length} solids, expected 1`);
for (const part of parts) part.delete();
if (Math.abs(built.bounds.max[2] - LOGO_HEIGHT_MM) > 0.05) {
  fail(`logo Z max is ${built.bounds.max[2]}, expected ${LOGO_HEIGHT_MM}`);
}

const blankSlice = blank.solid.slice(0.75);
const builtSlice = built.solid.slice(0.75);
if (builtSlice.area() + 1 > blankSlice.area() + 80) {
  // Keep this loose: logo may fill some of the window, but M2 holes must remain.
}
const blankBox = blank.solid.boundingBox();
const holeProbe = blank.solid.windingNumber([
  [gearBounds.min[0] - 18, center[1], 0.75],
  [gearBounds.max[0] + 18, center[1], 0.75],
]);
// Probe wing holes along the leveled wing axis; require the same points stay empty.
const candidates = [];
for (let y = center[1] - 2; y <= center[1] + 2; y += 0.5) {
  for (let x = gearBounds.min[0] - 8; x >= blankBox.min[0] + 1; x -= 0.5) {
    candidates.push([x, y, 0.75]);
  }
  for (let x = gearBounds.max[0] + 8; x <= blankBox.max[0] - 1; x += 0.5) {
    candidates.push([x, y, 0.75]);
  }
}
const blankWind = blank.solid.windingNumber(candidates);
const builtWind = built.solid.windingNumber(candidates);
let holeSamples = 0;
for (let i = 0; i < candidates.length; i += 1) {
  if (blankWind[i] === 0) {
    holeSamples += 1;
    if (builtWind[i] !== 0) fail("an M2 hole closed after the logo union");
  }
}
if (holeSamples < 2) fail("could not find open M2 hole samples on the blank");

const parsedOut = parseBinaryStl(built.stl);
const outBox = meshBounds(parsedOut.vertProperties);
if (Math.abs(outBox.max[2] - LOGO_HEIGHT_MM) > 0.05) {
  fail(`exported STL Z max is ${outBox.max[2]}, expected ${LOGO_HEIGHT_MM}`);
}

const rounded = parseFilledSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" rx="5" fill="#000"/></svg>');
if (rounded.polygons[0].length <= 5) fail("rounded rect rx=5 stayed a sharp rectangle");
const roundedBox = rounded.bounds;
const roundedW = roundedBox.max[0] - roundedBox.min[0];
const roundedH = roundedBox.max[1] - roundedBox.min[1];
if (Math.abs(roundedW - 10) > 0.2 || Math.abs(roundedH - 10) > 0.2) {
  fail(`rounded rect bounds are ${roundedW.toFixed(2)}×${roundedH.toFixed(2)}, expected about 10×10`);
}
const roundedBuilt = buildEmblem(wasm, blank, svgDoc('<rect x="10" y="10" width="80" height="80" rx="40" fill="#000"/>'));
if (!roundedBuilt.ok) fail(`rounded rect failed: ${roundedBuilt.reason}`);
roundedBuilt.logo.delete();
roundedBuilt.bridges?.delete();
roundedBuilt.solid.delete();

const circleOnly = parseFilledSvg(svgDoc('<circle cx="50" cy="50" r="10" fill="#000"/>'));
const hiddenBg = parseFilledSvg(svgDoc('<g display="none"><rect width="100" height="100" fill="#000"/></g><circle cx="50" cy="50" r="10" fill="#000"/>'));
const hiddenStyle = parseFilledSvg(svgDoc('<rect width="100" height="100" fill="#000" style="display:none"/><circle cx="50" cy="50" r="10" fill="#000"/>'));
const hiddenVis = parseFilledSvg(svgDoc('<rect width="100" height="100" fill="#000" visibility="hidden"/><circle cx="50" cy="50" r="10" fill="#000"/>'));
for (const [name, parsed] of [["display none group", hiddenBg], ["style display none", hiddenStyle], ["visibility hidden", hiddenVis]]) {
  if (Math.abs((parsed.bounds.max[0] - parsed.bounds.min[0]) - (circleOnly.bounds.max[0] - circleOnly.bounds.min[0])) > 0.05) {
    fail(`${name} changed fitted artwork bounds`);
  }
}

const faded = parseFilledSvg(svgDoc('<g opacity="0"><rect width="10" height="10" fill="#000" fill-opacity="1"/></g><circle cx="50" cy="50" r="10" fill="#000"/>'));
if (Math.abs((faded.bounds.max[0] - faded.bounds.min[0]) - (circleOnly.bounds.max[0] - circleOnly.bounds.min[0])) > 0.05) {
  fail("opacity 0 group still contributed geometry");
}
const fadedPct = parseFilledSvg(svgDoc('<g opacity="0%"><rect width="10" height="10" fill="#000"/></g><circle cx="50" cy="50" r="10" fill="#000"/>'));
const fadedFillPct = parseFilledSvg(svgDoc('<rect width="10" height="10" fill="#000" fill-opacity="0%"/><circle cx="50" cy="50" r="10" fill="#000"/>'));
const fadedOpacityPct = parseFilledSvg(svgDoc('<rect width="10" height="10" fill="#000" opacity="0%"/><circle cx="50" cy="50" r="10" fill="#000"/>'));
for (const [name, parsed] of [["group opacity 0%", fadedPct], ["fill-opacity 0%", fadedFillPct], ["opacity 0%", fadedOpacityPct]]) {
  if (Math.abs((parsed.bounds.max[0] - parsed.bounds.min[0]) - (circleOnly.bounds.max[0] - circleOnly.bounds.min[0])) > 0.05) {
    fail(`${name} still contributed geometry`);
  }
}

const evenOddPair = parseFilledSvg(svgDoc('<rect width="10" height="10" fill="#000" fill-rule="evenodd"/><rect width="10" height="10" fill="#000" fill-rule="evenodd"/>'));
const evenOddPairCs = crossSectionFromSvg(wasm, evenOddPair);
if (evenOddPairCs.isEmpty() || evenOddPairCs.area() < 50) {
  fail(`two identical evenodd rects cancelled, area ${evenOddPairCs.area()}`);
}
evenOddPairCs.delete();

const evenOddHole = parseFilledSvg(svgDoc('<path fill="#000" fill-rule="evenodd" d="M0 0H10V10H0Z M2 2H8V8H2Z"/>'));
const evenOddHoleCs = crossSectionFromSvg(wasm, evenOddHole);
if (evenOddHoleCs.area() < 60 || evenOddHoleCs.area() > 68) {
  fail(`evenodd compound path hole area is ${evenOddHoleCs.area()}, expected about 64`);
}
evenOddHoleCs.delete();

const tinyCircleD = "M0.01 0 C0.01 0.005523 0.005523 0.01 0 0.01 C-0.005523 0.01 -0.01 0.005523 -0.01 0 C-0.01 -0.005523 -0.005523 -0.01 0 -0.01 C0.005523 -0.01 0.01 -0.005523 0.01 0 Z";
const tinyCircle = parseFilledSvg(`<svg xmlns="http://www.w3.org/2000/svg"><path fill="#000" d="${tinyCircleD}"/></svg>`);
const scaledTiny = parseFilledSvg(`<svg xmlns="http://www.w3.org/2000/svg"><g transform="scale(1000)"><path fill="#000" d="${tinyCircleD}"/></g></svg>`);
if (tinyCircle.polygons[0].length <= 6) fail("tiny cubic circle tessellated to a diamond");
if (scaledTiny.polygons[0].length <= 6) fail("scale(1000) tiny cubic circle tessellated to a diamond");

const presetDir = path.join(root, "web/customise/emblem/presets");
for (const file of fs.readdirSync(presetDir).filter((name) => name.endsWith(".svg"))) {
  const presetBuilt = buildEmblem(wasm, blank, fs.readFileSync(path.join(presetDir, file), "utf8"));
  if (!presetBuilt.ok) fail(`preset ${file} failed: ${presetBuilt.reason}`);
  presetBuilt.logo.delete();
  presetBuilt.bridges?.delete();
  presetBuilt.solid.delete();
}

console.log("emblem-geom OK — fit, clip, bridge, 1 mm wall, curves, one solid, open holes, 4.5 mm logo");

overflowCs.delete();
wingProbe.delete();
wingHit.delete();
islandCs.delete();
bridged.logo.delete();
bridged.bridges.delete();
built.logo.delete();
built.bridges?.delete();
built.solid.delete();
blankSlice.delete();
builtSlice.delete();
mask.delete();
ring.delete();
blank.solid.delete();
void holeProbe;
