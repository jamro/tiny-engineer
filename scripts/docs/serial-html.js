// SPDX-License-Identifier: MIT
// Render the public USB serial page body from loadSerialDoc().
import {
  markdownToHtml,
  navGroupsFromDoc,
  renderApiDocBlock,
  stripLeadingH1,
} from "./md-html.js";

const SITE_API = {
  "websocket.md": "../websocket/",
  "serial.md": "./",
  "rest.md": "../rest/",
  "cli.md": "../cli/",
  "../api.md": "../",
};

/**
 * @param {{
 *   intro: string,
 *   sections: { title?: string, links: { id: string, label: string }[], markdown: string }[],
 *   tails: { id: string, title: string, markdown: string }[],
 * }} doc
 */
export function renderSerialDocHtml(doc) {
  const introHtml = markdownToHtml(stripLeadingH1(doc.intro), SITE_API, "serial.md");
  const bodyMd =
    doc.sections.map((section) => section.markdown).join("") + doc.tails.map((tail) => tail.markdown).join("");

  const html = markdownToHtml(bodyMd, SITE_API, "serial.md");
  const nav = navGroupsFromDoc(doc);
  return { introHtml, html, nav };
}

/**
 * @param {{ introHtml: string, html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 */
export function renderSerialDocBlock(rendered) {
  return renderApiDocBlock(rendered, {
    ariaLabel: "USB serial sections",
  });
}
