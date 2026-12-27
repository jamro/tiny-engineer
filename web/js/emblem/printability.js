import { MIN_WALL_MM } from "./layout.js";

const BRIDGE_STEP_MM = 0.45;
const OPPOSITE_MIN_RAD = (120 * Math.PI) / 180;
const OPPOSITE_FALLBACK_RAD = (90 * Math.PI) / 180;

function densifySection(section, step = BRIDGE_STEP_MM) {
  const points = [];
  for (const poly of section.toPolygons()) {
    if (poly.length < 2) continue;
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(len / step));
      for (let k = 0; k < n; k += 1) {
        const t = k / n;
        points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return points;
}

function centroidOf(points) {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point[0];
    y += point[1];
  }
  return [x / points.length, y / points.length];
}

function angleSep(a, b) {
  let delta = Math.abs(a - b) % (Math.PI * 2);
  if (delta > Math.PI) delta = Math.PI * 2 - delta;
  return delta;
}

function nearestPairs(fromPts, targets) {
  const toPts = [];
  for (const target of targets) toPts.push(...densifySection(target));
  const pairs = [];
  for (const from of fromPts) {
    let best = null;
    let bestDist = Infinity;
    for (const to of toPts) {
      const dist = Math.hypot(from[0] - to[0], from[1] - to[1]);
      if (dist < bestDist) {
        bestDist = dist;
        best = to;
      }
    }
    if (best) pairs.push({ from, to: best, dist: bestDist });
  }
  pairs.sort((a, b) => a.dist - b.dist);
  return pairs;
}

function pickOppositePair(pairs, first, center, minSep) {
  const firstAngle = Math.atan2(first.from[1] - center[1], first.from[0] - center[0]);
  let best = null;
  for (const pair of pairs) {
    const sep = angleSep(
      Math.atan2(pair.from[1] - center[1], pair.from[0] - center[0]),
      firstAngle,
    );
    if (sep + 1e-6 < minSep) continue;
    if (!best || pair.dist < best.dist) best = pair;
  }
  return best;
}

function makeBridge(wasm, pair, mask) {
  let bridge = wasm.CrossSection.nonZero([bridgePolygon(pair.from, pair.to, MIN_WALL_MM)]);
  const clipped = bridge.intersect(mask);
  bridge.delete();
  if (clipped.area() < MIN_WALL_MM * MIN_WALL_MM * 0.5) {
    clipped.delete();
    return null;
  }
  return clipped;
}

function bridgePolygon(a, b, width) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = (-uy * width) / 2;
  const py = (ux * width) / 2;
  const extend = width / 2;
  const a2 = [a[0] - ux * extend, a[1] - uy * extend];
  const b2 = [b[0] + ux * extend, b[1] + uy * extend];
  return [
    [a2[0] + px, a2[1] + py],
    [b2[0] + px, b2[1] + py],
    [b2[0] - px, b2[1] - py],
    [a2[0] - px, a2[1] - py],
  ];
}

function touches(section, other) {
  const hit = section.intersect(other);
  const area = hit.area();
  hit.delete();
  return area > 1e-3;
}

function disposeAll(items) {
  for (const item of items) item.delete();
}

/**
 * Connect kept islands that miss the ring with min-wall bottom bridges.
 * A loose island gets a second bridge on the opposite side so it cannot hinge.
 * Then reject remaining features thinner than MIN_WALL_MM.
 */
