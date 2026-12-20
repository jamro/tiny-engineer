#!/usr/bin/env node
/**
 * Fails when a site footer drifts from the shared markup, or when
 * site-footer.js still replaces that markup.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderSiteFooter } from "./render-site-footer.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const errors = [];

function fail(message) {
  errors.push(message);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "index.html" || entry.name === "404.html") out.push(full);
  }
  return out;
}

const script = fs.readFileSync(path.join(root, "web/js/site-footer.js"), "utf8");
if (script.includes("replaceChildren")) {
  fail("site-footer.js must not replace the footer; the HTML is the source");
}

const home = fs.readFileSync(path.join(root, "web/index.html"), "utf8");
for (const phrase of ["MIT", "CERN-OHL-S-2.0", "Name and logo reserved"]) {
  if (!home.includes(phrase)) fail(`homepage footer is missing ${phrase}`);
}

for (const file of walk(path.join(root, "web"))) {
  const html = fs.readFileSync(file, "utf8");
  if (!html.includes('class="site-footer"')) continue;
  const rel = path.relative(root, file);
  if (renderSiteFooter(html) !== html) {
    fail(`${rel} footer is stale; run node scripts/web/render-site-footer.js`);
  }
}

if (errors.length) {
  for (const message of errors) console.error(`site-footer: ${message}`);
  process.exit(1);
}

console.log("site-footer: ok");
