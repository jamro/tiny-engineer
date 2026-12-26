import { loadManifold, loadOrientedBlank, buildEmblem, downloadStl } from "./emblem/build.js";
import { BRIDGE_HEIGHT_MM, LOGO_HEIGHT_MM, MIN_WALL_MM } from "./emblem/layout.js";
import { createEmblemPreview } from "./emblem/preview.js";

const fileInput = document.getElementById("emb-svg");
const scaleInput = document.getElementById("emb-scale");
const panXInput = document.getElementById("emb-pan-x");
const panYInput = document.getElementById("emb-pan-y");
const scaleVal = document.getElementById("emb-scale-val");
const panXVal = document.getElementById("emb-pan-x-val");
const panYVal = document.getElementById("emb-pan-y-val");
const statusEl = document.getElementById("emb-status");
const statusText = document.getElementById("emb-status-text");
const statusIcon = document.getElementById("emb-status-icon");
const bridgeEl = document.getElementById("emb-bridge");
const bridgeText = document.getElementById("emb-bridge-text");
const downloadBtn = document.getElementById("emb-download");
const canvas = document.getElementById("emb-preview");
const fallback = document.getElementById("emb-preview-fallback");

const preview = createEmblemPreview(canvas, fallback);

let wasm = null;
let blank = null;
let svgText = "";
let current = null;
let rebuildTimer = 0;

const STATUS_ICON = {
  info: "i-circle-help",
  ok: "i-check",
  err: "i-octagon-alert",
};

function setStatus(message, kind = "info") {
  statusEl.className = `callout emblem-notice is-${kind}`;
  statusText.textContent = message;
  statusIcon.setAttribute("href", `../../media/icons.svg#${STATUS_ICON[kind] || STATUS_ICON.info}`);
}

function setBridgeNotice(message) {
  if (!message) {
    bridgeEl.hidden = true;
    bridgeText.textContent = "";
    return;
  }
  bridgeText.textContent = message;
  bridgeEl.hidden = false;
}

function setDownload(enabled) {
  downloadBtn.disabled = !enabled;
}

function setArtworkEnabled(enabled) {
  scaleInput.disabled = !enabled;
  panXInput.disabled = !enabled;
  panYInput.disabled = !enabled;
}

function paintControls() {
  scaleVal.textContent = `${scaleInput.value}%`;
  panXVal.textContent = `${Number(panXInput.value).toFixed(1)} mm`;
  panYVal.textContent = `${Number(panYInput.value).toFixed(1)} mm`;
}

function disposeCurrent() {
  if (!current) return;
  current.logo?.delete();
  current.bridges?.delete();
  current.solid?.delete();
  current = null;
}

function showBlank() {
  if (blank?.solid) preview.setModel({ blank: blank.solid.getMesh() });
}

function showBuilt(result) {
  const logoSolid = result.logo.extrude(LOGO_HEIGHT_MM);
  const bridgeSolid = result.bridges ? result.bridges.extrude(BRIDGE_HEIGHT_MM) : null;
  preview.setModel({
    blank: blank.solid.getMesh(),
    logo: logoSolid.getMesh(),
    bridges: bridgeSolid ? bridgeSolid.getMesh() : null,
  });
  logoSolid.delete();
  bridgeSolid?.delete();
}

function rebuild() {
  paintControls();
  disposeCurrent();
  setDownload(false);
  setBridgeNotice("");
  if (!blank) return;
  if (!svgText) {
    showBlank();
    setStatus("Blank loaded. Choose a filled SVG to place a logo.");
    return;
  }
  const result = buildEmblem(wasm, blank, svgText, {
    scale: Number(scaleInput.value) / 100,
    panX: Number(panXInput.value),
    panY: Number(panYInput.value),
  });
  if (!result.ok) {
    showBlank();
    setStatus(result.reason || "Could not build a printable emblem.", "err");
    return;
  }
  current = result;
  showBuilt(result);
  setDownload(true);
  setStatus("Printable emblem ready. Logo height 4.5 mm.", "ok");
  if (result.bridged) {
    setBridgeNotice(result.reason || `${MIN_WALL_MM} mm bridges were added so the logo stays one piece.`);
  }
}

function scheduleRebuild() {
  window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(rebuild, 40);
}

async function readSvg(file) {
  if (!file) return "";
  const name = file.name || "";
  const type = file.type || "";
  if (!/\.svg$/i.test(name) && type !== "image/svg+xml") {
    throw new Error("Choose an SVG file.");
  }
  const text = await file.text();
  if (!text.trim()) throw new Error("That SVG file is empty.");
  return text;
}

fileInput?.addEventListener("change", async () => {
  const file = fileInput.files && fileInput.files[0];
  svgText = "";
  setArtworkEnabled(false);
  setDownload(false);
  setBridgeNotice("");
  if (!file) {
    rebuild();
    return;
  }
  try {
    svgText = await readSvg(file);
    setArtworkEnabled(true);
    rebuild();
  } catch (err) {
    svgText = "";
    showBlank();
    setStatus(err.message || "That file is not a usable SVG.", "err");
  }
});

for (const input of [scaleInput, panXInput, panYInput]) {
  input?.addEventListener("input", scheduleRebuild);
}

downloadBtn?.addEventListener("click", () => {
  if (!current?.ok || !current.stl) return;
  downloadStl(current.stl, "Emblem.stl");
});

paintControls();

try {
  await preview.init();
  wasm = await loadManifold("manifold-3d");
  blank = await loadOrientedBlank(wasm, "EmblemBlank.stl");
  showBlank();
  setStatus("Blank loaded. Choose a filled SVG to place a logo.");
} catch (err) {
  blank = null;
  setArtworkEnabled(false);
  setDownload(false);
  setBridgeNotice("");
  setStatus(err.message || "Blank mesh failed to load.", "err");
}
