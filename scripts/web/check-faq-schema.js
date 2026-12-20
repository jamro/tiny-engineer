#!/usr/bin/env node
/**
 * Fails when the FAQ JSON-LD drifts from the visible questions, a question
 * has no id, two questions share an id, or an article heading is skipped.
 * Does not write files.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderFaqSchema } from "./render-faq-schema.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const faqFile = path.join(root, "web/docs/faq/index.html");
const errors = [];

function fail(message) {
  errors.push(message);
}

try {
  const html = fs.readFileSync(faqFile, "utf8");
  if (renderFaqSchema(html) !== html) {
    fail("web/docs/faq/index.html is stale; run node scripts/web/render-faq-schema.js");
  }
} catch (err) {
  fail(err.message);
}

if (errors.length) {
  for (const message of errors) console.error(`faq-schema: ${message}`);
  process.exit(1);
}

console.log("faq-schema: ok");
