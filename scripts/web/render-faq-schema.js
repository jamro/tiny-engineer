#!/usr/bin/env node
/**
 * Writes FAQPage and BreadcrumbList JSON-LD into the public FAQ page.
 * Question headings and answer text already in the page stay the source.
 *
 * Usage: node scripts/web/render-faq-schema.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const faqFile = path.join(root, "web/docs/faq/index.html");
const pageUrl = "https://tinyengineer.dev/docs/faq/";

export const START = "<!-- faq-schema:start -->";
export const END = "<!-- faq-schema:end -->";

function decode(value) {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function isWordChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

function isAttrNameChar(ch) {
  return ch !== undefined && /[A-Za-z0-9_:.-]/.test(ch);
}

// ASCII only. String#toLowerCase expands U+0130, and these indexes are read on the original string.
function asciiLower(value) {
  return value.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

function blockName(html, index) {
  if (html[index] !== "<") return "";
  if (html.startsWith("pre", index + 1) && !isWordChar(html[index + 4])) return "pre";
  if (html[index + 1] === "p" && !isWordChar(html[index + 2])) return "p";
  return "";
}

function stripTags(value) {
  let out = "";
  let i = 0;
  while (i < value.length) {
    const open = value.indexOf("<", i);
    if (open < 0) return out + value.slice(i);
    const close = value.indexOf(">", open + 1);
    if (close < 0) return out + value.slice(i);
    out += value.slice(i, open);
    if (close === open + 1) out += "<>";
    i = close + 1;
  }
  return out;
}

function answerText(body) {
  const blocks = [];
  let i = 0;
  while (i < body.length) {
    const start = body.indexOf("<", i);
    if (start < 0) break;
    const name = blockName(body, start);
    if (!name) {
      i = start + 1;
      continue;
    }
    const openEnd = body.indexOf(">", start + 1 + name.length);
    if (openEnd < 0) {
      i = start + 1;
      continue;
    }
    const close = `</${name}>`;
    const closeAt = body.indexOf(close, openEnd + 1);
    if (closeAt < 0) {
      i = start + 1;
      continue;
    }
    const text = decode(stripTags(body.slice(openEnd + 1, closeAt)));
    const plain = name === "pre" ? text.trim() : text.replace(/\s+/g, " ").trim();
    if (plain) blocks.push(plain);
    i = closeAt + close.length;
  }
  return blocks.join("\n");
}

function classHasToken(tag, token) {
  const lower = asciiLower(tag);
  let from = 0;
  while (from < lower.length) {
    const at = lower.indexOf("class", from);
    if (at < 0) return false;
    const eq = at + "class".length;
    if (!isAttrNameChar(tag[at - 1]) && tag[eq] === "=") {
      const quote = tag[eq + 1];
      if (quote === "\"" || quote === "'") {
        const end = tag.indexOf(quote, eq + 2);
        if (end < 0) return false;
        return tag.slice(eq + 2, end).split(/\s+/).includes(token);
      }
    }
    from = at + "class".length;
  }
  return false;
}

function faqArticleCount(html) {
  const lower = asciiLower(html);
  const needle = "<article";
  let count = 0;
  let from = 0;
  while (from < html.length) {
    const at = lower.indexOf(needle, from);
    if (at < 0) return count;
    if (isWordChar(html[at + needle.length])) {
      from = at + needle.length;
      continue;
    }
    const gt = html.indexOf(">", at + needle.length);
    if (gt < 0) return count;
    if (classHasToken(html.slice(at + needle.length, gt), "faq-item")) count++;
    from = gt + 1;
  }
  return count;
}

export function faqQuestions(html) {
  const articles = [...html.matchAll(/<article class="faq-item">\s*<h3(?:\s+id="([^"]*)")?\s*>([^<]*)<\/h3>([\s\S]*?)<\/article>/g)];
  const found = faqArticleCount(html);
  if (found !== articles.length) {
    throw new Error(`question heading skipped: ${found} articles, ${articles.length} parsed`);
  }
  const seen = new Set();
  return articles.map((match) => {
    const id = match[1] || "";
    const name = decode(match[2]).trim();
    if (!id) throw new Error(`question missing id: ${name}`);
    if (seen.has(id)) throw new Error(`duplicate question id ${id}`);
    seen.add(id);
    const text = answerText(match[3]);
    if (!text) throw new Error(`question has no answer text: ${name}`);
    return { id, name, text };
  });
}

function schema(html) {
  const date = html.match(/<time datetime="(\d{4}-\d{2}-\d{2})">/);
  if (!date) throw new Error("missing updated time");
  const questions = faqQuestions(html);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Docs",
            item: "https://tinyengineer.dev/docs/",
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "FAQ",
            item: pageUrl,
          },
        ],
      },
      {
        "@type": "FAQPage",
        url: pageUrl,
        dateModified: date[1],
        publisher: {
          "@type": "Organization",
          name: "Tiny Engineer",
          url: "https://tinyengineer.dev/",
        },
        mainEntity: questions.map((question) => ({
          "@type": "Question",
          name: question.name,
          acceptedAnswer: {
            "@type": "Answer",
            text: question.text,
          },
        })),
      },
    ],
  };
}

function block(html) {
  const json = JSON.stringify(schema(html), null, 2)
    .replaceAll("<", "\\u003c")
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
  return [
    `  ${START}`,
    `  <script type="application/ld+json">`,
    json,
    `  </script>`,
    `  ${END}`,
  ].join("\n");
}

export function renderFaqSchema(html) {
  const next = `${block(html)}\n`;
  const marker = new RegExp(`[ \\t]*${START}[\\s\\S]*?${END}\\n?`);
  if (marker.test(html)) return html.replace(marker, () => next);
  if (!html.includes("</head>")) throw new Error("missing </head>");
  return html.replace("</head>", () => `${next}</head>`);
}

function main() {
  const html = fs.readFileSync(faqFile, "utf8");
  const rendered = renderFaqSchema(html);
  if (rendered !== html) fs.writeFileSync(faqFile, rendered);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
