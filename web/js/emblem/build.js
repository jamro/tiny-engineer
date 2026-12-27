import { fetchBlankBuffer, orientBlankMesh, manifoldFromMesh } from "./blank.js";
import { parseFilledSvg } from "./svg.js";
import {
  LOGO_HEIGHT_MM,
  BRIDGE_HEIGHT_MM,
  gearMaskFromBlank,
  ringBandFromBlank,
  gearCenter,
  defaultFitArtwork,
  applyScalePanArtwork,
  crossSectionFromSvg,
  clipToGear,
} from "./layout.js";
import { makePrintableLogo, bindPrintability } from "./printability.js";
import { writeBinaryStl } from "./stl.js";

let wasmPromise = null;

export async function loadManifold(moduleUrl) {
  if (!wasmPromise) {
    wasmPromise = import(moduleUrl).then(async (ns) => {
      const wasm = await ns.default();
      wasm.setup();
      bindPrintability(wasm);
      return wasm;
    });
  }
  return wasmPromise;
}

function deleteLater(list, item) {
  if (item) list.push(item);
  return item;
}

export function prepareBlank(wasm, buffer) {
  bindPrintability(wasm);
  const mesh = orientBlankMesh(buffer);
  const solid = manifoldFromMesh(wasm, mesh);
  const mask = gearMaskFromBlank(wasm, solid);
  const ring = ringBandFromBlank(wasm, solid);
  return { mesh, solid, mask, ring, center: gearCenter(mask) };
}

export async function loadOrientedBlank(wasm, url) {
  const buffer = await fetchBlankBuffer(url);
  return prepareBlank(wasm, buffer);
}

export function buildEmblem(wasm, blank, svgText, { scale = 1, panX = 0, panY = 0 } = {}) {
  const trash = [];
  try {
    const parsed = parseFilledSvg(svgText);
    const fittedArt = defaultFitArtwork(parsed, blank.center);
    const placedArt = applyScalePanArtwork(fittedArt, blank.center, scale, panX, panY);
    const fitted = fittedArt.polygons;
    const placed = placedArt.polygons;
    const raw = deleteLater(trash, crossSectionFromSvg(wasm, placedArt));
    const clipped = deleteLater(trash, clipToGear(raw, blank.mask));
    const printable = makePrintableLogo(wasm, clipped, blank.mask, blank.ring);
    if (!printable.ok) {
      return { ok: false, reason: printable.reason, fitted, placed, clippedArea: clipped.area() };
    }

    const logoSolid = deleteLater(trash, printable.logo.extrude(LOGO_HEIGHT_MM));
    let combined = logoSolid;
    if (printable.bridges) {
      const bridgeSolid = deleteLater(trash, printable.bridges.extrude(BRIDGE_HEIGHT_MM));
      combined = deleteLater(trash, logoSolid.add(bridgeSolid));
    }
    const united = blank.solid.add(combined);
    const parts = united.decompose();
    const onePiece = parts.length === 1 && !united.isEmpty();
    for (const part of parts) part.delete();
    if (!onePiece) {
      united.delete();
      printable.logo.delete();
      printable.bridges?.delete();
      return { ok: false, reason: "The emblem did not become one connected solid.", fitted, placed };
    }

    const mesh = united.getMesh();
    const stl = writeBinaryStl(mesh);
    const bounds = united.boundingBox();
    return {
      ok: true,
      reason: printable.reason,
      bridged: printable.bridged,
      fitted,
      placed,
      logo: printable.logo,
      bridges: printable.bridges,
      solid: united,
      mesh,
      stl,
      bounds,
    };
  } catch (err) {
    return { ok: false, reason: err.message || "Could not build the emblem.", error: err };
  } finally {
    for (const item of trash) {
      try { item.delete(); } catch { /* already deleted */ }
    }
  }
}

export function downloadStl(buffer, fileName = "Emblem.stl") {
  const blob = new Blob([buffer], { type: "model/stl" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
