#!/usr/bin/env node
/**
 * Fails when robots.txt blocks a path or sitemap.xml drifts from public pages.
 * Content pages are web/** /index.html without a meta refresh and without noindex.
 * A redirect stub must carry noindex and must stay out of the sitemap.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const origin = "https://tinyengineer.dev";
const errors = [];

function fail(message) {
  errors.push(message);
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "index.html") out.push(full);
  }
  return out;
}

function pageUrl(file) {
  const rel = path.relative(path.join(root, "web"), path.dirname(file));
  if (rel === "") return `${origin}/`;
  return `${origin}/${rel.split(path.sep).join("/")}/`;
}

const robots = read("web/robots.txt");
const hasDisallow = robots.split("\n").some((line) => /^[ \t]*disallow[ \t]*:/i.test(line));
if (hasDisallow) {
  fail("robots.txt must not contain Disallow");
}
if (!robots.includes(`Sitemap: ${origin}/sitemap.xml`)) {
  fail(`robots.txt must point at ${origin}/sitemap.xml`);
}

const missingPage = path.join(root, "web/404.html");
if (!fs.existsSync(missingPage)) {
  fail("web/404.html is missing");
} else {
  const missingHtml = fs.readFileSync(missingPage, "utf8");
  const missingNoindex = /<meta\b[^>]*\bname=["']robots["'][^>]*\bnoindex/i.test(missingHtml)
    || /<meta\b[^>]*\bcontent=["'][^"']*noindex[^"']*["'][^>]*\bname=["']robots["']/i.test(missingHtml);
  if (!missingNoindex) fail("web/404.html must be noindex");
  if (/rel=["']canonical["']/i.test(missingHtml)) fail("web/404.html must not set a canonical");
}

const sitemap = read("web/sitemap.xml");
const locs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1].trim());
const listed = new Set(locs);
if (locs.some((loc) => loc.includes("404"))) fail("sitemap must not list the 404 page");

const expected = new Set();
for (const file of walk(path.join(root, "web"))) {
  const html = fs.readFileSync(file, "utf8");
  const refresh = /http-equiv=["']refresh["']/i.test(html);
  const noindex = /<meta\b[^>]*\bname=["']robots["'][^>]*\bnoindex/i.test(html)
    || /<meta\b[^>]*\bcontent=["'][^"']*noindex[^"']*["'][^>]*\bname=["']robots["']/i.test(html);
  if (refresh && !noindex) {
    fail(`${pageUrl(file)} is a redirect stub and must be noindex`);
  }
  if (refresh || noindex) continue;
  expected.add(pageUrl(file));
}

for (const loc of locs) {
  if (!loc.startsWith(`${origin}/`)) {
    fail(`sitemap loc is not on ${origin}: ${loc}`);
  }
  if (!expected.has(loc)) {
    fail(`sitemap lists ${loc}, which is not a content page`);
  }
}

for (const loc of expected) {
  if (!listed.has(loc)) fail(`sitemap is missing ${loc}`);
}

if (locs.length !== listed.size) {
  fail("sitemap.xml repeats a loc");
}

if (errors.length) {
  for (const message of errors) console.error(`sitemap: ${message}`);
  process.exit(1);
}

console.log("sitemap: ok");
