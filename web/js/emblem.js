import { loadManifold, loadOrientedBlank, buildEmblem, downloadStl } from "./emblem/build.js";
import { BRIDGE_HEIGHT_MM, LOGO_HEIGHT_MM, MIN_WALL_MM } from "./emblem/layout.js";
import { createEmblemPreview } from "./emblem/preview.js";

const fileInput = document.getElementById("emb-svg");
const fileNameEl = document.getElementById("emb-file-name");
const placementEl = document.getElementById("emb-placement");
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
const presetsEl = document.getElementById("emb-presets");

const PRESETS = [
  { id: "powered-by-coffee", name: "Powered by Coffee", file: "presets/powered-by-coffee.svg", scale: 100, panX: 1.8, panY: 0 },
  { id: "chief-engineer", name: "Chief Engineer", file: "presets/chief-engineer.svg", scale: 85, panX: 0, panY: 0 },
  { id: "code-commander", name: "Code Commander", file: "presets/code-commander.svg", scale: 110, panX: 0, panY: 0 },
  { id: "tiny-industries", name: "Tiny Industries", file: "presets/tiny-industries.svg", scale: 105, panX: 0, panY: 0 },
  { id: "bug-hunter", name: "Bug Hunter", file: "presets/bug-hunter.svg", scale: 95, panX: 0, panY: 1.0 },
  { id: "tiny-rebel", name: "Tiny Rebel", file: "presets/tiny-rebel.svg", scale: 90, panX: 0, panY: -0.5 },
  { id: "rubber-duck-division", name: "Rubber Duck Division", file: "presets/rubber-duck-division.svg", scale: 95, panX: 0, panY: -0.8 },
  { id: "high-voltage", name: "High Voltage", file: "presets/high-voltage.svg", scale: 100, panX: 0, panY: 0 },
  { id: "terminal-operator", name: "Terminal Operator", file: "presets/terminal-operator.svg", scale: 80, panX: 0, panY: 0 },
  { id: "space-engineer", name: "Space Engineer", file: "presets/space-engineer.svg", scale: 90, panX: -1.2, panY: -1.2 },
  { id: "git-pilot", name: "Git Pilot", file: "presets/git-pilot.svg", scale: 84, panX: 0.7, panY: -0.7 },
  { id: "clockwork", name: "Clockwork", file: "presets/clockwork.svg", scale: 100, panX: 0, panY: 0 },
];

const DEFAULT_PLACEMENT = { scale: 100, panX: 0, panY: 0 };

let wasm = null;
let blank = null;
let svgText = "";
let selectedPreset = "";
let current = null;
let rebuildTimer = 0;
let artworkGen = 0;

function nextArtworkGen() {
  artworkGen += 1;
  return artworkGen;
}

function isCurrentArtwork(gen) {
  return gen === artworkGen;
}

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

function tagEmblemDownload() {
  if (!downloadBtn) return;
  downloadBtn.setAttribute("data-umami-event", "emblem-download");
  downloadBtn.setAttribute("data-umami-event-id", selectedPreset || "custom");
}

function setDownload(enabled) {
  downloadBtn.disabled = !enabled;
  if (enabled) tagEmblemDownload();
  else {
    downloadBtn.removeAttribute("data-umami-event");
    downloadBtn.removeAttribute("data-umami-event-id");
  }
}

function setArtworkEnabled(enabled) {
  scaleInput.disabled = !enabled;
  panXInput.disabled = !enabled;
  panYInput.disabled = !enabled;
  if (placementEl) placementEl.hidden = !enabled;
}

function paintFileName(name) {
  if (fileNameEl) fileNameEl.textContent = name || "No file uploaded";
  const upload = document.querySelector(".emblem-upload");
  if (upload) upload.classList.toggle("is-filled", Boolean(name));
}

function paintPresets() {
  if (!presetsEl) return;
  for (const button of presetsEl.querySelectorAll("button")) {
    const selected = button.dataset.preset === selectedPreset;
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  }
}

function setPresetsEnabled(enabled) {
  if (!presetsEl) return;
  for (const button of presetsEl.querySelectorAll("button")) button.disabled = !enabled;
}

function applyPlacement(placement = DEFAULT_PLACEMENT) {
  scaleInput.value = String(placement.scale);
  panXInput.value = String(placement.panX);
  panYInput.value = String(placement.panY);
  paintControls();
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
    setStatus("Blank loaded. Choose a preset mark or upload a filled SVG.");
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
  setDownload(false);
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

async function useArtwork(text, presetId, placement = DEFAULT_PLACEMENT) {
  svgText = text;
  selectedPreset = presetId;
  paintPresets();
  applyPlacement(placement);
  setArtworkEnabled(true);
  rebuild();
}

function clearArtwork() {
  svgText = "";
  selectedPreset = "";
  paintPresets();
  setArtworkEnabled(false);
  setDownload(false);
  setBridgeNotice("");
}

for (const preset of PRESETS) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "emblem-preset";
  button.dataset.preset = preset.id;
  button.setAttribute("aria-pressed", "false");
  button.disabled = true;
  const icon = document.createElement("img");
  icon.src = preset.file;
  icon.alt = "";
  const label = document.createElement("span");
  label.textContent = preset.name;
  button.append(icon, label);
  button.addEventListener("click", async () => {
    if (!blank) return;
    const gen = nextArtworkGen();
    try {
      const response = await fetch(preset.file);
      if (!isCurrentArtwork(gen)) return;
      if (!response.ok) throw new Error("That preset mark could not be loaded.");
      const text = await response.text();
      if (!isCurrentArtwork(gen)) return;
      if (fileInput) fileInput.value = "";
      paintFileName("");
      await useArtwork(text, preset.id, preset);
    } catch (err) {
      if (!isCurrentArtwork(gen)) return;
      clearArtwork();
      showBlank();
      setStatus(err.message || "That preset mark could not be loaded.", "err");
    }
  });
  presetsEl?.append(button);
}

fileInput?.addEventListener("change", async () => {
  const gen = nextArtworkGen();
  const file = fileInput.files && fileInput.files[0];
  clearArtwork();
  if (!file) {
    paintFileName("");
    rebuild();
    return;
  }
  try {
    paintFileName(file.name);
    const text = await readSvg(file);
    if (!isCurrentArtwork(gen)) return;
    await useArtwork(text, "");
  } catch (err) {
    if (!isCurrentArtwork(gen)) return;
    clearArtwork();
    paintFileName("");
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
  setPresetsEnabled(true);
  if (svgText) rebuild();
  else {
    showBlank();
    setStatus("Blank loaded. Choose a preset mark or upload a filled SVG.");
  }
} catch (err) {
  blank = null;
  setArtworkEnabled(false);
  setDownload(false);
  setBridgeNotice("");
  setStatus(err.message || "Blank mesh failed to load.", "err");
}
