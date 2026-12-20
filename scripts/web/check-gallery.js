#!/usr/bin/env node
/**
 * Checks /gallery/ photos: JSON shape, originals under web/media/gallery/,
 * 5:4 JPEG thumbs under web/media/gallery-thumbs/, declared pixel sizes,
 * and that the static grid matches photos.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderGalleryHtml } from "./render-gallery-page.js";
import { CARD_MAX, cardWebpRel } from "./card-image.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const web = path.join(root, "web");
const SRC = /^media\/gallery\/[^/]+\.(jpe?g|png|webp)$/i;
const THUMB = /^media\/gallery-thumbs\/[^/]+\.jpe?g$/i;
const THUMB_MAX_W = 1200;
const THUMB_MAX_H = 960;
const errors = [];

function fail(message) {
  errors.push(message);
}

function existsExact(file) {
  if (!fs.existsSync(file)) return false;
  return fs.readdirSync(path.dirname(file)).includes(path.basename(file));
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

export function imageSize(buf) {
  return pngSize(buf) || webpSize(buf) || jpegSize(buf);
}

function pngSize(buf) {
  if (buf.length < 24 || buf[0] !== 0x89 || buf.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function webpSize(buf) {
  if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const format = buf.toString("ascii", 12, 16);
  if (format === "VP8X") {
    return {
      width: 1 + buf.readUIntLE(24, 3),
      height: 1 + buf.readUIntLE(27, 3),
    };
  }
  if (format === "VP8 ") {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff,
    };
  }
  if (format === "VP8L") {
    const b0 = buf[21];
    const b1 = buf[22];
    const b2 = buf[23];
    const b3 = buf[24];
    return {
      width: 1 + (((b1 & 0x3f) << 8) | b0),
      height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
    };
  }
  return null;
}

function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) return null;
    while (buf[i] === 0xff) i += 1;
    const marker = buf[i];
    i += 1;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 1 >= buf.length) return null;
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) return null;
    const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (sof) {
      if (len < 7) return null;
      return { height: buf.readUInt16BE(i + 3), width: buf.readUInt16BE(i + 5) };
    }
    i += len;
  }
  return null;
}

function main() {
  const header = read("web/js/site-header.js");
  const linksMatch = header.match(/const LINKS = \[([\s\S]*?)\];/);
  if (!linksMatch || !/id:\s*"gallery"/.test(linksMatch[1]) || !linksMatch[1].includes('path: "gallery/"')) {
    fail('site-header.js LINKS must include { id: "gallery", path: "gallery/" }');
  }

  const pagePath = path.join(web, "gallery/index.html");
  if (!fs.existsSync(pagePath)) {
    fail("missing web/gallery/index.html");
  } else {
    const page = fs.readFileSync(pagePath, "utf8");
    if (!page.includes('data-page="gallery"')) fail('gallery page must set data-page="gallery"');
    if (!page.includes("../js/gallery.js")) fail("gallery page must load js/gallery.js");
  }

  const script = read("web/js/gallery.js");
  if (script.includes("replaceChildren")) fail("gallery.js must not replace the photo list");
  if (script.includes("photos.json")) fail("gallery.js must not fetch photos.json");

  let data;
  try {
    data = JSON.parse(read("web/gallery/photos.json"));
  } catch (err) {
    fail(`photos.json: ${err.message}`);
    data = null;
  }

  if (data) {
    if (!Array.isArray(data.photos)) {
      fail("photos.json photos must be an array");
    } else {
      const thumbs = new Set();
      data.photos.forEach((photo, i) => checkPhoto(photo, i, thumbs));
    }
    if (fs.existsSync(pagePath)) {
      try {
        const page = fs.readFileSync(pagePath, "utf8");
        if (renderGalleryHtml(page, data) !== page) {
          fail("gallery/index.html is stale; run node scripts/web/render-gallery-page.js");
        }
      } catch (err) {
        fail(err.message);
      }
    }
  }

  checkCustomiseHub();

  if (errors.length) {
    for (const message of errors) console.error(`gallery: ${message}`);
    process.exit(1);
  }
  console.log("gallery: ok");
}

function checkPhoto(photo, i, thumbs) {
  const where = `photos[${i}]`;
  if (!photo || typeof photo !== "object") {
    fail(`${where} must be an object`);
    return;
  }
  const src = photo.src;
  if (typeof src !== "string" || !SRC.test(src) || src.includes("..") || src.includes("\\")) {
    fail(`${where} src must be a jpeg, png, or webp under media/gallery/`);
    return;
  }
  const thumb = photo.thumb;
  if (typeof thumb !== "string" || !THUMB.test(thumb) || thumb.includes("..") || thumb.includes("\\")) {
    fail(`${where} thumb must be a jpeg under media/gallery-thumbs/`);
    return;
  }
  if (thumbs.has(thumb)) fail(`${where} thumb duplicates ${thumb}`);
  thumbs.add(thumb);
  if (typeof photo.alt !== "string" || photo.alt.trim() === "") {
    fail(`${where} alt must be a non-empty string`);
  }
  if (photo.caption != null && typeof photo.caption !== "string") {
    fail(`${where} caption must be a string`);
  }

  const file = path.join(web, src);
  if (!existsExact(file)) {
    fail(`${where} missing ${src}`);
    return;
  }
  const thumbFile = path.join(web, thumb);
  if (!existsExact(thumbFile)) {
    fail(`${where} missing ${thumb}`);
    return;
  }
  const cardError = cardWebpError(thumb);
  if (cardError) fail(`${where} ${cardError}`);

  const size = imageSize(fs.readFileSync(file));
  if (!size || size.width < 1 || size.height < 1) {
    fail(`${where} could not read image size (${src})`);
    return;
  }
  const thumbSize = imageSize(fs.readFileSync(thumbFile));
  if (!thumbSize || thumbSize.width < 1 || thumbSize.height < 1) {
    fail(`${where} could not read image size (${thumb})`);
    return;
  }
  if (Math.abs(thumbSize.width * 4 - thumbSize.height * 5) > 2) {
    fail(`${where} thumb must be 5:4 (${thumbSize.width}x${thumbSize.height})`);
  }
  if (thumbSize.width > THUMB_MAX_W || thumbSize.height > THUMB_MAX_H) {
    fail(`${where} thumb is larger than ${THUMB_MAX_W}x${THUMB_MAX_H}`);
  }
  if (thumbSize.width > size.width || thumbSize.height > size.height) {
    fail(`${where} thumb is larger than ${src}`);
  }

  checkDeclaredSize(where, photo, "width", "height", size, src);
  checkDeclaredSize(where, photo, "thumbWidth", "thumbHeight", thumbSize, thumb, true);
}

export function cardWebpError(jpegRel) {
  const webpRel = cardWebpRel(jpegRel);
  const webpFile = path.join(web, webpRel);
  if (!existsExact(webpFile)) return `missing ${webpRel}; run node scripts/web/make-card-images.js`;
  const jpegFile = path.join(web, jpegRel);
  if (fs.statSync(webpFile).size >= fs.statSync(jpegFile).size) {
    return `${webpRel} is not smaller than the JPEG`;
  }
  const size = imageSize(fs.readFileSync(webpFile));
  if (!size || size.width > CARD_MAX || size.height < 1) {
    return `${webpRel} must be at most ${CARD_MAX} px wide`;
  }
  return "";
}

function checkCustomiseHub() {
  const html = read("web/customise/index.html");
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => tag.includes("../media/customise/") && tag.includes("-960.webp"));
  if (imgs.length < 2) {
    fail("customise hub must use -960.webp card images");
    return;
  }
  imgs.forEach((tag, i) => {
    const src = tag.match(/\bsrc="([^"]+)"/);
    if (!src) {
      fail(`customise card ${i} is missing src`);
      return;
    }
    if (i === 0) {
      if (!tag.includes('fetchpriority="high"')) fail("customise first card must set fetchpriority=high");
      if (/loading="lazy"/.test(tag)) fail("customise first card must not be lazy");
    } else if (!/loading="lazy"/.test(tag)) {
      fail(`customise card ${i} must be lazy`);
    }
    const jpegRel = src[1].replace(/^\.\.\//, "").replace(/-960\.webp$/, ".jpg");
    const cardError = cardWebpError(jpegRel);
    if (cardError) fail(`customise card ${i} ${cardError}`);
  });
  const preload = html.match(/<link rel="preload" as="image" href="([^"]+)"/);
  const firstSrc = imgs[0].match(/\bsrc="([^"]+)"/);
  if (!preload || !firstSrc || preload[1] !== firstSrc[1]) {
    fail("customise preload must match the first card src");
  }
}

function checkDeclaredSize(where, photo, widthKey, heightKey, size, file, required) {
  const hasWidth = Object.prototype.hasOwnProperty.call(photo, widthKey);
  const hasHeight = Object.prototype.hasOwnProperty.call(photo, heightKey);
  if (required && (!hasWidth || !hasHeight)) {
    fail(`${where} ${widthKey} and ${heightKey} are required`);
    return;
  }
  if (hasWidth !== hasHeight) {
    fail(`${where} set both ${widthKey} and ${heightKey}, or neither`);
    return;
  }
  if (!hasWidth) return;
  if (!Number.isInteger(photo[widthKey]) || !Number.isInteger(photo[heightKey]) || photo[widthKey] < 1 || photo[heightKey] < 1) {
    fail(`${where} ${widthKey} and ${heightKey} must be positive integers`);
    return;
  }
  if (photo[widthKey] !== size.width || photo[heightKey] !== size.height) {
    fail(`${where} declares ${photo[widthKey]}x${photo[heightKey]} but ${file} is ${size.width}x${size.height}`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
