/**
 * Robot photos for /gallery/.
 * Originals live in web/media/gallery/. The grid uses a 5:4 JPEG in
 * web/media/gallery-thumbs/. The lightbox and Original link use the original.
 * Paths in JSON are relative to web/.
 *
 * Mount: <div id="gallery-root" data-root="../"></div>
 * Dialog: #photo-lightbox
 */
(function () {
  const SRC = /^media\/gallery\/[^/]+\.(jpe?g|png|webp)$/i;
  const THUMB = /^media\/gallery-thumbs\/[^/]+\.jpe?g$/i;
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

  let photos = [];
  let index = 0;

  load();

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

  async function load() {
    let data;
    try {
      const res = await fetch(root + "gallery/photos.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("photos.json " + res.status);
      data = await res.json();
      if (!data || !Array.isArray(data.photos)) throw new Error("photos.json photos");
    } catch (err) {
      status(err.message || "Could not load photos.", true);
      return;
    }

    photos = data.photos.filter(validPhoto);
    if (!photos.length) {
      status("No photos yet.", false);
      return;
    }

    const list = document.createElement("ul");
    list.className = "photo-grid";
    list.setAttribute("aria-label", "Robot photos");
    photos.forEach((photo, i) => list.appendChild(card(photo, i)));
    mount.replaceChildren(list);
    prev.hidden = photos.length < 2;
    next.hidden = photos.length < 2;
  }

  function validPhoto(photo) {
    if (!photo || typeof photo !== "object") return false;
    if (typeof photo.src !== "string" || !SRC.test(photo.src) || photo.src.includes("..")) return false;
    if (typeof photo.thumb !== "string" || !THUMB.test(photo.thumb) || photo.thumb.includes("..")) return false;
    if (typeof photo.alt !== "string" || photo.alt.trim() === "") return false;
    if (photo.caption != null && typeof photo.caption !== "string") return false;
    return true;
  }

  function card(photo, i) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "photo-card";
    button.setAttribute("aria-label", (photo.caption || photo.alt).trim());

    const frame = document.createElement("span");
    frame.className = "photo-card-media";
    const image = document.createElement("img");
    image.src = photoUrl(photo.thumb);
    image.alt = "";
    image.decoding = "async";
    image.loading = "lazy";
    if (isSize(photo.thumbWidth) && isSize(photo.thumbHeight)) {
      image.width = photo.thumbWidth;
      image.height = photo.thumbHeight;
    }
    frame.appendChild(image);
    button.appendChild(frame);

    const label = typeof photo.caption === "string" ? photo.caption.trim() : "";
    if (label) {
      const cap = document.createElement("span");
      cap.className = "photo-card-caption";
      cap.textContent = label;
      button.appendChild(cap);
    }

    button.addEventListener("click", () => show(i));
    item.appendChild(button);
    return item;
  }

  function show(i) {
    if (!photos.length) return;
    index = (i + photos.length) % photos.length;
    const photo = photos[index];
    const url = photoUrl(photo.src);
    setZoom(false);
    img.src = url;
    img.alt = photo.alt.trim();
    caption.textContent = (photo.caption || photo.alt).trim();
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

  function photoUrl(src) {
    return new URL(root + src, window.location.href).href;
  }

  function isSize(value) {
    return Number.isInteger(value) && value > 0;
  }

  function status(message, isError) {
    const p = document.createElement("p");
    p.className = isError ? "gallery-status is-error" : "gallery-status";
    p.textContent = message;
    mount.replaceChildren(p);
  }
})();
