// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadCliDoc, parseFlagRows, renderCliMarkdown } from "./cli-doc.js";
import { renderCliDocHtml } from "./cli-html.js";

test("flag rows include wrapped descriptions but not examples or bare flags", () => {
  const help = [
    "Options:",
    "  --transport <http|serial>",
    "                          Pick a transport",
    "                          (default: http).",
    "  --global                Write user hooks.",
    "                          Not available for all IDEs.",
    "  --help                  Show help.",
    "  --undocumented",
    "",
    "Examples:",
    "  tiny-engineer anim typing --transport serial",
  ].join("\n");
  assert.deepEqual(parseFlagRows(help), [
    ["--transport <http|serial>", "Pick a transport (default: http)."],
    ["--global", "Write user hooks. Not available for all IDEs."],
    ["--help", "Show help."],
  ]);
});

test("Commands and Setup show the transport flag outside their web help disclosures", async () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const doc = await loadCliDoc(root);
  const { html } = renderCliDocHtml(doc);
  for (const [id, description] of [
    ["commands", "Host transport (flag &gt; TINY_ENGINEER_TRANSPORT &gt; http)"],
    ["setup", "Host transport for user config (default: http)"],
  ]) {
    const heading = `<h2 id="${id}">`;
    assert.ok(html.includes(heading));
    const section = html.split(heading)[1].split("<h2")[0];
    const disclosure = '<details class="api-cli-help">';
    assert.ok(section.includes(disclosure));
    assert.ok(section.split(disclosure)[0].includes(
      `<td><code class="mono">--transport &lt;http|serial&gt;</code></td><td>${description}</td>`,
    ));
  }
  const markdown = renderCliMarkdown(doc);
  assert.equal(markdown.match(/^\| `--transport <http\\\|serial>` \|/gm)?.length, 2);
  assert.match(markdown, /```text\nUsage: tiny-engineer <command> \[options\]/);
});
