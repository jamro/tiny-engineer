/**
 * Shared site header for GitHub Pages under web/.
 * Mount: <header class="site-header" data-page="…" data-root="…"></header>
 * then <script src="…/js/site-header.js"></script> immediately after.
 *
 * data-page: home | build | shop | print | flash | assembly | setup | customise | screens | eyes
 *   | emblem | bell-button | lcd-cabinet | magnetic-hats | halloween | microphone | gallery
 *   | gallery-community | docs | api | faq | privacy
 * data-root: relative prefix to web/ root
 *   ("./" on home, "../" one level down, "../../" under /build/, /customise/<page>/,
 *   and /gallery/community/)
 *
 * Top-nav: Build · Customise · Gallery · Docs · GitHub.
 * Gallery stays current on /gallery/ and /gallery/community/.
 * Docs stays current on /docs/, /docs/api/ (and its REST, WebSocket, and serial pages), and /docs/faq/.
 * COMMUNITY_PUBLISHED stays in step with web/community/builds.json "published".
 * It does not add a nav link. Community builds live at /gallery/community/.
 * Build-stage pages (shop…setup) are not top-nav links — use the stage timeline.
 * Top-nav Build → /build/, which redirects to /build/shop/.
 * Customise → /customise/ (tile hub). Screens, eyes, emblem, and each mod page also highlight Customise.
 *
 * The bar stays one row. A ResizeObserver collapses the links into a Menu
 * panel when they do not fit the column. The GitHub star count stays on the row.
 */
