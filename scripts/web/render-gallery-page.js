#!/usr/bin/env node
/**
 * Writes the photo grid into web/gallery/index.html.
 * photos.json stays the source. gallery.js only opens the lightbox.
 *
 * Usage: node scripts/web/render-gallery-page.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pagePath = path.join(root, "web/gallery/index.html");
const dataPath = path.join(root, "web/gallery/photos.json");

export const START = "<!-- gallery-photos:start -->";
export const END = "<!-- gallery-photos:end -->";

const SRC = /^media\/gallery\/[^/]+\.(jpe?g|png|webp)$/i;
const THUMB = /^media\/gallery-thumbs\/[^/]+\.jpe?g$/i;

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSize(value) {
  return Number.isInteger(value) && value > 0;
}

export function visiblePhotos(data) {
  if (!data || !Array.isArray(data.photos)) return [];
  return data.photos.filter(validPhoto);
}

function validPhoto(photo) {
  if (!photo || typeof photo !== "object") return false;
  if (typeof photo.src !== "string" || !SRC.test(photo.src) || photo.src.includes("..")) return false;
  if (typeof photo.thumb !== "string" || !THUMB.test(photo.thumb) || photo.thumb.includes("..")) return false;
  if (typeof photo.alt !== "string" || photo.alt.trim() === "") return false;
  if (photo.caption != null && typeof photo.caption !== "string") return false;
  return true;
}

function card(photo) {
  const alt = photo.alt.trim();
  const caption = typeof photo.caption === "string" ? photo.caption.trim() : "";
  const label = caption || alt;
  const size = isSize(photo.thumbWidth) && isSize(photo.thumbHeight)
    ? ` width="${photo.thumbWidth}" height="${photo.thumbHeight}"`
    : "";
  const cap = caption
    ? `\n              <span class="photo-card-caption">${esc(caption)}</span>`
    : "";
  return `          <li>
            <button type="button" class="photo-card" aria-label="${esc(label)}" data-src="${esc(`../${photo.src}`)}">
              <span class="photo-card-media">
                <img src="${esc(`../${photo.thumb}`)}" alt="${esc(alt)}"${size} decoding="async" loading="lazy">
              </span>${cap}
            </button>
          </li>`;
}

function renderRegion(photos) {
  if (!photos.length) {
    return `${START}\n        <p class="gallery-status">No photos yet.</p>\n        ${END}`;
  }
  return `${START}
        <ul class="photo-grid" aria-label="Robot photos">
${photos.map(card).join("\n")}
        </ul>
        ${END}`;
}

export function renderGalleryHtml(html, data) {
  if (!html.includes(START) || !html.includes(END)) {
    throw new Error("gallery/index.html is missing gallery-photos markers");
  }
  const region = renderRegion(visiblePhotos(data));
  return html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), region);
}

function main() {
  const html = fs.readFileSync(pagePath, "utf8");
  const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  const next = renderGalleryHtml(html, data);
  if (next !== html) fs.writeFileSync(pagePath, next);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
