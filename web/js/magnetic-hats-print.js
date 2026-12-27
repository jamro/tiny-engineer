/**
 * Magnetic hats print tiles: default MagneticHat to the assembly-guide
 * servo, allow a local dropdown change, then attach shared STL previews.
 * Names, roles, and download links stay in the page so they still show
 * when this module does not run.
 */
import { read } from "./storage.js";
import {
  bindPrintMotion,
  createPreviewPool,
} from "./print-preview.js";

const SERVO_KEY = "tiny-engineer.shop.servo";
const DEFAULT_SERVO = "sg90";
const SERVOS = {
  sg90: { short: "SG90" },
  fs0307: { short: "FS0307" },
  es9051: { short: "ES9051" },
};

function resolveGuideServo() {
  const raw = read(SERVO_KEY);
  if (raw && Object.hasOwn(SERVOS, raw)) return raw;
  return DEFAULT_SERVO;
}

function applyCoverServo(servoId) {
  const tile = document.querySelector('.print-item[data-id="MagneticHat"]');
  if (!tile) return;
  const preview = tile.querySelector(".print-preview");
  if (preview) {
    preview.setAttribute("data-stl", `files/${servoId}/MagneticHat.stl`);
  }
  for (const link of tile.querySelectorAll("a.print-dl")) {
    const format = link.getAttribute("data-umami-event-format");
    if (format !== "3mf" && format !== "stl") continue;
    const name = `MagneticHat.${format}`;
    link.setAttribute("href", `files/${servoId}/${name}`);
    link.setAttribute("download", name);
    link.setAttribute("title", `Download ${name}`);
  }
}

function markGuideOption(select, guideId) {
  for (const option of select.options) {
    const short = SERVOS[option.value]?.short || option.value;
    option.textContent =
      option.value === guideId
        ? `${short} · selected in assembly guide`
        : short;
  }
}

function attachPreview(previews, host) {
  const tile = host.closest(".print-item");
  const url = host.getAttribute("data-stl");
  if (!url) return () => {};
  return previews.attach(host, {
    url,
    color: host.getAttribute("data-color") || tile?.getAttribute("data-color"),
    label: tile?.querySelector(".shop-item-name")?.textContent || url,
  });
}

const guideServo = resolveGuideServo();
applyCoverServo(guideServo);

const select = document.getElementById("hats-print-servo");
if (select) {
  markGuideOption(select, guideServo);
  select.value = guideServo;
}

const previews = createPreviewPool();
bindPrintMotion(previews, document.querySelector(".mod-print .print-motion"));

const coverHost = document.querySelector(
  '.print-item[data-id="MagneticHat"] .print-preview[data-stl]',
);
let detachCover = coverHost ? attachPreview(previews, coverHost) : () => {};

if (select) {
  select.addEventListener("change", () => {
    const servoId = Object.hasOwn(SERVOS, select.value)
      ? select.value
      : DEFAULT_SERVO;
    applyCoverServo(servoId);
    if (!coverHost) return;
    detachCover();
    detachCover = attachPreview(previews, coverHost);
  });
}

for (const host of document.querySelectorAll(".print-preview[data-stl]")) {
  if (host === coverHost) continue;
  attachPreview(previews, host);
}
