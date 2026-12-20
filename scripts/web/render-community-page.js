#!/usr/bin/env node
/**
 * Writes the published community builds into web/community/index.html.
 * builds.json stays the source. The page script still replaces the list after load.
 *
 * Usage: node scripts/web/render-community-page.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pagePath = path.join(root, "web/community/index.html");
const dataPath = path.join(root, "web/community/builds.json");

export const START = "<!-- community-builds:start -->";
export const END = "<!-- community-builds:end -->";

const SHOW =
  "https://github.com/jamro/tiny-engineer/discussions/categories/show-and-tell";
const PAGE_LEDE = "A few builds chosen from Show and tell.";
const QUIET = "Community builds are not listed yet.";

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function asset(src) {
  if (/^https?:\/\//.test(src)) return src;
  return `../${String(src).replace(/^\//, "")}`;
}

function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function icon(id) {
  return `<svg class="icon" aria-hidden="true"><use href="../media/icons.svg#${id}"></use></svg>`;
}

export function visibleBuilds(data) {
  if (!data || data.published !== true || !Array.isArray(data.builds)) return [];
  return data.builds.filter((build) => build && build.placeholder !== true);
}

function promptTile() {
  return `        <li class="community-card community-card-cta">
          <div class="community-card-cta-lead">
            <h2 class="community-card-cta-title">Add your build</h2>
            <p class="community-card-cta-lede">Post a photo in Show and tell, or start from the guide.</p>
          </div>
          <div class="cta-row">
            <a class="btn btn-primary" href="${SHOW}" target="_blank" rel="noopener noreferrer" data-umami-event="community-share" data-umami-event-source="community">${icon("i-users")}Share your build</a>
            <a class="community-card-cta-link" href="../build/" target="_blank" rel="noopener noreferrer" data-umami-event="community-build-guide">${icon("i-wrench")}Build one</a>
          </div>
        </li>`;
}

function card(build, index) {
  const cover = build.cover || {};
  const width = Number(cover.width) > 0 ? Number(cover.width) : 1200;
  const height = Number(cover.height) > 0 ? Number(cover.height) : 960;
  const lazy = index > 0 ? ' loading="lazy"' : "";
  const lines = [
    `        <li class="community-card" id="${esc(build.id)}">`,
    `          <div class="community-card-media">`,
    `            <img alt="${esc(text(cover.alt))}" width="${width}" height="${height}" decoding="async"${lazy} src="${esc(asset(cover.src || ""))}">`,
    `          </div>`,
    `          <div class="community-card-body">`,
    `            <h2 class="community-card-title">${esc(text(build.title))}</h2>`,
  ];
  const description = text(build.description);
  if (description) lines.push(`            <p class="community-card-desc">${esc(description)}</p>`);

  const meta = [];
  const username = build.author && text(build.author.username);
  if (username) {
    const profile = text(build.author.profileUrl);
    const name = profile
      ? `<a href="${esc(profile)}" target="_blank" rel="noopener noreferrer" data-umami-event="community-author" data-umami-event-id="${esc(build.id)}">${esc(username)}</a>`
      : `<span>${esc(username)}</span>`;
    const avatarSrc = build.author.avatar ? text(build.author.avatar) : "";
    const avatar = avatarSrc
      ? `<img class="community-avatar" src="${esc(asset(avatarSrc))}" alt="" width="64" height="64">`
      : "";
    meta.push(
      `            <p class="community-byline"><span class="community-byline-label">${icon("i-users")}Built by</span>${avatar}${name}</p>`,
    );
  }
  const date = formatDate(build.publishedAt);
  if (date) {
    meta.push(`            <p class="community-date mono">${icon("i-calendar")}${esc(date)}</p>`);
  }
  const discussion = text(build.discussionUrl);
  if (discussion) {
    meta.push(
      `            <p class="community-links"><a href="${esc(discussion)}" target="_blank" rel="noopener noreferrer" data-umami-event="community-build" data-umami-event-id="${esc(build.id)}">${icon("i-external")}Original post</a></p>`,
    );
  }
  if (meta.length) {
    lines.push(`            <div class="community-card-meta">`);
    lines.push(...meta);
    lines.push(`            </div>`);
  }
  lines.push(`          </div>`, `        </li>`);
  return lines.join("\n");
}

function renderRegion(data) {
  const builds = visibleBuilds(data);
  const cards = builds.map((build, index) => card(build, index)).join("\n");
  return `${START}
        <ul class="community-grid" aria-label="Community builds">
${promptTile()}
${cards}
        </ul>
        ${END}`;
}

export function renderCommunityHtml(html, data) {
  if (!html.includes(START) || !html.includes(END)) {
    throw new Error("community/index.html is missing community-builds markers");
  }
  const lede = visibleBuilds(data).length ? PAGE_LEDE : QUIET;
  const withLede = html.replace(
    /(<p class="lede" id="community-lede">)[^<]*(<\/p>)/,
    `$1${esc(lede)}$2`,
  );
  if (withLede === html && !html.includes(`>${lede}<`) && !html.includes(`>${esc(lede)}<`)) {
    throw new Error("community/index.html is missing #community-lede");
  }
  const region = renderRegion(data);
  return withLede.replace(new RegExp(`${START}[\\s\\S]*?${END}`), region);
}

function main() {
  const html = fs.readFileSync(pagePath, "utf8");
  const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  const next = renderCommunityHtml(html, data);
  if (next !== html) fs.writeFileSync(pagePath, next);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
