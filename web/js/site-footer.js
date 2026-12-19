/**
 * Shared site footer for GitHub Pages under web/.
 * Mount: <footer class="site-footer" data-page="…" data-root="…"></footer>
 * then <script src="…/js/site-footer.js"></script> immediately after.
 *
 * data-page: same ids as site-header.js. "privacy" marks the Privacy link current.
 * data-root: relative prefix to web/ root
 *   ("./" on home, "../" one level down, "../../" under /build/ and /customise/<page>/)
 */
(function () {
  const el = document.currentScript?.previousElementSibling;
  if (!el || !el.classList.contains("site-footer")) return;

  const page = el.dataset.page || "";
  const root = el.dataset.root || "./";

  const tagline = document.createElement("p");
  tagline.className = "footer-tagline";
  tagline.textContent =
    "Built because software engineers apparently needed another coworker.";

  const bar = document.createElement("div");
  bar.className = "footer-bar";

  const licenses = document.createElement("ul");
  licenses.className = "footer-licenses";

  function link(href, label) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = label;
    return a;
  }

  function labeled(prefix, anchor) {
    const li = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = prefix;
    li.append(label, anchor);
    return li;
  }

  const reserved = document.createElement("li");
  reserved.textContent = "Name and logo reserved";

  licenses.append(
    labeled("Software", link("https://github.com/jamro/tiny-engineer/blob/main/LICENSE", "MIT")),
    labeled("Hardware", link("https://github.com/jamro/tiny-engineer/blob/main/LICENSING.md", "CERN-OHL-S-2.0")),
    reserved,
  );

  const privacy = link(root + "privacy/", "Privacy");
  privacy.className = "footer-privacy";
  if (page === "privacy") privacy.setAttribute("aria-current", "page");

  bar.append(licenses, privacy);
  el.replaceChildren(tagline, bar);
})();
