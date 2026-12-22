// SPDX-License-Identifier: MIT
// Write REST, WebSocket, USB serial, and CLI API docs (markdown + public HTML) from
// OpenAPI / AsyncAPI / protocol.yml / CLI help modules and prose fragments.
// `node scripts/docs/render-api.js --check` fails when a committed page is stale.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRestDoc, renderRestMarkdown } from "./rest-doc.js";
import { renderRestDocBlock, renderRestDocHtml } from "./rest-html.js";
import { loadWebsocketDoc, renderWebsocketMarkdown } from "./websocket-doc.js";
import { renderWebsocketDocBlock, renderWebsocketDocHtml } from "./websocket-html.js";
import { loadSerialDoc, renderSerialMarkdown } from "./serial-doc.js";
import { renderSerialDocBlock, renderSerialDocHtml } from "./serial-html.js";
import { loadCliDoc, renderCliMarkdown } from "./cli-doc.js";
import { renderCliDocBlock, renderCliDocHtml } from "./cli-html.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const check = process.argv.includes("--check");

const targets = [
  {
    label: "REST",
    mdRel: "docs/api/rest.md",
    htmlRel: "web/docs/api/rest/index.html",
    start: "<!-- rest-doc:start -->",
    end: "<!-- rest-doc:end -->",
    load: loadRestDoc,
    renderMd: renderRestMarkdown,
    renderHtml: (doc) => renderRestDocBlock(renderRestDocHtml(doc)),
  },
  {
    label: "WebSocket",
    mdRel: "docs/api/websocket.md",
    htmlRel: "web/docs/api/websocket/index.html",
    start: "<!-- websocket-doc:start -->",
    end: "<!-- websocket-doc:end -->",
    load: loadWebsocketDoc,
    renderMd: renderWebsocketMarkdown,
    renderHtml: (doc) => renderWebsocketDocBlock(renderWebsocketDocHtml(doc)),
  },
  {
    label: "Serial",
    mdRel: "docs/api/serial.md",
    htmlRel: "web/docs/api/serial/index.html",
    start: "<!-- serial-doc:start -->",
    end: "<!-- serial-doc:end -->",
    load: loadSerialDoc,
    renderMd: renderSerialMarkdown,
    renderHtml: (doc) => renderSerialDocBlock(renderSerialDocHtml(doc)),
  },
  {
    label: "CLI",
    mdRel: "docs/api/cli.md",
    htmlRel: "web/docs/api/cli/index.html",
    start: "<!-- cli-doc:start -->",
    end: "<!-- cli-doc:end -->",
    load: loadCliDoc,
    renderMd: renderCliMarkdown,
    renderHtml: (doc) => renderCliDocBlock(renderCliDocHtml(doc)),
  },
];

function injectHtml(page, start, end, block, htmlRel) {
  if (!page.includes(start) || !page.includes(end)) {
    throw new Error(`${htmlRel} is missing ${start} / ${end} markers`);
  }
  return page.replace(new RegExp(`${start}[\\s\\S]*?${end}`), () => `${start}\n${block}\n      ${end}`);
}

function firstDiff(label, actual, expected) {
  const got = actual.split("\n");
  const want = expected.split("\n");
  const lines = Math.max(got.length, want.length);
  for (let i = 0; i < lines; i++) {
    if (got[i] !== want[i]) {
      console.error(`${label} is stale. Run: node scripts/docs/render-api.js`);
      console.error(`first difference at line ${i + 1}`);
      console.error(`  docs: ${JSON.stringify(got[i] ?? "<eof>")}`);
      console.error(`  render: ${JSON.stringify(want[i] ?? "<eof>")}`);
      return true;
    }
  }
  return false;
}

async function renderTarget(target) {
  const doc = await target.load(root);
  const mdRendered = target.renderMd(doc);
  const htmlBlock = target.renderHtml(doc);
  return { mdRendered, htmlBlock };
}

let failed = false;

for (const target of targets) {
  let rendered;
  try {
    rendered = await renderTarget(target);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }

  const mdOut = path.join(root, target.mdRel);
  const htmlOut = path.join(root, target.htmlRel);

  if (check) {
    const mdActual = fs.existsSync(mdOut) ? fs.readFileSync(mdOut, "utf8").replace(/\r\n/g, "\n") : "";
    if (mdActual !== rendered.mdRendered) {
      firstDiff(target.mdRel, mdActual, rendered.mdRendered);
      failed = true;
    }

    const htmlActual = fs.existsSync(htmlOut) ? fs.readFileSync(htmlOut, "utf8").replace(/\r\n/g, "\n") : "";
    let htmlExpected;
    try {
      htmlExpected = injectHtml(htmlActual, target.start, target.end, rendered.htmlBlock, target.htmlRel);
    } catch (err) {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    }
    if (htmlActual !== htmlExpected) {
      firstDiff(target.htmlRel, htmlActual, htmlExpected);
      failed = true;
    }
  } else {
    fs.writeFileSync(mdOut, rendered.mdRendered);
    const page = fs.readFileSync(htmlOut, "utf8");
    const next = injectHtml(page, target.start, target.end, rendered.htmlBlock, target.htmlRel);
    if (next !== page) fs.writeFileSync(htmlOut, next);
  }
}

if (check && failed) process.exit(1);
