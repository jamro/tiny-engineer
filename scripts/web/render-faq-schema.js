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

function answerText(body) {
  const blocks = [...body.matchAll(/<(p|pre)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => {
    const text = decode(match[2].replace(/<[^>]+>/g, ""));
    if (match[1] === "pre") return text.replace(/\s+$/, "").replace(/^\s+/, "");
    return text.replace(/\s+/g, " ").trim();
  }).filter(Boolean);
  return blocks.join("\n");
}

export function faqQuestions(html) {
  const articles = [...html.matchAll(/<article class="faq-item">\s*<h3(?:\s+id="([^"]*)")?\s*>([^<]*)<\/h3>([\s\S]*?)<\/article>/g)];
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
  const next = block(html);
  const marker = new RegExp(`[ \\t]*${START}[\\s\\S]*?${END}\\n?`);
  if (marker.test(html)) return html.replace(marker, `${next}\n`);
  if (!html.includes("</head>")) throw new Error("missing </head>");
  return html.replace("</head>", `${next}\n</head>`);
}

function main() {
  const html = fs.readFileSync(faqFile, "utf8");
  const rendered = renderFaqSchema(html);
  if (rendered !== html) fs.writeFileSync(faqFile, rendered);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
