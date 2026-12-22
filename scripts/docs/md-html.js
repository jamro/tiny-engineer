// SPDX-License-Identifier: MIT
// Shared markdown → HTML helpers for public API pages.
import { marked, Tokenizer } from "marked";

const GH = "https://github.com/jamro/tiny-engineer/blob/main";
const GH_TREE = "https://github.com/jamro/tiny-engineer/tree/main";

const PUNCT = /[\u2000-\u206F\u2E00-\u2E7F\\'\''!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g;

// marked.parse replaces the whole tokenizer when options.tokenizer is set, so
// start from a full Tokenizer and only disable del. GFM `del` matches a single
// `~` pair; docs use `~` for approximation (`~3.4 s`). GitHub needs `~~`.
const tokenizer = new Tokenizer();
tokenizer.del = function del() {
  return undefined;
};

/**
 * GitHub-style heading id (same rules as docs/api markdown anchors).
 * @param {string} text
 */
export function githubSlug(text) {
  return text.toLowerCase().trim().replace(PUNCT, "").replace(/\s/g, "-");
}

/**
 * @param {string} markdown
 * @param {Record<string, string>} siteApi map of relative md paths → site paths
 * @param {string} pageRel path of the authored page under docs/api/ (e.g. rest.md)
 */
export function markdownToHtml(markdown, siteApi, pageRel) {
  const renderer = new marked.Renderer();
  renderer.heading = function heading({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const id = githubSlug(plainText(text));
    return `<h${depth} id="${escAttr(id)}">${text}</h${depth}>\n`;
  };
  renderer.link = function link({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const url = rewriteHref(href || "", siteApi, pageRel);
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
  renderer.html = function html({ text }) {
    return escHtml(text);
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
    tokenizer,
    gfm: true,
    breaks: false,
  });
}

/**
 * Sticky nav + article block for a generated API page.
 * @param {{ introHtml: string, html: string, nav: { title: string, items: { id: string, label: string }[] }[] }} rendered
 * @param {{ ariaLabel: string }} opts
 */
export function renderApiDocBlock(rendered, opts) {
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
  return `      <div class="faq-body api-layout">
        <section class="api-doc api-quick-start" aria-labelledby="quick-start">
${indent(rendered.introHtml.trim(), 10)}
        </section>
        <details class="faq-nav api-toc">
          <summary>On this page</summary>
          <nav aria-label="${escAttr(opts.ariaLabel)}">
            <ul class="faq-nav-groups">
${indent(groups, 2)}
            </ul>
          </nav>
        </details>
        <article class="api-doc api-reference">
${indent(rendered.html.trim(), 10)}
        </article>
      </div>`;
}

/**
 * @param {{
 *   sections: { title?: string, links: { id: string, label: string }[] }[],
 *   tails: { title: string }[],
 * }} doc
 * @param {string} [referenceTitle]
 */
export function navGroupsFromDoc(doc, referenceTitle = "Reference") {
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
      title: referenceTitle,
      items: doc.tails.map((tail) => ({
        id: githubSlug(tail.title),
        label: tail.title,
      })),
    });
  }
  return groups;
}

export function stripLeadingH1(markdown) {
  return markdown.replace(/^#\s+[^\n]+\n+/, "");
}

export function escHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function escAttr(value) {
  return escHtml(value).replaceAll("`", "&#96;");
}

/** Indent HTML source lines, but never touch text inside `<pre>` (whitespace is significant). */
export function indent(text, spaces) {
  const pad = " ".repeat(spaces);
  let inPre = false;
  return text
    .split("\n")
    .map((line) => {
      const opens = (line.match(/<pre\b/gi) || []).length;
      const closes = (line.match(/<\/pre>/gi) || []).length;
      let out = line;
      if (!inPre && line) out = pad + line;
      inPre = inPre + opens - closes > 0;
      return out;
    })
    .join("\n");
}

export function plainText(html) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function rewriteHref(href, siteApi, pageRel) {
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("http://") || href.startsWith("https://")) {
    return href;
  }
  const hashIndex = href.indexOf("#");
  const path = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  if (!path) return href;

  if (Object.prototype.hasOwnProperty.call(siteApi, path)) {
    return siteApi[path] + (hash === "#" ? "" : hash);
  }

  // Fragment authored as if the page were docs/api/<pageRel>.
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
