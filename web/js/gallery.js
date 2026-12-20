/**
 * Lightbox for /gallery/.
 * The photo grid is static HTML. This script does not rebuild it.
 * Originals live in web/media/gallery/. The grid uses a 5:4 JPEG in
 * web/media/gallery-thumbs/. The lightbox and Original link use data-src.
 *
 * Mount: <div id="gallery-root" data-root="../">…</div>
 * Dialog: #photo-lightbox
 */
(function () {
  const mount = document.getElementById("gallery-root");
  const dialog = document.getElementById("photo-lightbox");
  if (!mount || !dialog) return;

  const root = mount.dataset.root || "./";
  const caption = document.getElementById("photo-lightbox-caption");
  const original = document.getElementById("photo-original");
  const zoom = document.getElementById("photo-zoom");
  const prev = document.getElementById("photo-prev");
  const next = document.getElementById("photo-next");
  const closeBtn = document.getElementById("photo-close");
  const stage = document.getElementById("photo-stage");
  const img = document.getElementById("photo-lightbox-img");
  if (!caption || !original || !zoom || !prev || !next || !closeBtn || !stage || !img) return;

  img.tabIndex = -1;

  mount.querySelectorAll(".photo-card-media img").forEach(armCardSpinner);

  const buttons = [...mount.querySelectorAll(".photo-card")];
  let index = 0;

  prev.hidden = buttons.length < 2;
  next.hidden = buttons.length < 2;
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => show(i));
  });

  closeBtn.addEventListener("click", () => dialog.close());
  prev.addEventListener("click", () => show(index - 1));
  next.addEventListener("click", () => show(index + 1));
  zoom.addEventListener("click", toggleZoom);
  img.addEventListener("click", toggleZoom);

  dialog.addEventListener("close", () => setZoom(false));

  dialog.addEventListener("click", (event) => {
    const rect = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      show(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      show(index - 1);
    }
  });

  function armCardSpinner(img) {
    const media = img.closest(".photo-card-media");
    if (!media || img.complete) return;
    const done = () => media.classList.remove("is-loading");
    media.classList.add("is-loading");
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  }

  function show(i) {
    if (!buttons.length) return;
    index = (i + buttons.length) % buttons.length;
    const button = buttons[index];
    const thumb = button.querySelector("img");
    const cap = button.querySelector(".photo-card-caption");
    const url = button.dataset.src || "";
    setZoom(false);
    img.src = url;
    img.alt = thumb ? thumb.alt : "";
    caption.textContent = cap ? cap.textContent.trim() : (thumb ? thumb.alt : "");
    original.href = url;
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
    if (!dialog.open) dialog.showModal();
    img.focus();
  }

  function toggleZoom() {
    setZoom(!dialog.classList.contains("is-actual"));
  }

  function setZoom(on) {
    dialog.classList.toggle("is-actual", on);
    zoom.setAttribute("aria-pressed", on ? "true" : "false");
    zoom.setAttribute("aria-label", on ? "Fit on screen" : "Actual size");
    const use = zoom.querySelector("use");
    if (use) use.setAttribute("href", `${root}media/icons.svg#${on ? "i-zoom-out" : "i-zoom-in"}`);
  }
})();
