/**
 * Bell button print tiles: attach shared STL previews to the parts already
 * in the HTML, and bind the pause control. Names, roles, and download links
 * stay in the page so they still show when this module does not run.
 */
import {
  bindPrintMotion,
  createPreviewPool,
} from "./print-preview.js";

const previews = createPreviewPool();
bindPrintMotion(previews, document.getElementById("bell-print-motion"));

for (const host of document.querySelectorAll(".print-preview[data-stl]")) {
  const tile = host.closest(".print-item");
  const url = host.getAttribute("data-stl");
  if (!url) continue;
  previews.attach(host, {
    url,
    color: host.getAttribute("data-color") || tile?.getAttribute("data-color"),
    label: tile?.querySelector(".shop-item-name")?.textContent || url,
  });
}
