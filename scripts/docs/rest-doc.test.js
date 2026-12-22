// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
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
