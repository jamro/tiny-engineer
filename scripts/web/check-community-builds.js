#!/usr/bin/env node
/**
 * Keeps the community publish flag, hero link, Gallery highlight, redirect
 * stub, and noindex tag in step, and checks placeholder metadata.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderCommunityHtml } from "./render-community-page.js";
import { cardWebpError } from "./check-gallery.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const web = path.join(root, "web");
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

function heroHref(html) {
  const match = html.match(
    /<a\b[^>]*\bhref="([^"]*)"[^>]*>(?:(?!<\/a>)[\s\S])*?Community builds\s*<\/a>/i,
  );
  if (!match) {
    fail("homepage hero has no Community builds link");
    return "";
  }
  return match[1];
}

function hasNoindex(html) {
  return (
    /<meta\b[^>]*\bname=["']robots["'][^>]*\bcontent=["'][^"']*noindex/i.test(html) ||
    /<meta\b[^>]*\bcontent=["'][^"']*noindex[^"']*["'][^>]*\bname=["']robots["']/i.test(
      html,
    )
  );
}

function isCommunityHref(href) {
  return /^(?:\.\/)?(?:\/)?gallery\/community\/?$/.test(href);
}

const header = read("web/js/site-header.js");
const flags = [...header.matchAll(/const COMMUNITY_PUBLISHED = (true|false);/g)];
if (flags.length !== 1) {
  fail("site-header.js must declare COMMUNITY_PUBLISHED once");
}
const headerPublished = flags[0]?.[1] === "true";

const linksMatch = header.match(/const LINKS = \[([\s\S]*?)\];/);
if (!linksMatch) {
  fail("site-header.js is missing the LINKS array");
} else if (linksMatch[1].includes("community")) {
  fail("LINKS must not list Community; builds live under Gallery");
}
if (!/const GALLERY_PAGES = new Set\(\["gallery", "gallery-community"\]\)/.test(header)) {
  fail("site-header.js must highlight Gallery on gallery and gallery-community");
}

let data;
try {
  data = JSON.parse(read("web/community/builds.json"));
} catch (err) {
  fail(`builds.json: ${err.message}`);
  data = null;
}

if (data) {
  if (typeof data.published !== "boolean") fail("builds.json published must be a boolean");
  if (data.published !== headerPublished) {
    fail("builds.json published and COMMUNITY_PUBLISHED disagree");
  }

  const home = read("web/index.html");
  const gallery = read("web/gallery/community/index.html");
  const stub = read("web/community/index.html");
  const href = heroHref(home);
  const noindex = hasNoindex(gallery);
  const stubRefresh = /http-equiv=["']refresh["']/i.test(stub);
  const stubTarget = /gallery\/community/.test(stub);

  if (!stubRefresh || !hasNoindex(stub) || !stubTarget) {
    fail("web/community/index.html must be a noindex redirect to gallery/community/");
  }

  if (data.published) {
    if (!isCommunityHref(href)) fail("published gallery: hero Community builds must point at gallery/community/");
    if (href.includes("show-and-tell")) fail("published gallery: hero must not open Show and tell");
    if (noindex) fail("published gallery: remove noindex from web/gallery/community/index.html");
  } else {
    if (!href.includes("discussions/categories/show-and-tell")) {
      fail("unpublished gallery: hero Community builds must open Show and tell");
    }
    if (isCommunityHref(href)) fail("unpublished gallery: hero must not point at gallery/community/");
    if (!noindex) fail("unpublished gallery: web/gallery/community/index.html must be noindex");
  }

  try {
    if (renderCommunityHtml(gallery, data) !== gallery) {
      fail("gallery/community/index.html is stale; run node scripts/web/render-community-page.js");
    }
  } catch (err) {
    fail(err.message);
  }

  if (!Array.isArray(data.builds)) {
    fail("builds.json builds must be an array");
  } else {
    const ids = new Set();
    let previousDate = "";
    for (const build of data.builds) {
      if (!build || typeof build.id !== "string" || !/^[a-z0-9-]+$/.test(build.id)) {
        fail(`build id must be a lowercase slug, got ${JSON.stringify(build && build.id)}`);
        continue;
      }
      if (ids.has(build.id)) fail(`duplicate build id ${build.id}`);
      ids.add(build.id);
      if (typeof build.featured !== "boolean") fail(`${build.id}: featured must be a boolean`);
      const publishedAt = String(build.publishedAt || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) {
        fail(`${build.id}: publishedAt must be YYYY-MM-DD`);
      } else if (previousDate && publishedAt > previousDate) {
        fail("builds.json must be sorted by publishedAt, newest first");
      } else {
        previousDate = publishedAt;
      }
      const description = String(build.description || "").trim();
      if (description.length > 80) {
        fail(`${build.id}: description must be one short sentence (max 80 characters)`);
      }
      const cover = build.cover || {};
      if (!String(cover.alt || "").trim()) fail(`${build.id}: cover alt is empty`);
      if (!(Number(cover.width) > 0) || !(Number(cover.height) > 0)) {
        fail(`${build.id}: cover width and height must be positive`);
      }
      if (typeof cover.src === "string" && /\.jpe?g$/i.test(cover.src)) {
        const cardError = cardWebpError(cover.src);
        if (cardError) fail(`${build.id}: ${cardError}`);
      }
      const sources = [cover.src, ...(build.images || []).map((image) => image.src)];
      if (build.author && build.author.avatar) sources.push(build.author.avatar);
      for (const src of sources) {
        if (typeof src !== "string" || src === "" || src.includes("..")) {
          fail(`${build.id}: bad image path ${JSON.stringify(src)}`);
          continue;
        }
        const file = path.resolve(web, src);
        if (file !== web && !file.startsWith(web + path.sep)) {
          fail(`${build.id}: image path escapes web/: ${src}`);
          continue;
        }
        if (!existsExact(file)) fail(`${build.id}: missing ${src}`);
        if (build.placeholder && !src.endsWith(".svg")) {
          fail(`${build.id}: placeholder image must be an SVG, not a photograph (${src})`);
        }
      }
      if (build.placeholder) {
        const text = `${build.title || ""} ${build.description || ""}`;
        if (!/sample/i.test(text)) {
          fail(`${build.id}: placeholder title or description must say it is sample content`);
        }
      }
    }
  }
}

const pageScript = read("web/js/community-builds.js");
if (!pageScript.includes('mode === "page" && !preview')) {
  fail("community-builds.js must leave the static community list unless preview=1");
}
if (!pageScript.includes("-960.webp")) {
  fail("community-builds.js must use the 960 WebP for homepage cover cards");
}

if (errors.length) {
  for (const message of errors) console.error(`community-builds: ${message}`);
  process.exit(1);
}
console.log("community-builds: ok");
