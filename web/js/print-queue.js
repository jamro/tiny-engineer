/**
 * Print stage queue: parts.json, Shop servo lock, color lanes, checklist,
 * dual downloads, live STL thumbs (shared Three.js renderer).
 * Preview, motion, and download-link helpers live in print-preview.js.
 */
import { read, loadChecked, saveChecked } from "./storage.js";
import {
  appendPrintDownloads,
  bindPrintMotion,
  createPreviewPool,
  relFile,
  siteRoot,
} from "./print-preview.js";

const SERVO_KEY = "tiny-engineer.shop.servo";
const CHECKED_KEY = "tiny-engineer.print.checked";

const el = (id) => document.getElementById(id);

function resolveServo(data) {
  const fromJson = data.servoStorageKey || SERVO_KEY;
  const raw = read(fromJson);
  const defaultId = data.defaultServo || "sg90";
  if (!raw) {
    return { id: defaultId, note: null, usedFallback: false };
  }
  if (Object.hasOwn(data.servos ?? {}, raw)) {
    return { id: raw, note: null, usedFallback: false };
  }
  return {
    id: defaultId,
    note: `Saved servo “${raw}” is not on the Print page. Showing ${data.servos?.[defaultId]?.short || defaultId}. Change it in Shop.`,
    usedFallback: true,
  };
}

function allCheckIds(data) {
  return [
    ...(data.testers || []).map((t) => t.id),
    ...(data.parts || []).map((p) => p.id),
  ];
}

function makeTile(item, { filesBase, servoId, swatch, checked, onToggle, previews }) {
  const li = document.createElement("li");
  li.className =
    "shop-item print-item" + (checked.has(item.id) ? " is-done" : "");
  li.dataset.id = item.id;

  const media = document.createElement("div");
  media.className = "shop-item-media print-item-media";
  const dark =
    String(swatch || "").toLowerCase() === "#262624" ||
    String(swatch || "").toLowerCase() === "262624";
  if (dark) media.classList.add("is-dark-part");

  const preview = document.createElement("div");
  preview.className = "print-preview";
  preview.dataset.preview = item.id;
  media.appendChild(preview);

  const customise =
    item.id === "AiEmblem"
      ? {
          href: "../../customise/emblem/",
          label: "Customizable emblem. Open the emblem editor.",
        }
      : item.id === "Hat"
        ? {
            href: "../../customise/magnetic-hats/",
            label: "Customizable hat. Open magnetic hats.",
          }
        : null;
  if (customise) {
    const badge = document.createElement("a");
    badge.className = "print-item-badge mono";
    badge.href = customise.href;
    badge.append("Customizable");
    const arrow = document.createElement("span");
    arrow.className = "print-item-badge-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "›";
    badge.appendChild(arrow);
    badge.setAttribute("aria-label", customise.label);
    media.appendChild(badge);
  }

  const checkId = `print-check-${item.id}`;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = checkId;
  input.className = "shop-item-check";
  input.checked = checked.has(item.id);
  input.setAttribute("aria-label", `Mark ${item.label} printed`);
  input.title = "Mark as printed";

  const mark = document.createElement("span");
  mark.className = "shop-card-check";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "✓";
  mark.hidden = !input.checked;

  const hit = document.createElement("label");
  hit.className = "shop-item-check-hit";
  hit.htmlFor = checkId;
  hit.title = "Mark as printed";
  hit.append(input, mark);
  media.appendChild(hit);

  input.addEventListener("change", () => {
    onToggle(item.id, input.checked);
    mark.hidden = !input.checked;
  });

  const body = document.createElement("div");
  body.className = "shop-item-body print-item-body";

  const head = document.createElement("div");
  head.className = "shop-item-head";

  const name = document.createElement("label");
  name.className = "shop-item-name";
  name.htmlFor = checkId;
  name.textContent = item.label;
  head.appendChild(name);

  if (item.qty && item.qty > 1) {
    const qty = document.createElement("span");
    qty.className = "shop-item-qty mono";
    qty.title = `Quantity: ${item.qty}`;
    qty.setAttribute("aria-label", `Quantity ${item.qty}`);
    qty.textContent = `×${item.qty}`;
    head.appendChild(qty);
  }
  body.appendChild(head);

  if (item.role) {
    const role = document.createElement("p");
    role.className = "shop-item-notes";
    role.textContent = item.role;
    body.appendChild(role);
  }

  const actions = document.createElement("div");
  actions.className = "shop-item-actions print-item-actions";
  appendPrintDownloads(actions, {
    files: item.files,
    filesBase,
    partId: item.id,
    servoId,
    iconHref: `${siteRoot()}media/icons.svg#i-download`,
  });
  body.appendChild(actions);

  li.appendChild(media);
  li.appendChild(body);

  const stlName = item.files?.stl;
  if (stlName && previews) {
    previews.attach(preview, {
      url: relFile(filesBase, stlName),
      color: swatch,
      label: item.label,
    });
  }

  return li;
}