(function () {
  const REPO = "https://github.com/jamro/tiny-engineer";
  const STARS_URL = "https://api.github.com/repos/jamro/tiny-engineer";
  const STARS_CACHE = "te-gh-stars";
  // scripts/web/check-community-builds.js reads this flag. It does not add a link.
  const COMMUNITY_PUBLISHED = true;
  const BUILD_PAGES = new Set([
    "build", "shop", "print", "flash", "assembly", "setup",
  ]);
  const GALLERY_PAGES = new Set(["gallery", "gallery-community"]);
  const DOCS_PAGES = new Set(["docs", "api", "faq"]);
  const CUSTOMISE_PAGES = new Set([
    "customise", "screens", "eyes", "emblem",
    "bell-button", "lcd-cabinet", "magnetic-hats", "halloween", "microphone",
  ]);

  const LINKS = [
    { id: "build", label: "Build", path: "build/" },
    { id: "customise", label: "Customise", path: "customise/" },
    { id: "gallery", label: "Gallery", path: "gallery/" },
    { id: "docs", label: "Docs", path: "docs/" },
    { id: "github", label: "GitHub", href: REPO },
  ];

  const el = document.currentScript?.previousElementSibling;
  if (!el || !el.classList.contains("site-header")) return;

  const page = el.dataset.page || "";
  const root = el.dataset.root || "./";
  const iconFile = `${root}media/icons.svg`;

  function icon(id) {
    return `<svg class="icon" aria-hidden="true"><use href="${iconFile}#${id}"></use></svg>`;
  }

  function resolve(path, id) {
    if (page === id) return "./";
    return root + path;
  }

  function formatStars(n) {
    if (n < 1000) return String(n);
    const scaled = n / 1000;
    const digits = scaled >= 10 ? 0 : 1;
    return `${scaled.toFixed(digits).replace(/\.0$/, "")}k`;
  }

  const brand = document.createElement("a");
  brand.className = "brand";
  brand.href = page === "home" ? "./" : root;
  if (page === "home") brand.setAttribute("aria-current", "page");
  brand.innerHTML =
    '<span class="brand-logo" aria-hidden="true"></span><span class="brand-name">Tiny Engineer</span>';

  const nav = document.createElement("nav");
  nav.id = "site-nav";
  nav.className = "nav";
  nav.setAttribute("aria-label", "Site");

  for (const link of LINKS) {
    const a = document.createElement("a");
    a.href = link.href || resolve(link.path, link.id);
    const current =
      link.id === "build"
        ? BUILD_PAGES.has(page)
        : link.id === "customise"
          ? CUSTOMISE_PAGES.has(page)
          : link.id === "gallery"
            ? GALLERY_PAGES.has(page)
            : link.id === "docs"
              ? DOCS_PAGES.has(page)
              : page === link.id;
    if (current) a.setAttribute("aria-current", "page");
    if (link.id === "github") {
      a.className = "nav-github";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.innerHTML =
        `${icon("i-star")}<span class="nav-github-count" hidden></span><span class="nav-github-label">GitHub</span>`;
    } else {
      a.textContent = link.label;
    }
    nav.appendChild(a);
  }

  const stars = document.createElement("a");
  stars.className = "nav-stars";
  stars.href = REPO;
  stars.target = "_blank";
  stars.rel = "noopener noreferrer";
  stars.hidden = true;
  stars.setAttribute("aria-label", "GitHub");
  stars.innerHTML = `${icon("i-star")}<span class="nav-stars-count" hidden></span>`;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "nav-toggle";
  toggle.hidden = true;
  toggle.setAttribute("aria-controls", "site-nav");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Menu");
  toggle.innerHTML = icon("i-menu");

  el.replaceChildren(brand, nav, stars, toggle);

  let inlineNeed = 0;
  let forceMeasure = false;

  function columnGap() {
    const value = parseFloat(getComputedStyle(el).columnGap);
    return Number.isFinite(value) ? value : 0;
  }

  function contentWidth() {
    const style = getComputedStyle(el);
    const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    return el.clientWidth - pad;
  }

  function rememberNeed() {
    inlineNeed = brand.offsetWidth + columnGap() + nav.scrollWidth;
  }

  function measureInline() {
    const collapsed = el.classList.contains("is-collapsed");
    const navHidden = nav.hidden;
    const starsHidden = stars.hidden;
    const toggleHidden = toggle.hidden;
    if (collapsed) {
      el.classList.remove("is-collapsed");
      nav.hidden = false;
      stars.hidden = true;
      toggle.hidden = true;
    }
    rememberNeed();
    if (collapsed) {
      el.classList.add("is-collapsed");
      nav.hidden = navHidden;
      stars.hidden = starsHidden;
      toggle.hidden = toggleHidden;
    }
  }

  function renderToggle(open) {
    const next = open ? "true" : "false";
    if (toggle.getAttribute("aria-expanded") === next && toggle.querySelector("use")) {
      const use = toggle.querySelector("use");
      const want = open ? "#i-x" : "#i-menu";
      if (use?.getAttribute("href")?.endsWith(want)) return;
    }
    toggle.setAttribute("aria-expanded", next);
    toggle.setAttribute("aria-label", open ? "Close menu" : "Menu");
    toggle.innerHTML = icon(open ? "i-x" : "i-menu");
  }

  function applyLayout(collapse, open) {
    el.classList.toggle("is-collapsed", collapse);
    toggle.hidden = !collapse;
    stars.hidden = !collapse;
    if (!collapse) {
      nav.hidden = false;
      renderToggle(false);
      return;
    }
    nav.hidden = !open;
    renderToggle(open);
  }

  function layout() {
    const open = toggle.getAttribute("aria-expanded") === "true";
    if (!el.classList.contains("is-collapsed") || forceMeasure) {
      measureInline();
      forceMeasure = false;
    }
    const collapse = inlineNeed > contentWidth() + 1;
    applyLayout(collapse, open && collapse);
  }

  function closeMenu(restoreFocus) {
    renderToggle(false);
    if (el.classList.contains("is-collapsed")) nav.hidden = true;
    if (restoreFocus) toggle.focus();
  }

  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    if (toggle.getAttribute("aria-expanded") === "true") closeMenu(false);
    else {
      renderToggle(true);
      nav.hidden = false;
      nav.querySelector("a")?.focus();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (toggle.getAttribute("aria-expanded") !== "true") return;
    event.preventDefault();
    closeMenu(true);
  });

  document.addEventListener("click", (event) => {
    if (toggle.getAttribute("aria-expanded") !== "true") return;
    if (!(event.target instanceof Node) || el.contains(event.target)) return;
    const hit = event.target instanceof Element
      ? event.target.closest("a, button, input, select, textarea, summary, [tabindex]")
      : null;
    closeMenu(!hit);
  });

  function paintCount(n) {
    const label = formatStars(n);
    const spoken = `GitHub, ${n.toLocaleString("en-US")} stars`;
    for (const node of el.querySelectorAll(".nav-github-count, .nav-stars-count")) {
      node.hidden = false;
      node.textContent = label;
    }
    const github = el.querySelector(".nav-github");
    if (github) github.setAttribute("aria-label", spoken);
    stars.setAttribute("aria-label", spoken);
    forceMeasure = true;
    layout();
  }

  function loadStars() {
    try {
      const cached = sessionStorage.getItem(STARS_CACHE);
      if (cached != null && cached !== "") {
        const n = Number(cached);
        if (Number.isFinite(n) && n >= 0) {
          paintCount(n);
          return;
        }
      }
    } catch {
      /* private mode */
    }

    fetch(STARS_URL, { headers: { Accept: "application/vnd.github+json" } })
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((data) => {
        const n = data?.stargazers_count;
        if (typeof n !== "number" || n < 0) return;
        try {
          sessionStorage.setItem(STARS_CACHE, String(n));
        } catch {
          /* private mode */
        }
        paintCount(n);
      })
      .catch(() => {});
  }

  layout();
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => layout());
    observer.observe(el);
  } else {
    window.addEventListener("resize", layout);
  }
  const nameQuery = window.matchMedia("(max-width: 22.5rem)");
  nameQuery.addEventListener("change", () => {
    forceMeasure = true;
    layout();
  });
  document.fonts?.ready?.then(() => {
    forceMeasure = true;
    layout();
  }).catch(() => {});
  loadStars();
})();
