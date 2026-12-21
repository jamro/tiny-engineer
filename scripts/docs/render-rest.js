// SPDX-License-Identifier: MIT
// Write docs/api/rest.md and the public REST page from docs/api/rest/ + openapi.yaml.
// `node scripts/docs/render-rest.js --check` fails when a committed page is stale.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRestDoc, renderRestMarkdown } from "./rest-doc.js";
import { renderRestDocBlock, renderRestDocHtml } from "./rest-html.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const mdRel = "docs/api/rest.md";
const htmlRel = "web/docs/api/rest/index.html";
const START = "<!-- rest-doc:start -->";
const END = "<!-- rest-doc:end -->";
const check = process.argv.includes("--check");

let doc;
try {
  doc = loadRestDoc(root);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const mdRendered = renderRestMarkdown(doc);
const htmlBlock = `${START}\n${renderRestDocBlock(renderRestDocHtml(doc))}\n      ${END}`;

const mdOut = path.join(root, mdRel);
const htmlOut = path.join(root, htmlRel);

function injectHtml(page) {
  if (!page.includes(START) || !page.includes(END)) {
    throw new Error(`${htmlRel} is missing ${START} / ${END} markers`);
  }
  return page.replace(new RegExp(`${START}[\\s\\S]*?${END}`), () => htmlBlock);
}

function firstDiff(label, actual, expected) {
  const got = actual.split("\n");
  const want = expected.split("\n");
  const lines = Math.max(got.length, want.length);
  for (let i = 0; i < lines; i++) {
    if (got[i] !== want[i]) {
      console.error(`${label} is stale. Run: node scripts/docs/render-rest.js`);
      console.error(`first difference at line ${i + 1}`);
      console.error(`  docs: ${JSON.stringify(got[i] ?? "<eof>")}`);
      console.error(`  render: ${JSON.stringify(want[i] ?? "<eof>")}`);
      return true;
    }
  }
  return false;
}

if (check) {
  let failed = false;
  const mdActual = fs.existsSync(mdOut) ? fs.readFileSync(mdOut, "utf8").replace(/\r\n/g, "\n") : "";
  if (mdActual !== mdRendered) {
    firstDiff(mdRel, mdActual, mdRendered);
    failed = true;
  }

  const htmlActual = fs.existsSync(htmlOut) ? fs.readFileSync(htmlOut, "utf8").replace(/\r\n/g, "\n") : "";
  let htmlExpected;
  try {
    htmlExpected = injectHtml(htmlActual);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
  if (htmlActual !== htmlExpected) {
    firstDiff(htmlRel, htmlActual, htmlExpected);
    failed = true;
  }

  if (failed) process.exit(1);
} else {
  fs.writeFileSync(mdOut, mdRendered);
  const page = fs.readFileSync(htmlOut, "utf8");
  const next = injectHtml(page);
  if (next !== page) fs.writeFileSync(htmlOut, next);
}
