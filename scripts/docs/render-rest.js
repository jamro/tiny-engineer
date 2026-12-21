// SPDX-License-Identifier: MIT
// Write docs/api/rest.md from docs/api/rest/ and docs/api/openapi.yaml.
// `node scripts/docs/render-rest.js --check` fails when the committed page is stale.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRestDoc, renderRestMarkdown } from "./rest-doc.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outRel = "docs/api/rest.md";
const check = process.argv.includes("--check");

let rendered;
try {
  rendered = renderRestMarkdown(loadRestDoc(root));
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const out = path.join(root, outRel);
if (check) {
  const actual = fs.existsSync(out) ? fs.readFileSync(out, "utf8").replace(/\r\n/g, "\n") : "";
  if (actual !== rendered) {
    console.error(`${outRel} is stale. Run: node scripts/docs/render-rest.js`);
    const got = actual.split("\n");
    const want = rendered.split("\n");
    const lines = Math.max(got.length, want.length);
    for (let i = 0; i < lines; i++) {
      if (got[i] !== want[i]) {
        console.error(`first difference at line ${i + 1}`);
        console.error(`  docs: ${JSON.stringify(got[i] ?? "<eof>")}`);
        console.error(`  render: ${JSON.stringify(want[i] ?? "<eof>")}`);
        break;
      }
    }
    process.exit(1);
  }
} else {
  fs.writeFileSync(out, rendered);
}
