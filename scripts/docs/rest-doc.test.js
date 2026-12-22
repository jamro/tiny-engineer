// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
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
