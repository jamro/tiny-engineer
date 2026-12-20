#!/usr/bin/env node
/**
 * Fails when web/build/shop/index.html drifts from cart.json.
 * Does not write files. The page is not rendered from the JSON.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const errors = [];

function fail(message) {
  errors.push(message);
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

let cart;
try {
  cart = JSON.parse(read("web/build/shop/cart.json"));
} catch (err) {
  fail(`cart.json: ${err.message}`);
}

const html = read("web/build/shop/index.html");

function itemBlock(id) {
  const token = `data-item-id="${id}"`;
  const start = html.indexOf(token);
  if (start < 0) return "";
  const next = html.indexOf("data-item-id=", start + token.length);
  return html.slice(start, next < 0 ? html.length : next);
}

function optionTag(id) {
  const match = html.match(new RegExp(`<option\\b[^>]*\\bvalue="${id}"[^>]*>`));
  return match ? match[0] : "";
}

if (cart) {
  if (!html.includes(cart.board?.title || "")) {
    fail(`shop HTML is missing the board title ${JSON.stringify(cart.board?.title)}`);
  }
  if (!html.includes(cart.board?.blurb || "")) {
    fail("shop HTML is missing the board sentence that plug-in modules are separate");
  }

  for (const lane of cart.lanes || []) {
    for (const item of lane.items || []) {
      const block = itemBlock(item.id);
      if (!block) {
        fail(`shop HTML is missing data-item-id="${item.id}"`);
        continue;
      }
      const qty = item.qtyFrom === "servo"
        ? (cart.servos?.find((servo) => servo.default)?.qty ?? cart.servos?.[0]?.qty)
        : item.qty;
      if (!block.includes(`data-qty="${qty}"`)) {
        fail(`${item.id} is missing data-qty="${qty}"`);
      }
      if (!block.includes(`>×${qty}<`)) {
        fail(`${item.id} is missing visible quantity ×${qty}`);
      }
      if (!block.includes(item.label)) {
        fail(`${item.id} is missing label ${JSON.stringify(item.label)}`);
      }
    }
  }

  for (const servo of cart.servos || []) {
    if (servo.id === "hd1370a") continue;
    const tag = optionTag(servo.id);
    if (!tag) {
      fail(`shop HTML is missing a servo option for ${servo.id}`);
      continue;
    }
    if (!tag.includes(`data-label="${servo.label}"`)) {
      fail(`servo ${servo.id} is missing label ${JSON.stringify(servo.label)}`);
    }
    if (!tag.includes(`data-size="${servo.size}"`)) {
      fail(`servo ${servo.id} is missing size ${JSON.stringify(servo.size)}`);
    }
  }
}

if (errors.length) {
  for (const message of errors) console.error(`shop-cart: ${message}`);
  process.exit(1);
}

console.log("shop-cart: ok");
