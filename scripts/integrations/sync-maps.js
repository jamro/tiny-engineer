// SPDX-License-Identifier: MIT
// Copy the CLI integration maps into the deprecated standalone packages.
// Edit packages/tiny-engineer-cli/src/integrations/<id>/map.js, then run this.
// `node scripts/integrations/sync-maps.js --check` fails when a copy is stale.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const copies = [
  [
    "packages/tiny-engineer-cli/src/integrations/cursor/map.js",
    "packages/tiny-engineer-cursor/src/map.js",
  ],
  [
    "packages/tiny-engineer-cli/src/integrations/claude-code/map.js",
    "packages/tiny-engineer-claude-code/src/map.js",
  ],
  [
    "packages/tiny-engineer-cli/src/integrations/antigravity/map.js",
    "packages/tiny-engineer-antigravity/src/map.js",
  ],
];

function synced(sourceRel, body) {
  const header = `// Synced from ${sourceRel} by scripts/integrations/sync-maps.js. Do not edit by hand.\n`;
  return header + (body.endsWith("\n") ? body : `${body}\n`);
}

const check = process.argv.includes("--check");
const stale = [];

for (const [sourceRel, destRel] of copies) {
  const body = fs.readFileSync(path.join(root, sourceRel), "utf8");
  const expected = synced(sourceRel, body);
  const dest = path.join(root, destRel);
  if (check) {
    const actual = fs.existsSync(dest) ? fs.readFileSync(dest, "utf8") : "";
    if (actual !== expected) stale.push(destRel);
  } else {
    fs.writeFileSync(dest, expected);
  }
}

if (stale.length > 0) {
  console.error(`Integration map copies are stale:\n${stale.map((file) => `  ${file}`).join("\n")}`);
  console.error("Run: node scripts/integrations/sync-maps.js");
  process.exit(1);
}

console.log(`${check ? "Verified" : "Synced"} ${copies.length} integration maps.`);
