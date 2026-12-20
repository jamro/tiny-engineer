/**
 * Shared site footer for GitHub Pages under web/.
 * The markup lives in each page's <footer class="site-footer">.
 * This script only marks the Privacy link for the current page.
 *
 * data-page: same ids as site-header.js. "privacy" marks the Privacy link current.
 */
(function () {
  const el = document.currentScript?.previousElementSibling;
  if (!el || !el.classList.contains("site-footer")) return;

  const privacy = el.querySelector(".footer-privacy");
  if (!privacy) return;
  if ((el.dataset.page || "") === "privacy") privacy.setAttribute("aria-current", "page");
  else privacy.removeAttribute("aria-current");
})();