export function makePrintableLogo(wasm, logo, mask, ring) {
  if (logo.isEmpty() || logo.area() < 1e-4) {
    return { ok: false, reason: "Nothing of the SVG remains inside the gear.", logo: null, bridges: null, bridged: false };
  }

  const islands = logo.decompose();
  // Keep the artwork separate from bridges. Bridges are extruded shorter than the logo.
  let artwork = islands[0].translate([0, 0]);
  for (let i = 1; i < islands.length; i += 1) {
    const next = artwork.add(islands[i]);
    artwork.delete();
    artwork = next;
  }
  const connected = [];
  const loose = [];
  for (const island of islands) {
    if (touches(island, ring)) connected.push(island);
    else loose.push(island);
  }

  const bridgeParts = [];
  let weakHold = false;
  let guard = 0;
  while (loose.length && guard < 32) {
    guard += 1;
    const island = loose.shift();
    const targets = connected.length ? connected : [ring];
    const fromPts = densifySection(island);
    const pairs = nearestPairs(fromPts, targets);
    const first = pairs[0] || null;
    if (!first) {
      island.delete();
      artwork.delete();
      disposeAll(loose);
      disposeAll(connected);
      disposeAll(bridgeParts);
      return { ok: false, reason: "Could not connect a logo island to the gear ring.", logo: null, bridges: null, bridged: false };
    }
    const bridge = makeBridge(wasm, first, mask);
    if (!bridge) {
      island.delete();
      artwork.delete();
      disposeAll(loose);
      disposeAll(connected);
      disposeAll(bridgeParts);
      return {
        ok: false,
        reason: `A logo island needs a ${MIN_WALL_MM} mm bridge, but the gear has no room for it.`,
        logo: null,
        bridges: null,
        bridged: false,
      };
    }
    const center = centroidOf(fromPts);
    const opposite = pickOppositePair(pairs, first, center, OPPOSITE_MIN_RAD)
      || pickOppositePair(pairs, first, center, OPPOSITE_FALLBACK_RAD);
    const second = opposite ? makeBridge(wasm, opposite, mask) : null;
    if (!second) weakHold = true;
    let joined = island.add(bridge);
    island.delete();
    bridgeParts.push(bridge);
    if (second) {
      const next = joined.add(second);
      joined.delete();
      joined = next;
      bridgeParts.push(second);
    }
    connected.push(joined);
    // Newly joined islands can now serve as anchors.
    for (let i = loose.length - 1; i >= 0; i -= 1) {
      if (touches(loose[i], joined)) {
        connected.push(loose[i]);
        loose.splice(i, 1);
      }
    }
  }

  if (loose.length) {
    artwork.delete();
    disposeAll(loose);
    disposeAll(connected);
    disposeAll(bridgeParts);
    return { ok: false, reason: "Could not connect every logo island to the gear ring.", logo: null, bridges: null, bridged: false };
  }

  let printable = connected[0];
  for (let i = 1; i < connected.length; i += 1) {
    const next = printable.add(connected[i]);
    printable.delete();
    connected[i].delete();
    printable = next;
  }
  if (connected.length === 1) connected[0] = printable;

  let bridges = null;
  if (bridgeParts.length) {
    bridges = bridgeParts[0];
    for (let i = 1; i < bridgeParts.length; i += 1) {
      const next = bridges.add(bridgeParts[i]);
      bridges.delete();
      bridgeParts[i].delete();
      bridges = next;
    }
  }

  const checked = bridges ? artwork.add(bridges) : artwork;
  const wall = checkMinWall(checked);
  if (checked !== artwork) checked.delete();
  if (!wall.ok) {
    artwork.delete();
    printable.delete();
    bridges?.delete();
    return { ok: false, reason: wall.reason, logo: null, bridges: null, bridged: false };
  }

  printable.delete();
  return {
    ok: true,
    reason: !bridgeParts.length
      ? ""
      : weakHold
        ? `Added a ${MIN_WALL_MM} mm bridge. A second opposite bridge did not fit, so that island can still twist.`
        : `Added ${MIN_WALL_MM} mm bridges on opposite sides so loose logo islands stay fixed.`,
    logo: artwork,
    bridges,
    bridged: bridgeParts.length > 0,
  };
}

const WALL_RADIUS_MM = MIN_WALL_MM / 2 - 0.01;
const CORNER_LEFTOVER_MM2 = 0.16;
const THIN_THICKNESS_MM = 0.28;
const THIN_MIN_DIM_MM = MIN_WALL_MM - 0.01;
const THIN_NARROW_DIM_MM = 0.65;

