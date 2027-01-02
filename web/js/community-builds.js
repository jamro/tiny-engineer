/**
 * Community builds for the homepage section and /gallery/community/.
 * Mount: <element data-community="home|page" data-root="./"></element>
 * The community page list is static HTML. This script rebuilds it only for preview=1.
 * The gallery shows the first twenty builds; Load more reveals the next twenty
 * with a short stagger, and leaves the scroll position where it was.
 * The homepage carousel reads web/community/builds.json and uses the 960 px WebP.
 */
(function () {
  const SHOW =
    "https://github.com/jamro/tiny-engineer/discussions/categories/show-and-tell";
  const HOME_LEDE = "Build one from the same files, then post a photo.";
  const PAGE_LEDE = "A few builds chosen from Show and tell.";
  const QUIET = "Community builds are not listed yet.";
  const BANNER = "Sample content. Not real community builds.";
  const PAGE_SIZE = 20;

  const mounts = document.querySelectorAll("[data-community]");
  for (const mount of mounts) render(mount);

  async function render(mount) {
    const mode = mount.dataset.community;
    const root = mount.dataset.root || "./";
    const preview = new URLSearchParams(location.search).get("preview") === "1";
    if (mode === "page" && !preview) {
      mount.querySelectorAll(".community-card-media img").forEach(armCardSpinner);
      pageGallery(mount);
      scrollToHash();
      return;
    }
    let data;
    try {
      const res = await fetch(root + "community/builds.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("builds.json " + res.status);
      data = await res.json();
      if (!data || !Array.isArray(data.builds)) throw new Error("builds.json builds");
    } catch (err) {
      if (mode === "home") {
        mount.hidden = true;
        mount.replaceChildren();
      } else {
        mount.replaceChildren(paragraph(err.message || "Could not load community builds."));
      }
      return;
    }

    if (mode === "page" && preview) ensureNoindex();

    const visible = data.builds.filter((build) => {
      if (preview) return true;
      return data.published === true && build.placeholder !== true;
    });

    if (mode === "home") {
      const featured = visible.filter((build) => build.featured === true).slice(0, 12);
      if (!featured.length) {
        mount.hidden = true;
        mount.replaceChildren();
        return;
      }
      mount.hidden = false;
      mount.replaceChildren(homeSection(featured, root, preview && hasPlaceholder(featured)));
      return;
    }

    const lede = document.getElementById("community-lede");
    if (!visible.length) {
      if (lede) lede.textContent = QUIET;
      return;
    }
    if (lede) lede.textContent = PAGE_LEDE;
    const grid = cardList(visible, "page", root);
    mount.replaceChildren();
    if (preview && hasPlaceholder(visible)) mount.appendChild(banner());
    mount.append(grid);
    pageGallery(mount);
    scrollToHash();
  }

  function scrollToHash() {
    const target = location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();
  }

  function pageGallery(mount) {
    const existing = mount.querySelector(".community-more");
    if (existing) existing.remove();
    const grid = mount.querySelector(".community-grid");
    if (!grid) return;
    const cards = Array.from(
      grid.querySelectorAll(":scope > .community-card:not(.community-card-cta)")
    );
    cards.forEach((card) => {
      card.hidden = false;
    });
    if (cards.length <= PAGE_SIZE) return;

    let shown = PAGE_SIZE;
    const hash = decodeURIComponent(location.hash.slice(1));
    const hashIndex = hash ? cards.findIndex((card) => card.id === hash) : -1;
    if (hashIndex >= shown) {
      shown = Math.min(cards.length, Math.ceil((hashIndex + 1) / PAGE_SIZE) * PAGE_SIZE);
    }

    const more = document.createElement("div");
    more.className = "community-more";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = "Load more";
    const status = document.createElement("p");
    status.className = "community-more-status";
    status.setAttribute("role", "status");
    more.append(button, status);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let revealing = false;

    function clearReveal(card) {
      card.classList.remove("is-revealing");
      card.style.removeProperty("--reveal-i");
    }

    function apply() {
      cards.forEach((card, index) => {
        card.hidden = index >= shown;
        if (card.hidden) clearReveal(card);
      });
      button.hidden = shown >= cards.length;
    }

    function finishReveal(before) {
      revealing = false;
      cards.forEach(clearReveal);
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.textContent = "Load more";
      button.hidden = shown >= cards.length;
      if (button.hidden) {
        const firstNew = cards[before];
        const heading = firstNew && firstNew.querySelector(".community-card-title");
        if (heading) {
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      } else {
        button.focus({ preventScroll: true });
      }
    }

    button.addEventListener("click", () => {
      if (revealing) return;
      const before = shown;
      shown = Math.min(cards.length, shown + PAGE_SIZE);
      const added = shown - before;
      status.textContent =
        shown >= cards.length
          ? "All " + cards.length + " builds shown."
          : added + " more builds shown.";

      if (reduceMotion.matches) {
        apply();
        finishReveal(before);
        return;
      }

      revealing = true;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.textContent = "Loading…";
      cards.forEach((card, index) => {
        if (index < shown) {
          card.hidden = false;
          if (index >= before) {
            card.style.setProperty("--reveal-i", String(index - before));
            card.classList.add("is-revealing");
            card.querySelectorAll(".community-card-media img").forEach(armCardSpinner);
          }
        } else {
          card.hidden = true;
        }
      });
      const wait = 280 + Math.max(0, added - 1) * 36;
      window.setTimeout(() => finishReveal(before), wait);
    });

    apply();
    mount.appendChild(more);
  }

  function blank(anchor) {
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  }

  function hasPlaceholder(builds) {
    return builds.some((build) => build.placeholder === true);
  }

  function homeSection(builds, root, preview) {
    const frag = document.createDocumentFragment();
    const intro = document.createElement("div");
    intro.className = "section-intro";
    const h2 = document.createElement("h2");
    h2.id = "community-title";
    h2.append(icon(root, "i-users", "icon icon-heading"), document.createTextNode("Join the community"));
    const lede = document.createElement("p");
    lede.className = "section-lede";
    lede.textContent = HOME_LEDE;
    const copy = document.createElement("div");
    copy.append(h2, lede);
    const nav = document.createElement("div");
    nav.className = "community-carousel-nav";
    const prev = carouselButton(root, "i-chevron-left", "Previous builds");
    const next = carouselButton(root, "i-chevron-right", "Next builds");
    nav.append(prev, next);
    intro.classList.add("community-carousel-head");
    intro.append(copy, nav);
    const list = cardList(builds, "home", root);
    list.classList.add("community-carousel-track");
    bindCarousel(list, prev, next, nav);
    frag.appendChild(intro);
    if (preview) frag.appendChild(banner());
    frag.append(list, exploreAction(root));
    return frag;
  }

  function carouselButton(root, iconId, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "community-carousel-btn";
    button.setAttribute("aria-label", label);
    button.appendChild(icon(root, iconId));
    return button;
  }

  function bindCarousel(track, prev, next, nav) {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = motion ? "auto" : "smooth";
    const stride = () => {
      const card = track.querySelector(":scope > .community-card");
      if (!card) return track.clientWidth;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      return card.getBoundingClientRect().width + gap;
    };
    const update = () => {
      const overflow = track.scrollWidth - track.clientWidth > 2;
      nav.hidden = !overflow;
      prev.disabled = track.scrollLeft <= 1;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    };
    prev.addEventListener("click", () => track.scrollBy({ left: -stride(), behavior }));
    next.addEventListener("click", () => track.scrollBy({ left: stride(), behavior }));
    track.addEventListener("scroll", update, { passive: true });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(update).observe(track);
    else window.addEventListener("resize", update);
    update();
  }

  function cardList(builds, mode, root) {
    const list = document.createElement("ul");
    list.className = "community-grid";
    list.setAttribute("aria-label", "Community builds");
    if (mode === "page") list.appendChild(promptTile(root, "community"));
    builds.forEach((build, index) => {
      list.appendChild(card(build, mode, root, index));
    });
    return list;
  }

  function card(build, mode, root, index) {
    const item = document.createElement("li");
    item.className = "community-card";
    if (mode === "page") item.id = build.id;

    const media = document.createElement(mode === "home" ? "a" : "div");
    media.className = "community-card-media";
    if (mode === "home") {
      media.href = root + "gallery/community/#" + build.id;
      blank(media);
    }
    const photo = coverImage(build.cover, root, index > 0);
    media.appendChild(photo);
    armCardSpinner(photo);
    item.appendChild(media);

    const body = document.createElement("div");
    body.className = "community-card-body";
    const title = document.createElement(mode === "page" ? "h2" : "h3");
    title.className = "community-card-title";
    title.textContent = build.title || "";
    body.appendChild(title);

    const description = text(build.description);
    if (description) {
      const p = document.createElement("p");
      p.className = "community-card-desc";
      p.textContent = description;
      body.appendChild(p);
    }

    const meta = document.createElement("div");
    meta.className = "community-card-meta";

    const username = build.author && text(build.author.username);
    if (username) {
      const by = document.createElement("p");
      by.className = "community-byline";
      const label = document.createElement("span");
      label.className = "community-byline-label";
      label.append(icon(root, "i-users"), document.createTextNode("Built by"));
      by.appendChild(label);
      if (build.author.avatar) {
        const avatar = document.createElement("img");
        avatar.className = "community-avatar";
        avatar.src = asset(root, build.author.avatar);
        avatar.alt = "";
        avatar.width = 64;
        avatar.height = 64;
        by.appendChild(avatar);
      }
      const profile = text(build.author.profileUrl);
      const name = profile ? document.createElement("a") : document.createElement("span");
      name.textContent = username;
      if (profile) {
        name.href = profile;
        blank(name);
        name.setAttribute("data-umami-event", "community-author");
        name.setAttribute("data-umami-event-id", build.id);
      }
      by.appendChild(name);
      meta.appendChild(by);
    }

    const date = formatDate(build.publishedAt);
    if (date) {
      const p = document.createElement("p");
      p.className = "community-date mono";
      p.append(icon(root, "i-calendar"), document.createTextNode(date));
      meta.appendChild(p);
    }

    if (text(build.discussionUrl)) {
      const links = document.createElement("p");
      links.className = "community-links";
      const discussion = document.createElement("a");
      discussion.href = build.discussionUrl;
      blank(discussion);
      discussion.append(icon(root, "i-external"), document.createTextNode("Original post"));
      discussion.setAttribute("data-umami-event", "community-build");
      discussion.setAttribute("data-umami-event-id", build.id);
      links.appendChild(discussion);
      meta.appendChild(links);
    }

    if (meta.childElementCount) body.appendChild(meta);

    item.appendChild(body);
    return item;
  }

  function promptTile(root, source) {
    const item = document.createElement("li");
    item.className = "community-card community-card-cta";
    const lead = document.createElement("div");
    lead.className = "community-card-cta-lead";
    const title = document.createElement("h2");
    title.className = "community-card-cta-title";
    title.textContent = "Add your build";
    const lede = document.createElement("p");
    lede.className = "community-card-cta-lede";
    lede.textContent = "Post a photo in Show and tell, or start from the guide.";
    lead.append(title, lede);
    const row = document.createElement("div");
    row.className = "cta-row";
    const share = document.createElement("a");
    share.className = "btn btn-primary";
    share.href = SHOW;
    blank(share);
    share.setAttribute("data-umami-event", "community-share");
    share.setAttribute("data-umami-event-source", source);
    share.append(icon(root, "i-users"), document.createTextNode("Share your build"));
    const build = document.createElement("a");
    build.className = "community-card-cta-link";
    build.href = root + "build/";
    blank(build);
    build.setAttribute("data-umami-event", "community-build-guide");
    build.append(icon(root, "i-wrench"), document.createTextNode("Build one"));
    row.append(share, build);
    item.append(lead, row);
    return item;
  }

  function exploreAction(root) {
    const foot = document.createElement("div");
    foot.className = "build-foot";
    const note = document.createElement("p");
    note.className = "community-carousel-note";
    const build = document.createElement("a");
    build.href = root + "build/";
    blank(build);
    build.setAttribute("data-umami-event", "community-build-guide");
    build.textContent = "Build it";
    note.append(
      document.createTextNode("Want one of these on your desk? "),
      build,
      document.createTextNode(", then post the photo.")
    );
    const row = document.createElement("div");
    row.className = "cta-row";
    const explore = document.createElement("a");
    explore.className = "btn btn-primary";
    explore.href = root + "gallery/community/";
    blank(explore);
    explore.append(icon(root, "i-users"), document.createTextNode("Explore community builds"));
    const share = document.createElement("a");
    share.className = "btn";
    share.href = SHOW;
    blank(share);
    share.setAttribute("data-umami-event", "community-share");
    share.setAttribute("data-umami-event-source", "home");
    share.append(icon(root, "i-users"), document.createTextNode("Share your build"));
    row.append(explore, share);
    foot.append(note, row);
    return foot;
  }

  function armCardSpinner(img) {
    const media = img.closest(".community-card-media");
    if (!media || img.complete) return;
    const done = () => media.classList.remove("is-loading");
    media.classList.add("is-loading");
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  }

  function coverImage(cover, root, lazy) {
    const img = document.createElement("img");
    const data = cover || {};
    const src = text(data.src);
    const width = Number(data.width) || 1200;
    const webp = src.replace(/\.(jpe?g|png)$/i, "-960.webp");
    img.alt = text(data.alt);
    img.width = width;
    img.height = Number(data.height) || 960;
    img.decoding = "async";
    if (lazy) img.loading = "lazy";
    img.src = asset(root, webp || src);
    if (webp !== src && width > 960) {
      img.srcset = asset(root, webp) + " 960w, " + asset(root, src) + " " + width + "w";
      img.sizes = "(min-width: 960px) 17rem, (min-width: 640px) 26rem, calc((100vw - 2rem) * 0.85)";
    }
    return img;
  }

  function banner() {
    const p = document.createElement("p");
    p.className = "community-banner";
    p.setAttribute("role", "status");
    p.textContent = BANNER;
    return p;
  }

  function paragraph(message) {
    const p = document.createElement("p");
    p.className = "community-error";
    p.textContent = message;
    return p;
  }

  function icon(root, id, className) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", className || "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", root + "media/icons.svg#" + id);
    svg.appendChild(use);
    return svg;
  }

  function asset(root, src) {
    if (/^https?:\/\//.test(src)) return src;
    return root + String(src).replace(/^\//, "");
  }

  function text(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function formatDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
    if (!match) return "";
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function ensureNoindex() {
    let meta = document.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "robots";
      document.head.appendChild(meta);
    }
    if (!/noindex/i.test(meta.content || "")) {
      meta.content = meta.content ? meta.content + ", noindex" : "noindex";
    }
  }
})();
