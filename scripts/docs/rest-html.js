// SPDX-License-Identifier: MIT
// Render the public REST page body from loadRestDoc() (OpenAPI + fragments).
import { marked } from "marked";

const GH = "https://github.com/jamro/tiny-engineer/blob/main";
const GH_TREE = "https://github.com/jamro/tiny-engineer/tree/main";
const SITE_API = {
  "websocket.md": "../websocket/",
  "serial.md": "../serial/",
  "rest.md": "./",
  "../api.md": "../",
};
const REFERENCE_TITLE = "Reference";

const PUNCT = /[\u2000-\u206F\u2E00-\u2E7F\\'\''!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g;

/**
 * GitHub-style heading id (same rules as docs/api markdown anchors).
 * @param {string} text
 */
export function githubSlug(text) {
  return text.toLowerCase().trim().replace(PUNCT, "").replace(/\s/g, "-");
}

/**
 * @param {{
 *   intro: string,
 *   sections: { title?: string, links: { id: string, label: string }[], markdown: string }[],
 *   tails: { id: string, title: string, markdown: string }[],
 * }} doc
 */
export function renderRestDocHtml(doc) {
  const introMd = stripLeadingH1(doc.intro);
  const bodyMd =
    introMd +
    "## Endpoints\n\n" +
    doc.sections.map((section) => section.markdown).join("") +
    doc.tails.map((tail) => tail.markdown).join("");

  const html = markdownToHtml(bodyMd);
  const nav = navGroups(doc);
  return { html, nav };
}

/**
 * Full main-column markup: sticky nav + article.
 * @param {{ html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 */
export function renderRestDocBlock(rendered) {
  const groups = rendered.nav
    .map((group) => {
      const items = group.items
        .map((item) => `              <li><a href="#${escAttr(item.id)}">${escHtml(item.label)}</a></li>`)
        .join("\n");
      return `          <li>
            <p class="faq-nav-group">${escHtml(group.title)}</p>
            <ul>
${items}
            </ul>
          </li>`;
    })
    .join("\n");
  return `      <div class="faq-body">
        <nav class="faq-nav" aria-label="REST sections">
          <ul class="faq-nav-groups">
${groups}
          </ul>
        </nav>
        <article class="api-rest-doc">
${indent(rendered.html.trim(), 10)}
        </article>
      </div>`;
}

function navGroups(doc) {
  /** @type {{ title: string, items: { id: string, label: string }[] }[]} */
  const groups = [];
  for (const section of doc.sections) {
    const title = section.title || "Endpoints";
    const last = groups[groups.length - 1];
    if (last && last.title === title) {
      last.items.push(...section.links);
    } else {
      groups.push({ title, items: [...section.links] });
    }
  }
  if (doc.tails.length) {
    groups.push({
      title: REFERENCE_TITLE,
      items: doc.tails.map((tail) => ({
        id: githubSlug(tail.title),
        label: tail.title,
      })),
    });
  }
  return groups;
}

function stripLeadingH1(markdown) {
  return markdown.replace(/^#\s+[^\n]+\n+/, "");
}

function markdownToHtml(markdown) {
  const renderer = new marked.Renderer();
  renderer.heading = function heading({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const id = githubSlug(plainText(text));
    return `<h${depth} id="${escAttr(id)}">${text}</h${depth}>\n`;
  };
  renderer.link = function link({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const url = rewriteHref(href || "");
    const titleAttr = title ? ` title="${escAttr(title)}"` : "";
    const external = /^https?:\/\//.test(url);
    const rel = external ? ` target="_blank" rel="noopener noreferrer"` : "";
    return `<a href="${escAttr(url)}"${titleAttr}${rel}>${text}</a>`;
  };
  renderer.code = function code({ text, lang }) {
    const cls = lang ? ` class="language-${escAttr(lang)}"` : "";
    return `<pre class="code-block"><code${cls}>${escHtml(text)}</code></pre>\n`;
  };
  renderer.codespan = function codespan({ text }) {
    return `<code class="mono">${escHtml(text)}</code>`;
  };
  renderer.table = function table(token) {
    const header = token.header.map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`).join("");
    const body = token.rows
      .map((row) => `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join("")}</tr>`)
      .join("\n");
    return `<div class="table-scroll"><table class="data-table">\n<thead><tr>${header}</tr></thead>\n<tbody>\n${body}\n</tbody>\n</table></div>\n`;
  };

  return marked.parse(markdown, {
    renderer,
    gfm: true,
    breaks: false,
  });
}

function rewriteHref(href) {
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("http://") || href.startsWith("https://")) {
    return href;
  }
  const hashIndex = href.indexOf("#");
  const path = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  if (!path) return href;

  if (Object.prototype.hasOwnProperty.call(SITE_API, path)) {
    return SITE_API[path] + (hash === "#" ? "" : hash);
  }

  // Fragment authored as if the page were docs/api/rest.md.
  const fromApi = path.replace(/^\.\//, "");
  let repoPath;
  if (fromApi.startsWith("../../")) {
    repoPath = fromApi.slice(6);
  } else if (fromApi.startsWith("../")) {
    repoPath = `docs/${fromApi.slice(3)}`;
  } else {
    repoPath = `docs/api/${fromApi}`;
  }
  repoPath = repoPath.replace(/\/+/g, "/");
  const base = repoPath.endsWith("/") ? GH_TREE : GH;
  return `${base}/${repoPath}${hash}`;
}

function plainText(html) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function escHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escAttr(value) {
  return escHtml(value).replaceAll("`", "&#96;");
}

function indent(text, spaces) {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line ? pad + line : line))
    .join("\n");
}