function perimeterOf(section) {
  let peri = 0;
  for (const poly of section.toPolygons()) {
    if (poly.length < 2) continue;
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      peri += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  return peri;
}

function signedArea(poly) {
  let area = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function cross(origin, a, b) {
  return (a[0] - origin[0]) * (b[1] - origin[1]) - (a[1] - origin[1]) * (b[0] - origin[0]);
}

function convexHull(points) {
  const pts = points
    .map((point) => [point[0], point[1]])
    .sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const unique = [];
  for (const point of pts) {
    const last = unique[unique.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) unique.push(point);
  }
  if (unique.length <= 2) return unique;
  const lower = [];
  for (const point of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper = [];
  for (let i = unique.length - 1; i >= 0; i -= 1) {
    const point = unique[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) {
      upper.pop();
    }
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function minWidthOfPoints(points) {
  const hull = convexHull(points);
  if (hull.length < 2) return 0;
  if (hull.length === 2) return 0;
  let bestArea = Infinity;
  let bestWidth = Infinity;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const vx = -uy;
    const vy = ux;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const point of hull) {
      const u = point[0] * ux + point[1] * uy;
      const v = point[0] * vx + point[1] * vy;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const width = maxU - minU;
    const height = maxV - minV;
    const area = width * height;
    if (area < bestArea) {
      bestArea = area;
      bestWidth = Math.min(width, height);
    }
  }
  return bestWidth;
}

function minWidthMm(section) {
  const points = [];
  for (const poly of section.toPolygons()) {
    for (const point of poly) points.push(point);
  }
  return minWidthOfPoints(points);
}

function leftoverIsThin(part) {
  const area = part.area();
  if (!(area > CORNER_LEFTOVER_MM2)) return false;
  const minDim = minWidthMm(part);
  if (!(minDim < THIN_MIN_DIM_MM)) return false;
  const peri = perimeterOf(part);
  const thick = peri > 0 ? (2 * area) / peri : 0;
  return thick > THIN_THICKNESS_MM || minDim < THIN_NARROW_DIM_MM;
}

function holeTooThin(section) {
  const parts = section.decompose();
  let thin = false;
  for (const part of parts) {
    for (const poly of part.toPolygons()) {
      if (poly.length < 3 || signedArea(poly) >= 0) continue;
      if (minWidthOfPoints(poly) < THIN_MIN_DIM_MM) thin = true;
    }
    part.delete();
  }
  return thin;
}

function diffHasThinFeature(diff) {
  const parts = diff.decompose();
  let thin = false;
  for (const part of parts) {
    if (leftoverIsThin(part)) thin = true;
    part.delete();
  }
  return thin;
}

function strokeTooThin(section) {
  const parts = section.decompose();
  if (!parts.length) return true;
  let thin = false;
  for (const part of parts) {
    const eroded = part.offset(-WALL_RADIUS_MM);
    if (eroded.isEmpty()) thin = true;
    eroded.delete();
    part.delete();
  }
  if (thin) return true;

  const eroded = section.offset(-WALL_RADIUS_MM);
  if (eroded.isEmpty()) {
    eroded.delete();
    return true;
  }
  const opened = eroded.offset(WALL_RADIUS_MM);
  eroded.delete();
  const lost = section.subtract(opened);
  opened.delete();
  thin = diffHasThinFeature(lost);
  lost.delete();
  return thin;
}

function gapTooThin(section) {
  if (holeTooThin(section)) return true;
  const grown = section.offset(WALL_RADIUS_MM);
  const closed = grown.offset(-WALL_RADIUS_MM);
  grown.delete();
  const filled = closed.subtract(section);
  closed.delete();
  const thin = diffHasThinFeature(filled);
  filled.delete();
  return thin;
}

export function checkMinWall(section) {
  const parts = section.decompose();
  const empty = section.isEmpty() || !parts.length;
  disposeAll(parts);
  if (empty) {
    return { ok: false, reason: "Kept logo is empty after clipping." };
  }
  if (strokeTooThin(section)) {
    return {
      ok: false,
      reason: `A kept stroke or bridge is thinner than ${MIN_WALL_MM} mm. Thicken the artwork and try again.`,
    };
  }
  if (gapTooThin(section)) {
    return {
      ok: false,
      reason: `A gap that must print is thinner than ${MIN_WALL_MM} mm. Open the artwork and try again.`,
    };
  }
  return { ok: true, reason: "" };
}

export function bindPrintability(_wasm) {
  // Kept so callers can still bind the Manifold module after setup.
}
