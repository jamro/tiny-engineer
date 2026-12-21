// SPDX-License-Identifier: MIT
// Render the public WebSocket page body from loadWebsocketDoc().
import {
  markdownToHtml,
  navGroupsFromDoc,
  renderApiDocBlock,
  stripLeadingH1,
} from "./md-html.js";

const SITE_API = {
  "websocket.md": "./",
  "serial.md": "../serial/",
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
export function renderWebsocketDocHtml(doc) {
  const introMd = stripLeadingH1(doc.intro);
  const bodyMd =
    introMd + doc.sections.map((section) => section.markdown).join("") + doc.tails.map((tail) => tail.markdown).join("");

  const html = markdownToHtml(bodyMd, SITE_API, "websocket.md");
  const nav = navGroupsFromDoc(doc);
  return { html, nav };
}

/**
 * @param {{ html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 */
export function renderWebsocketDocBlock(rendered) {
  return renderApiDocBlock(rendered, {
    ariaLabel: "WebSocket sections",
    articleClass: "api-doc",
  });
}
