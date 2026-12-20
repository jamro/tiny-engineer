/**
 * Copy buttons: .setup-copy[data-copy-target] → clipboard + icon flash.
 * Icon path taken from existing <use href="…#i-copy"> (hash swapped).
 */
(function () {
  const FAIL_MSG = "Copy failed — select the command and copy manually.";
  const COPIED_MSG = "Copied";

  function statusNote(button) {
    const row = button.closest(".setup-curl-row") || button.parentElement;
    const host = row?.parentElement || button.parentElement;
    if (!host) return null;
    let note = host.querySelector(".setup-copy-fail");
    if (!note) {
      note = document.createElement("p");
      note.className = "setup-copy-fail mono";
      note.setAttribute("role", "status");
      if (row?.nextSibling) host.insertBefore(note, row.nextSibling);
      else host.appendChild(note);
    }
    return note;
  }

  function showCopyFailed(button, field) {
    field?.focus();
    field?.select();
    const note = statusNote(button);
    if (!note) return;
    note.classList.remove("is-ok");
    note.textContent = FAIL_MSG;
    button.setAttribute("aria-label", FAIL_MSG);
    window.setTimeout(() => {
      if (note.textContent === FAIL_MSG) note.textContent = "";
    }, 4000);
  }

  function showCopied(button) {
    const note = statusNote(button);
    if (!note) return;
    note.classList.add("is-ok");
    note.textContent = COPIED_MSG;
    window.setTimeout(() => {
      if (note.textContent === COPIED_MSG) note.textContent = "";
    }, 1200);
  }

  document.querySelectorAll(".setup-copy").forEach((button) => {
    const icon = button.querySelector("use");
    const defaultLabel = button.getAttribute("aria-label") || "Copy";
    button.addEventListener("click", async () => {
      const field = document.getElementById(button.dataset.copyTarget);
      const text = field?.value ?? "";
      let ok = true;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        field?.focus();
        field?.select();
        ok = document.execCommand("copy");
      }
      if (!icon || !ok) {
        if (!ok) {
          showCopyFailed(button, field);
        }
        return;
      }
      button.setAttribute("aria-label", defaultLabel);
      showCopied(button);
      const href = icon.getAttribute("href") || "";
      const base = href.replace(/#.*$/, "");
      icon.setAttribute("href", `${base}#i-check`);
      button.classList.add("is-copied");
      window.setTimeout(() => {
        icon.setAttribute("href", `${base}#i-copy`);
        button.classList.remove("is-copied");
      }, 1200);
    });
  });
})();