function glanceTitle(group) {
  // Short labels in the glance strip; full names stay on the lane panels.
  if (group.id === "white") return "White";
  return group.label;
}

function renderGlance(data, checked) {
  const root = el("print-order-timeline");
  const glance = el("print-glance");
  if (!root || !glance) return;

  // Numbers match panel labels (2 · Testers, 3 · Copper …). Set stays panel-only.
  const steps = [
    {
      id: "testers",
      label: "2",
      title: "Testers",
      ids: (data.testers || []).map((t) => t.id),
      targetId: "print-testers",
    },
  ];
  const groups = [...(data.groups || [])].sort(
    (a, b) => (a.order || 0) - (b.order || 0),
  );
  let n = 3;
  for (const g of groups) {
    const ids = (data.parts || [])
      .filter((p) => p.group === g.id)
      .map((p) => p.id);
    if (!ids.length) continue;
    steps.push({
      id: g.id,
      label: String(n),
      title: glanceTitle(g),
      ids,
      targetId: `print-lane-${g.id}`,
      swatch: g.swatch,
    });
    n += 1;
  }

  root.replaceChildren();
  root.style.setProperty("--print-glance-cols", String(Math.max(steps.length, 1)));
  for (const step of steps) {
    const done = step.ids.filter((id) => checked.has(id)).length;
    const total = step.ids.length;
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className =
      "shop-order-timeline-item" + (done === total && total > 0 ? " is-complete" : "");
    a.href = `#${step.targetId}`;
    a.addEventListener("click", (ev) => {
      ev.preventDefault();
      const target = document.getElementById(step.targetId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      const hash = `#${step.targetId}`;
      if (history.replaceState) {
        history.replaceState(null, "", hash);
      } else {
        location.hash = hash;
      }
    });
    const main = document.createElement("span");
    main.className = "shop-order-timeline-main";
    const lab = document.createElement("span");
    lab.className = "shop-order-timeline-label";
    lab.textContent = step.label;
    const title = document.createElement("span");
    title.className = "shop-order-timeline-title";
    if (step.swatch) {
      const sw = document.createElement("span");
      sw.className = "print-swatch";
      sw.style.background = step.swatch;
      title.appendChild(sw);
      title.appendChild(document.createTextNode(` ${step.title}`));
    } else {
      title.textContent = step.title;
    }
    main.append(lab, title);
    const meta = document.createElement("span");
    meta.className = "shop-order-timeline-meta mono";
    meta.textContent = `${done}/${total}`;
    a.append(main, meta);
    li.appendChild(a);
    root.appendChild(li);
  }
  glance.hidden = false;
}

function updateProgress(data, checked) {
  const ids = allCheckIds(data);
  const done = ids.filter((id) => checked.has(id)).length;
  const total = ids.length;
  const prog = el("print-check-progress");
  if (prog) {
    prog.textContent = `${done} / ${total}`;
    prog.classList.toggle("is-complete", done === total && total > 0);
  }

  const testerIds = (data.testers || []).map((t) => t.id);
  const tDone = testerIds.filter((id) => checked.has(id)).length;
  const tEl = el("print-tester-progress");
  if (tEl) {
    tEl.textContent = `${tDone} / ${testerIds.length}`;
    tEl.classList.toggle(
      "is-complete",
      tDone === testerIds.length && testerIds.length > 0,
    );
  }

  document.querySelectorAll(".shop-lane[data-group]").forEach((lane) => {
    const gid = lane.dataset.group;
    const partIds = (data.parts || [])
      .filter((p) => p.group === gid)
      .map((p) => p.id);
    const n = partIds.filter((id) => checked.has(id)).length;
    const span = lane.querySelector(".shop-lane-progress");
    if (span) {
      span.textContent = `${n} / ${partIds.length}`;
      span.classList.toggle("is-complete", n === partIds.length && partIds.length > 0);
    }
  });

  renderGlance(data, checked);
}

async function main() {
  const status = el("print-status");
  const setStatus = (text, state) => {
    if (!status) return;
    status.textContent = text;
    status.dataset.state = state || "";
    status.hidden = state === "ready";
  };

  let data;
  try {
    const pageRes = await fetch("./parts.json");
    if (!pageRes.ok) throw new Error(`parts.json HTTP ${pageRes.status}`);
    data = await pageRes.json();
  } catch (err) {
    setStatus(`Could not load parts list (${err.message || err}).`, "error");
    return;
  }

  // Normalize keys from JSON (task 1.2)
  const servoKey = data.servoStorageKey || SERVO_KEY;
  const checkedKey = data.checkedStorageKey || CHECKED_KEY;
  if (servoKey !== SERVO_KEY || checkedKey !== CHECKED_KEY) {
    console.warn("print-queue: unexpected storage keys in parts.json", {
      servoKey,
      checkedKey,
    });
  }

  const { id: servoId, note } = resolveServo(data);
  const servo = data.servos[servoId];
  const filesBase = servo.filesBase;
  const checked = loadChecked(checkedKey);
  const previews = createPreviewPool();
  bindPrintMotion(previews, el("print-motion"));

  const variant = el("print-variant");
  const labelEl = el("print-variant-label");
  const metaEl = el("print-variant-meta");
  const noteEl = el("print-variant-note");
  if (labelEl) labelEl.textContent = servo.label;
  if (metaEl) {
    metaEl.textContent = `${servo.short} · ${servo.size}`;
  }
  if (noteEl) {
    if (note) {
      noteEl.hidden = false;
      noteEl.textContent = note;
    } else {
      noteEl.hidden = true;
      noteEl.textContent = "";
    }
  }
  if (variant) variant.hidden = false;

  const onToggle = (id, on) => {
    if (on) checked.add(id);
    else checked.delete(id);
    saveChecked(checked, checkedKey);
    const tile = document.querySelector(`.print-item[data-id="${CSS.escape(id)}"]`);
    if (tile) tile.classList.toggle("is-done", on);
    updateProgress(data, checked);
  };

  const testerPanel = el("print-testers");
  const testerList = el("print-tester-list");
  if (testerList && testerPanel) {
    testerList.replaceChildren();
    for (const t of data.testers || []) {
      testerList.appendChild(
        makeTile(t, {
          filesBase,
          servoId,
          swatch: "#7a7a72",
          checked,
          onToggle,
          previews,
        }),
      );
    }
    testerPanel.hidden = false;
  }

  const lanesRoot = el("print-lanes");
  if (lanesRoot) {
    lanesRoot.replaceChildren();
    const groups = [...(data.groups || [])].sort(
      (a, b) => (a.order || 0) - (b.order || 0),
    );
    let stepNo = 3;
    for (const g of groups) {
      const parts = (data.parts || [])
        .filter((p) => p.group === g.id)
        .slice()
        .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999));
      if (!parts.length) continue;
      const section = document.createElement("section");
      section.className = "panel shop-lane";
      section.id = `print-lane-${g.id}`;
      section.dataset.group = g.id;
      section.setAttribute("aria-label", g.label);

      const head = document.createElement("div");
      head.className = "shop-lane-head";
      const pl = document.createElement("p");
      pl.className = "panel-label";
      const sw = document.createElement("span");
      sw.className = "print-swatch";
      sw.style.background = g.swatch;
      pl.appendChild(document.createTextNode(`${stepNo} · `));
      pl.appendChild(sw);
      pl.appendChild(document.createTextNode(` ${g.label}`));
      const prog = document.createElement("span");
      prog.className = "shop-lane-progress mono";
      head.appendChild(pl);
      head.appendChild(prog);
      section.appendChild(head);

      const finish = document.createElement("p");
      finish.className = "shop-step-lede";
      const finishBits = ["Print in any order within this color."];
      if (g.finish) {
        finishBits.push(
          /[.!?]$/.test(g.finish) ? g.finish : `${g.finish}.`,
        );
      }
      if (g.tip) finishBits.push(g.tip);
      finish.textContent = finishBits.join(" ");
      section.appendChild(finish);

      const ul = document.createElement("ul");
      ul.className = "print-check-list";
      for (const p of parts) {
        ul.appendChild(
          makeTile(p, {
            filesBase,
            servoId,
            swatch: g.swatch,
            checked,
            onToggle,
            previews,
          }),
        );
      }
      section.appendChild(ul);
      lanesRoot.appendChild(section);
      stepNo += 1;
    }
    lanesRoot.hidden = false;
  }

  const footer = el("print-continue");
  if (footer) footer.hidden = false;

  const clearBtn = el("print-clear-checks");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      checked.clear();
      saveChecked(checked, checkedKey);
      document.querySelectorAll(".print-item").forEach((tile) => {
        tile.classList.remove("is-done");
        const input = tile.querySelector(".shop-item-check");
        if (input) input.checked = false;
        const mark = tile.querySelector(".shop-card-check");
        if (mark) mark.hidden = true;
      });
      updateProgress(data, checked);
    });
  }

  updateProgress(data, checked);
  setStatus("Ready.", "ready");
}

main().catch((err) => {
  const status = el("print-status");
  if (status) {
    status.hidden = false;
    status.dataset.state = "error";
    status.textContent = `Print page failed: ${err.message || err}`;
  }
  console.error(err);
});
