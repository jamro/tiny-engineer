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
    } catch {
      /* private mode / quota */
    }
  };

  const rootPrefix = () => {
    const src = me?.getAttribute("src") || "";
    return src.match(/^(\.\.\/)*/)[0];
  };

  const loadUmami = () => {
    if (!websiteId || document.querySelector(`script[src="${SCRIPT}"]`)) return;
    try {
      localStorage.removeItem("umami.disabled");
    } catch {
      /* private mode */
    }
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.defer = true;
    script.dataset.websiteId = websiteId;
    document.head.appendChild(script);
  };

  const stopLoaded = () => {
    try {
      localStorage.setItem("umami.disabled", "1");
    } catch {
      /* private mode */
    }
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
    write(value);
    if (value === "yes") loadUmami();
    else stopLoaded();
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

    const mark = document.createElement("div");
    mark.className = "umami-bar-mark";
    mark.setAttribute("aria-hidden", "true");
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.75");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    for (const d of ["M3 3v18h18", "M18 17V9", "M13 17V5", "M8 17v-3"]) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    mark.append(svg);

    const copy = document.createElement("p");
    const lead = document.createElement("strong");
    lead.textContent = "Help me count which parts of this project people use.";
    const note = document.createElement("span");
    note.className = "umami-bar-note";
    note.textContent = "That shows what the community uses most, so I know what to improve.";
    copy.append(lead, note);

    const actions = document.createElement("div");
    actions.className = "umami-bar-actions";

    const link = document.createElement("a");
    link.href = `${rootPrefix()}privacy/`;
    link.textContent = "Privacy";

    const buttons = document.createElement("div");
    buttons.className = "umami-bar-buttons";

    const glyph = (id) => {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("class", "icon");
      icon.setAttribute("aria-hidden", "true");
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", `${rootPrefix()}media/icons.svg#${id}`);
      icon.append(use);
      return icon;
    };

    const no = document.createElement("button");
    no.type = "button";
    no.className = "btn";
    no.textContent = "No thanks";
    no.addEventListener("click", () => choose("no"));

    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "btn btn-primary";
    yes.append(glyph("i-check"), document.createTextNode("Allow"));
    yes.addEventListener("click", () => choose("yes"));

    buttons.append(no, yes);
    actions.append(link, buttons);
    const body = document.createElement("div");
    body.className = "umami-bar-body";
    body.append(copy, actions);
    bar.append(mark, body);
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
