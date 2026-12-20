#!/usr/bin/env node
/**
 * Writes canonical, Open Graph, and Twitter tags into content pages.
 * The title and meta description already in each file stay the source.
 *
 * Usage: node scripts/web/render-social-meta.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const origin = "https://tinyengineer.dev";
const image = `${origin}/media/tiny-engineer-closeup.jpg`;

export const START = "<!-- social-meta:start -->";
export const END = "<!-- social-meta:end -->";

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function isRedirect(html) {
  return /http-equiv=["']refresh["']/i.test(html);
}

export function isNoindex(html) {
  return (
    /<meta\b[^>]*\bname=["']robots["'][^>]*\bnoindex/i.test(html) ||
    /<meta\b[^>]*\bcontent=["'][^"']*noindex[^"']*["'][^>]*\bname=["']robots["']/i.test(html)
  );
}

export function isContentPage(html) {
  return !isRedirect(html) && !isNoindex(html);
}

export function pageUrl(file) {
  const rel = path.relative(path.join(root, "web"), path.dirname(file));
  if (rel === "") return `${origin}/`;
  return `${origin}/${rel.split(path.sep).join("/")}/`;
}

export function walkPages() {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "index.html") out.push(full);
    }
  };
  walk(path.join(root, "web"));
  return out.sort((a, b) => a.localeCompare(b, "en"));
}

function field(html, pattern, label, group = 1) {
  const match = html.match(pattern);
  const value = match?.[group]?.replace(/\s+/g, " ").trim();
  if (!value) throw new Error(`missing ${label}`);
  return value;
}

function isWordChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

function nextAttr(html, lower, from, end, attr) {
  const needle = attr.toLowerCase();
  let i = from;
  while (i < end) {
    const at = lower.indexOf(needle, i);
    if (at < 0 || at >= end) return null;
    const eq = at + needle.length;
    if (eq + 1 < end && !isWordChar(html[at - 1]) && html[eq] === "=") {
      const quote = html[eq + 1];
      if (quote === "\"" || quote === "'") return { at, quote, valueAt: eq + 2 };
    }
    i = at + 1;
  }
  return null;
}

function lastAttr(html, lower, from, end, attr) {
  let found = null;
  let i = from;
  while (i < end) {
    const next = nextAttr(html, lower, i, end, attr);
    if (!next) return found;
    found = next;
    i = next.at + 1;
  }
  return found;
}

function metaDescription(html) {
  const lower = html.toLowerCase();
  let from = 0;
  while (from < html.length) {
    const at = lower.indexOf("<meta", from);
    if (at < 0) return null;
    from = at + 1;
    if (isWordChar(html[at + 5])) continue;
    const head = at + 5;
    const gt = html.indexOf(">", head);
    if (gt < 0) continue;
    let chosen = null;
    let nameFrom = head;
    while (nameFrom < gt) {
      const name = nextAttr(html, lower, nameFrom, gt, "name");
      if (!name) break;
      const word = "description";
      const nameEnd = name.valueAt + word.length;
      const isDescription = nameEnd < gt && lower.startsWith(word, name.valueAt) && html[nameEnd] === name.quote;
      if (isDescription) {
        const content = lastAttr(html, lower, nameEnd + 1, gt, "content");
        if (content) chosen = content;
      }
      nameFrom = name.at + 1;
    }
    if (!chosen) continue;
    const valueEnd = html.indexOf(chosen.quote, chosen.valueAt);
    if (valueEnd < 0 || html.indexOf(">", valueEnd + 1) < 0) continue;
    return html.slice(chosen.valueAt, valueEnd);
  }
  return null;
}

function block(url, title, description) {
  const lines = [
    START,
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    END,
  ];
  return lines.map((line) => `  ${line}`).join("\n");
}

export function renderSocialMeta(html, url) {
  if (!isContentPage(html)) return html;
  const title = field(html, /<title>([^<]*)<\/title>/i, "title");
  const description = (metaDescription(html) ?? "").replace(/\s+/g, " ").trim();
  if (!description) throw new Error("missing meta description");
  let next = html.replace(new RegExp(`[ \\t]*${START}[\\s\\S]*?${END}\\n?`), "");
  next = next.replace(/^[ \t]*<link\b[^>]*\brel=["']canonical["'][^>]*>\n?/gm, "");
  next = next.replace(/^[ \t]*<meta\b[^>]*\bproperty=["']og:[^"']+["'][^>]*>\n?/gm, "");
  next = next.replace(/^[ \t]*<meta\b[^>]*\bname=["']twitter:[^"']+["'][^>]*>\n?/gm, "");
  const descTag = /<meta\b[^>]*\bname=["']description["'][^>]*>/i;
  if (!descTag.test(next)) throw new Error("missing meta description tag");
  return next.replace(descTag, (tag) => `${tag}\n${block(url, title, description)}`);
}

function main() {
  for (const file of walkPages()) {
    const html = fs.readFileSync(file, "utf8");
    if (!isContentPage(html)) continue;
    const next = renderSocialMeta(html, pageUrl(file));
    if (next !== html) fs.writeFileSync(file, next);
  }
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
