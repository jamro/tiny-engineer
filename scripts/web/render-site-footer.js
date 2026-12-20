#!/usr/bin/env node
/**
 * Writes the shared footer into every <footer class="site-footer">.
 * site-footer.js only marks the current Privacy link.
 *
 * Usage: node scripts/web/render-site-footer.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const TAGLINE = "Built because software engineers apparently needed another coworker.";
const SOFTWARE = "https://github.com/jamro/tiny-engineer/blob/main/LICENSE";
const HARDWARE = "https://github.com/jamro/tiny-engineer/blob/main/LICENSING.md";

function attr(attrs, name) {
  const match = attrs.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match ? match[1] : "";
}

function footerInner(attrs, pad) {
  const page = attr(attrs, "data-page");
  const rootPrefix = attr(attrs, "data-root") || "./";
  const current = page === "privacy" ? ' aria-current="page"' : "";
  const inner = pad + "  ";
  return [
    `${inner}<p class="footer-tagline">${TAGLINE}</p>`,
    `${inner}<div class="footer-bar">`,
    `${inner}  <ul class="footer-licenses">`,
    `${inner}    <li><span>Software</span><a href="${SOFTWARE}">MIT</a></li>`,
    `${inner}    <li><span>Hardware</span><a href="${HARDWARE}">CERN-OHL-S-2.0</a></li>`,
    `${inner}    <li>Name and logo reserved</li>`,
    `${inner}  </ul>`,
    `${inner}  <a class="footer-privacy" href="${rootPrefix}privacy/"${current}>Privacy</a>`,
    `${inner}</div>`,
  ].join("\n");
}

export function renderSiteFooter(html) {
  return html.replace(
    /^([ \t]*)<footer\b([^>]*\bclass="site-footer"[^>]*)>[\s\S]*?<\/footer>/gm,
    (full, pad, attrs) => `${pad}<footer${attrs}>\n${footerInner(attrs, pad)}\n${pad}</footer>`,
  );
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === "index.html" || entry.name === "404.html") out.push(full);
  }
  return out;
}

function main() {
  for (const file of walk(path.join(root, "web"))) {
    const html = fs.readFileSync(file, "utf8");
    if (!html.includes('class="site-footer"')) continue;
    const next = renderSiteFooter(html);
    if (next !== html) fs.writeFileSync(file, next);
  }
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
