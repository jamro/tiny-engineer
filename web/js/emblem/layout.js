import { polygonBounds } from "./svg.js";

export const FIT_MM = 23;
export const MIN_WALL_MM = 1;
export const LOGO_HEIGHT_MM = 4.5;
export const BRIDGE_HEIGHT_MM = 1;

export function gearMaskFromBlank(wasm, blankManifold) {
  const slice = blankManifold.slice(1.5);
  const polygons = slice.toPolygons();
  slice.delete();
  if (!polygons.length) {
    throw new Error("Could not read the gear outline from the blank");
  }
  let outer = polygons[0];
  let best = -1;
  for (const poly of polygons) {
    let area = 0;
    for (let i = 0; i < poly.length; i += 1) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      area += x1 * y2 - x2 * y1;
    }
    const abs = Math.abs(area / 2);
    if (abs > best) {
      best = abs;
      outer = area < 0 ? poly.slice().reverse() : poly;
    }
  }
  return wasm.CrossSection.nonZero([outer]);
}

export function ringBandFromBlank(wasm, blankManifold) {
  const slice = blankManifold.slice(2.6);
  return slice;
}

export function gearCenter(mask) {
  const bounds = mask.bounds();
  return [
    (bounds.min[0] + bounds.max[0]) / 2,
    (bounds.min[1] + bounds.max[1]) / 2,
  ];
}

function mapPolygons(polygons, fn) {
  return polygons.map((poly) => poly.map(([x, y]) => fn(x, y)));
}

function mapShapes(shapes, fn) {
  return (shapes || []).map((shape) => ({
    fillRule: shape.fillRule,
    polygons: mapPolygons(shape.polygons, fn),
  }));
}

function artworkFromShapes(shapes) {
  return { shapes, polygons: shapes.flatMap((shape) => shape.polygons) };
}

function fitMapper(polygons, center) {
  const bounds = polygonBounds(polygons);
  const width = bounds.max[0] - bounds.min[0];
  const height = bounds.max[1] - bounds.min[1];
  if (!(width > 0) || !(height > 0)) {
    throw new Error("SVG artwork has no size");
  }
  const scale = FIT_MM / Math.max(width, height);
  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  const cy = (bounds.min[1] + bounds.max[1]) / 2;
  return (x, y) => [
    center[0] + (x - cx) * scale,
    center[1] + (y - cy) * scale,
  ];
}

function placeMapper(center, scale, panX, panY) {
  const s = Number(scale);
  const dx = Number(panX) || 0;
  const dy = Number(panY) || 0;
  if (!(s > 0) || !Number.isFinite(s)) {
    throw new Error("Scale must be greater than zero");
  }
  return (x, y) => [
    center[0] + (x - center[0]) * s + dx,
    center[1] + (y - center[1]) * s + dy,
  ];
}

/** Uniform fit of artwork bounds into the 23 mm square on the gear. */
export function defaultFitPolygons(polygons, center) {
  return mapPolygons(polygons, fitMapper(polygons, center));
}

export function defaultFitArtwork(parsed, center) {
  return artworkFromShapes(mapShapes(parsed.shapes, fitMapper(parsed.polygons, center)));
}

export function applyScalePan(polygons, center, scale, panX, panY) {
  return mapPolygons(polygons, placeMapper(center, scale, panX, panY));
}

export function applyScalePanArtwork(parsed, center, scale, panX, panY) {
  return artworkFromShapes(mapShapes(parsed.shapes, placeMapper(center, scale, panX, panY)));
}

function sectionForShape(wasm, shape) {
  if (shape.fillRule === "evenodd") return wasm.CrossSection.evenOdd(shape.polygons);
  return wasm.CrossSection.nonZero(shape.polygons);
}

export function crossSectionFromSvg(wasm, parsed) {
  const shapes = parsed.shapes;
  if (!shapes || !shapes.length) {
    if (parsed.fillRule === "evenodd") return wasm.CrossSection.evenOdd(parsed.polygons);
    return wasm.CrossSection.nonZero(parsed.polygons);
  }
  let acc = null;
  for (const shape of shapes) {
    const next = sectionForShape(wasm, shape);
    if (!acc) {
      acc = next;
      continue;
    }
    const united = acc.add(next);
    acc.delete();
    next.delete();
    acc = united;
  }
  return acc;
}

export function clipToGear(logo, mask) {
  return logo.intersect(mask);
}
