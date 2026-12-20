/**
 * Shop checklist behavior. The part list lives in web/build/shop/index.html.
 * This script restores checks, the progress counters, and the servo row.
 * The print stage reads tiny-engineer.shop.servo.
 */
import { read, write, loadChecked, saveChecked } from "./storage.js";

(function () {
  const SERVO_KEY = "tiny-engineer.shop.servo";
  const CHECKED_KEY = "tiny-engineer.shop.checked";

  const el = (id) => document.getElementById(id);
  let checked = loadChecked(CHECKED_KEY);

  const bindImageFallback = (img, altText, checkNow) => {
    img.onerror = () => {
      img.onerror = null;
      img.removeAttribute("src");
      img.alt = altText || "Image unavailable";
      img.classList.add("shop-img-fallback");
    };
    if (checkNow && img.complete && img.naturalWidth === 0) img.onerror();
  };

  const progressLabel = (done, total) => {
    if (!total) return "";
    if (done >= total) return "✓ done";
    return `${done}/${total}`;
  };

  const laneSections = () => [...document.querySelectorAll("[data-lane]")];

  const laneProgress = (section) => {
    const boxes = [...section.querySelectorAll(".shop-item-check")];
    const done = boxes.filter((box) => box.checked).length;
    return { done, total: boxes.length };
  };

  const allCheckProgress = () => {
    let done = 0;
    let total = 0;
    laneSections().forEach((section) => {
      const p = laneProgress(section);
      done += p.done;
      total += p.total;
    });
    return { done, total };
  };

  const updateContinueWarn = () => {
    const warn = el("shop-continue-warn");
    if (!warn) return;
    const { done, total } = allCheckProgress();
    if (!total || done >= total) {
      warn.hidden = true;
      warn.textContent = "";
      return;
    }
    const board = document.querySelector('[data-lane="now"]');
    const boardProgress = board ? laneProgress(board) : { done: 0, total: 0 };
    const boardDone = !boardProgress.total || boardProgress.done >= boardProgress.total;
    const left = total - done;
    const bits = [];
    if (!boardDone) bits.push("board order still unmarked");
    bits.push(`${left} shopping check${left === 1 ? "" : "s"} left`);
    warn.textContent =
      "You can still continue — " +
      bits.join("; ") +
      ". Buy the board when you are ready.";
    warn.hidden = false;
  };

  const updateCheckProgress = () => {
    const { done, total } = allCheckProgress();
    const overall = el("shop-check-progress");
    if (overall) {
      overall.textContent = total ? `· checks ${done}/${total}` : "";
      overall.classList.toggle("is-complete", total > 0 && done >= total);
    }

    laneSections().forEach((section) => {
      const id = section.dataset.lane;
      const badge = section.querySelector(`[data-lane-progress="${id}"]`);
      const p = laneProgress(section);
      if (badge) {
        badge.textContent = progressLabel(p.done, p.total);
        badge.hidden = !p.total;
        badge.classList.toggle("is-complete", p.total > 0 && p.done >= p.total);
      }
      const meta = document.querySelector(`[data-timeline-meta="${id}"]`);
      const complete = p.total > 0 && p.done >= p.total;
      if (meta) {
        meta.textContent = progressLabel(p.done, p.total);
        meta.closest(".shop-order-timeline-item")?.classList.toggle("is-complete", complete);
      }
    });

    const continueMeta = document.querySelector('[data-timeline-meta="continue"]');
    if (continueMeta) {
      const ready = total > 0 && done >= total;
      continueMeta.textContent = ready ? "✓ ready" : "…";
      continueMeta.closest(".shop-order-timeline-item")?.classList.toggle("is-complete", ready);
    }

    updateContinueWarn();
  };

  const paintBox = (box) => {
    const id = box.id.replace(/^shop-check-/, "");
    const on = checked.has(id);
    box.checked = on;
    const mark = box.parentElement?.querySelector(".shop-card-check");
    if (mark) mark.hidden = !on;
    const row = box.closest(".shop-item");
    if (row) row.classList.toggle("is-done", on);
    else box.closest("#shop-step-board")?.classList.toggle("is-done", on);
  };

  const servoSelect = document.querySelector(".shop-servo-model-select");

  const servoOption = (id) =>
    servoSelect?.querySelector(`option[value="${CSS.escape(id)}"]`) || null;

  const applyServo = (id) => {
    const opt = servoOption(id);
    if (!opt) return;
    servoSelect.value = id;
    const label = opt.dataset.label || "";
    const size = opt.dataset.size || "";
    const kind = opt.dataset.kind === "standard" ? "Standard build. " : "Compact build. ";
    const row = document.querySelector('[data-item-id="servo"]');
    const name = row?.querySelector("[data-servo-name]");
    if (name) name.textContent = label;
    const notes = row?.querySelector("[data-servo-notes]");
    if (notes) notes.textContent = `${kind}Robot ${size}. Five identical — never mix.`;
    const img = row?.querySelector("[data-servo-image]");
    if (img) {
      img.classList.remove("shop-img-fallback");
      bindImageFallback(img, label, false);
      if (opt.dataset.image) img.src = opt.dataset.image;
      img.alt = label;
    }
    const buy = row?.querySelector("[data-servo-buy]");
    if (buy) {
      if (opt.dataset.url) buy.href = opt.dataset.url;
      buy.setAttribute("data-umami-event-servo", id);
    }
    const box = row?.querySelector(".shop-item-check");
    if (box) box.setAttribute("aria-label", `Mark ${label} as ordered or owned`);
    write(SERVO_KEY, id);
  };

  document.querySelectorAll(".shop-item-photo, .shop-jlcpcb-media img").forEach((img) => {
    bindImageFallback(img, img.alt, true);
  });

  document.querySelectorAll(".shop-item-check").forEach((box) => {
    paintBox(box);
    box.addEventListener("change", () => {
      const id = box.id.replace(/^shop-check-/, "");
      if (box.checked) checked.add(id);
      else checked.delete(id);
      saveChecked(checked, CHECKED_KEY);
      paintBox(box);
      updateCheckProgress();
    });
  });

  document.querySelectorAll("[data-item-id] a.shop-item-buy, [data-item-id] a.btn").forEach((link) => {
    const id = link.closest("[data-item-id]")?.dataset.itemId;
    if (!id) return;
    link.setAttribute("data-umami-event", "shop-buy");
    link.setAttribute("data-umami-event-id", id);
  });

  const savedServo = read(SERVO_KEY);
  applyServo(servoOption(savedServo) ? savedServo : "sg90");
  servoSelect?.addEventListener("change", () => {
    applyServo(servoSelect.value);
    window.umami?.track("shop-servo", { id: servoSelect.value });
  });
  if (servoSelect) servoSelect.disabled = false;

  document.querySelectorAll(".shop-item-tips-btn").forEach((btn) => {
    const panel = document.getElementById(btn.getAttribute("aria-controls") || "");
    if (!panel) return;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      const open = panel.hasAttribute("hidden");
      if (open) panel.removeAttribute("hidden");
      else panel.setAttribute("hidden", "");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });

  document.querySelectorAll(".shop-order-timeline-item").forEach((link) => {
    link.addEventListener("click", (ev) => {
      const id = (link.getAttribute("href") || "").replace(/^#/, "");
      const target = document.getElementById(id);
      if (!target) return;
      ev.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      history.replaceState(null, "", `#${id}`);
    });
  });

  const clearBtn = el("shop-clear-checks");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      checked = new Set();
      saveChecked(checked, CHECKED_KEY);
      document.querySelectorAll(".shop-item-check").forEach(paintBox);
      updateCheckProgress();
    });
  }

  updateCheckProgress();

  requestAnimationFrame(() => {
    const id = (location.hash || "").replace(/^#/, "");
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ behavior: "auto", block: "start" });
  });
})();
