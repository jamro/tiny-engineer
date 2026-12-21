// SPDX-License-Identifier: MIT
// Render the public REST page body from loadRestDoc() (OpenAPI + fragments).
import {
  githubSlug,
  markdownToHtml,
  navGroupsFromDoc,
  renderApiDocBlock,
  stripLeadingH1,
} from "./md-html.js";

const SITE_API = {
  "websocket.md": "../websocket/",
  "serial.md": "../serial/",
  "rest.md": "./",
  "cli.md": "../cli/",
  "../api.md": "../",
};

export { githubSlug };

/**
 * @param {{
 *   intro: string,
 *   sections: { title?: string, links: { id: string, label: string }[], markdown: string }[],
 *   tails: { id: string, title: string, markdown: string }[],
 * }} doc
 */
export function renderRestDocHtml(doc) {
  const introHtml = markdownToHtml(stripLeadingH1(doc.intro), SITE_API, "rest.md");
  const bodyMd =
    "## Endpoints\n\n" +
    doc.sections.map((section) => section.markdown).join("") +
    doc.tails.map((tail) => tail.markdown).join("");

  const html = markdownToHtml(bodyMd, SITE_API, "rest.md");
  const nav = navGroupsFromDoc(doc);
  return { introHtml, html, nav };
}

/**
 * @param {{ introHtml: string, html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 */
export function renderRestDocBlock(rendered) {
  return renderApiDocBlock(rendered, {
    ariaLabel: "REST sections",
  });
}
