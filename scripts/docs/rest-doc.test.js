// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { markdownToHtml } from "./md-html.js";
import { loadRestDoc, renderRestMarkdown } from "./rest-doc.js";

test("PUT /settings/actions expands Action row fields from items.$ref", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const markdown = renderRestMarkdown(loadRestDoc(root));
  const heading = "### `PUT /settings/actions`";
  const start = markdown.indexOf(heading);
  assert.ok(start >= 0, "missing PUT /settings/actions");
  const section = markdown.slice(start).split("\n### `")[0];
  for (const field of ["`actions[].on`", "`actions[].do`", "`actions[].sound`", "`actions[].anim`"]) {
    assert.ok(section.includes(field), `missing ${field}`);
  }
});

test("Settings eyes_style description lists every EyesStyle id", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const spec = parse(fs.readFileSync(path.join(root, "docs/api/openapi.yaml"), "utf8"));
  const ids = spec.components.schemas.EyesStyle.enum;
  const description = spec.components.schemas.Settings.properties.eyes_style.description;
  assert.ok(Array.isArray(ids) && ids.length > 0, "EyesStyle enum");
  assert.equal(typeof description, "string");
  for (const id of ids) {
    assert.ok(description.includes(`\`${id}\``), `GET eyes_style description missing ${id}`);
  }
});

test("approximation tildes stay text instead of strikethrough", () => {
  const html = markdownToHtml(
    "dead.wav (~3.4 s) then squeeze (~300 ms)",
    {},
    "rest.md",
  );
  assert.equal(html.includes("<del>"), false);
  assert.ok(html.includes("~3.4 s"));
  assert.ok(html.includes("~300 ms"));
});
