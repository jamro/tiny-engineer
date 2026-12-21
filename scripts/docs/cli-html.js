// SPDX-License-Identifier: MIT
// Render the public CLI page body from loadCliDoc().
import {
  markdownToHtml,
  navGroupsFromDoc,
  renderApiDocBlock,
  stripLeadingH1,
} from "./md-html.js";

const SITE_API = {
  "websocket.md": "../websocket/",
  "serial.md": "../serial/",
  "rest.md": "../rest/",
  "cli.md": "./",
  "../api.md": "../",
};

/**
 * @param {{
 *   intro: string,
 *   sections: { title?: string, links: { id: string, label: string }[], markdown: string }[],
 *   tails: { id: string, title: string, markdown: string }[],
 * }} doc
 */
export function renderCliDocHtml(doc) {
  const introMd = stripLeadingH1(doc.intro);
  const bodyMd =
    introMd + doc.sections.map((section) => section.markdown).join("") + doc.tails.map((tail) => tail.markdown).join("");

  const html = markdownToHtml(bodyMd, SITE_API, "cli.md");
  const nav = navGroupsFromDoc(doc);
  return { html, nav };
}

/**
 * @param {{ html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 */
export function renderCliDocBlock(rendered) {
  return renderApiDocBlock(rendered, {
    ariaLabel: "CLI sections",
    articleClass: "api-doc",
  });
}
