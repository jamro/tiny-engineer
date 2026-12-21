/**
 * Loads Umami only after a stored yes.
 * pages.yml injects this file with data-website-id and a relative src.
 * Choice stays in localStorage under tiny-engineer.umami ("yes" | "no").
 * Nothing in that key is sent. The build-guide restart does not clear it.
 */
(function () {
  const me = document.currentScript;
  const websiteId = me?.dataset.websiteId || "";
  const KEY = "tiny-engineer.umami";
  const SCRIPT = "https://cloud.umami.is/script.js";

  const read = () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  };

  const write = (value) => {
    try {
      localStorage.setItem(KEY, value);
      return true;
    } catch {
      return false;
    }
  };

  const restoreChoice = (previous) => {
    try {
      if (previous == null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, previous);
    } catch {
      /* the failure message still shows */
    }
  };

  const rootPrefix = () => {
    const src = me?.getAttribute("src") || "";
    return src.match(/^(\.\.\/)*/)[0];
  };

  const clearDisabled = () => {
    try {
      localStorage.removeItem("umami.disabled");
      return true;
    } catch {
      return false;
    }
  };

  const loadUmami = () => {
    if (!clearDisabled()) return false;
    if (!websiteId || document.querySelector(`script[src="${SCRIPT}"]`)) return true;
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.defer = true;
    script.dataset.websiteId = websiteId;
    document.head.appendChild(script);
    return true;
  };

  const stopLoaded = () => {
    try {
      localStorage.setItem("umami.disabled", "1");
      return true;
    } catch {
      return false;
    }
  };

  const noteFailure = () => {
    const sentence = "This browser did not save that choice.";
    const status = document.getElementById("umami-status");
    if (status) {
      status.hidden = false;
      status.textContent = sentence;
    }
    const bar = document.querySelector(".umami-bar");
    if (!bar || bar.querySelector(".umami-bar-error")) return;
    const p = document.createElement("p");
    p.className = "umami-bar-error";
    p.setAttribute("role", "status");
    p.textContent = sentence;
    (bar.querySelector(".umami-bar-body") || bar).prepend(p);
  };

  const syncPrivacy = () => {
    const choice = read();
    const root = document.querySelector(".umami-choice");
    const allow = document.getElementById("umami-allow");
    const deny = document.getElementById("umami-deny");
    const change = document.getElementById("umami-change");
    const status = document.getElementById("umami-status");
    const lead = document.getElementById("umami-lead");
    if (!allow || !deny || !change || !status) return;

    const set = choice === "yes" || choice === "no";
    allow.hidden = set;
    deny.hidden = set;
    change.hidden = !set;
    status.hidden = !set;
    if (lead) lead.hidden = set;
    root?.classList.toggle("is-set", set);

    if (choice === "yes") {
      status.textContent = "You allowed page views.";
      change.textContent = "Change to No thanks";
      change.className = "btn";
      change.dataset.next = "no";
    } else if (choice === "no") {
      status.textContent = "You declined page views.";
      change.textContent = "Change to Allow";
      change.className = "btn btn-primary";
      change.dataset.next = "yes";
    }
  };

  const choose = (value) => {
    const previous = read();
    if (!write(value)) {
      noteFailure();
      return;
    }
    if (value === "yes") {
      if (!loadUmami()) {
        restoreChoice(previous);
        noteFailure();
        return;
      }
    } else if (!stopLoaded()) {
      restoreChoice(previous);
      noteFailure();
      return;
    }
    document.querySelector(".umami-bar")?.remove();
    document.body.classList.remove("has-umami-bar");
    syncPrivacy();
  };

  const bindPrivacy = () => {
    const allow = document.getElementById("umami-allow");
    const deny = document.getElementById("umami-deny");
    const change = document.getElementById("umami-change");
    if (!allow || !deny || !change) return;
    allow.addEventListener("click", () => choose("yes"));
    deny.addEventListener("click", () => choose("no"));
    change.addEventListener("click", () => choose(change.dataset.next === "yes" ? "yes" : "no"));
    syncPrivacy();
  };

  const showBar = () => {
    if (document.body.classList.contains("page-privacy")) return;
    if (document.querySelector(".umami-bar")) return;

    const bar = document.createElement("div");
    bar.className = "umami-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Analytics");

    const screen = document.createElement("div");
    screen.className = "umami-screen";
    screen.setAttribute("aria-hidden", "true");
    const eyes = document.createElement("div");
    eyes.className = "umami-eyes";
    const left = document.createElement("span");
    left.className = "umami-eye";
    const right = document.createElement("span");
    right.className = "umami-eye";
    eyes.append(left, right);
    screen.append(eyes);

    const copy = document.createElement("div");
    copy.className = "umami-bar-copy";

    const head = document.createElement("div");
    head.className = "umami-bar-head";
    const title = document.createElement("p");
    title.className = "umami-bar-title";
    const lead = document.createElement("strong");
    lead.textContent = "Hey human, a tiny favor?";
    title.append(lead);
    head.append(screen, title);

    const ask = document.createElement("p");
    ask.textContent =
      "Can I see which pages you visit and what you click? It helps me make Tiny Engineer better for everyone.";

    const limits = document.createElement("p");
    limits.className = "umami-bar-note";
    limits.textContent = "No analytics cookies. No ads. No cross-site tracking.";
    copy.append(head, ask, limits);

    const meta = document.createElement("p");
    meta.className = "umami-bar-meta";
    const link = document.createElement("a");
    link.href = `${rootPrefix()}privacy/`;
    link.textContent = "Privacy";
    const sep = document.createElement("span");
    sep.setAttribute("aria-hidden", "true");
    sep.textContent = " · ";
    meta.append(link, sep, document.createTextNode("Change anytime."));

    const buttons = document.createElement("div");
    buttons.className = "umami-bar-buttons";

    const no = document.createElement("button");
    no.type = "button";
    no.className = "btn";
    no.textContent = "No thanks";
    no.addEventListener("click", () => choose("no"));

    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "btn btn-primary";
    yes.textContent = "Allow analytics";
    yes.addEventListener("click", () => choose("yes"));

    buttons.append(no, yes);
    const body = document.createElement("div");
    body.className = "umami-bar-body";
    body.append(copy, buttons, meta);
    bar.append(body);
    document.body.append(bar);
    document.body.classList.add("has-umami-bar");
  };

  const start = () => {
    bindPrivacy();
    const choice = read();
    if (choice === "yes") loadUmami();
    else if (choice !== "no") showBar();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
