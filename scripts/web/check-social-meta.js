#!/usr/bin/env node
/**
 * Fails when canonical / Open Graph / Twitter tags drift from the page title
 * and meta description. Does not write files.
 */
import fs from "node:fs";
import {
  END,
  START,
  isContentPage,
  pageUrl,
  renderSocialMeta,
  walkPages,
} from "./render-social-meta.js";

const errors = [];

function fail(message) {
  errors.push(message);
}

for (const file of walkPages()) {
  const html = fs.readFileSync(file, "utf8");
  const rel = file.split("/web/")[1] || file;
  if (!isContentPage(html)) {
    if (html.includes(START) || html.includes(END)) {
      fail(`${rel} is not a content page and must not contain social meta`);
    }
    continue;
  }
  try {
    if (renderSocialMeta(html, pageUrl(file)) !== html) {
      fail(`${rel} is stale; run node scripts/web/render-social-meta.js`);
    }
  } catch (err) {
    fail(`${rel}: ${err.message}`);
  }
}

if (errors.length) {
  for (const message of errors) console.error(`social-meta: ${message}`);
  process.exit(1);
}

console.log("social-meta: ok");
