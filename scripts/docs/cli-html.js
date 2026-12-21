// SPDX-License-Identifier: MIT
// Render the public CLI page body from loadCliDoc().
import {
  escHtml,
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
 *   sections: { title: string, links: { id: string, label: string }[], helpText: string, flagsMarkdown: string, essayMarkdown: string }[],
 *   tails: { id: string, title: string, markdown: string }[],
 * }} doc
 */
export function renderCliDocHtml(doc) {
  const render = (markdown) => markdownToHtml(markdown, SITE_API, "cli.md");
  const introHtml = render(stripLeadingH1(doc.intro));
  const sections = doc.sections.map(({ title, helpText, flagsMarkdown, essayMarkdown }) => {
    const essay = render(essayMarkdown);
    if (!helpText) return essay;
    const help = `<details class="api-cli-help">
<summary>Show full ${escHtml(title === "Commands" ? "CLI" : title.toLowerCase())} help</summary>
<pre class="code-block"><code class="language-text">${escHtml(helpText)}</code></pre>
</details>\n`;
    return render(`## ${title}\n\n${flagsMarkdown}`) + help + essay;
  });
  const html = sections.join("") + render(doc.tails.map((tail) => tail.markdown).join(""));
  const nav = navGroupsFromDoc(doc);
  return { introHtml, html, nav };
}

/**
 * @param {{ introHtml: string, html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 */
export function renderCliDocBlock(rendered) {
  return renderApiDocBlock(rendered, {
    ariaLabel: "CLI sections",
  });
}
