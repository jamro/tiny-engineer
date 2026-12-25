/**
 * Shared 3D print-file preview and download helpers.
 * Print (and later pages) attach STL thumbs with createPreviewPool, bind the
 * pause control with bindPrintMotion, and build 3MF/STL links with
 * appendPrintDownloads. Three.js and each STL load when a thumb is near the
 * viewport, so the parts list paints without the 2 MB module graph.
 */

const hexColor = (hex, fallback = 0x888888) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  return m ? parseInt(m[1], 16) : fallback;
};

/** Cap DPR so many thumbs stay cheap on 3× phones. */
const PREVIEW_DPR_CAP = 2;
/** Logical (CSS) edge of each square thumb bitmap. */
const PREVIEW_CSS_SIZE = 288;

const previewDpr = () =>
  Math.min(window.devicePixelRatio || 1, PREVIEW_DPR_CAP);

/** How far ahead of the viewport a thumb may start its STL. */
const PREVIEW_NEAR = "480px";

/** Shared WebGL → 2D canvas thumbs (one context, many views). */
export function createPreviewPool() {
  const geomCache = new Map();
  const views = new Map();
  let THREE = null;
  let loader = null;
  let threePromise = null;
  let renderer = null;
  let webglOk = true;
  let raf = 0;
  let spin = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const STILL_ANGLE = 0.7;

  const loadThree = () => {
    if (!threePromise) {
      threePromise = Promise.all([
        import("three"),
        import("three/addons/loaders/STLLoader.js"),
      ]).then(([threeNs, stl]) => {
        THREE = threeNs;
        loader = new stl.STLLoader();
        return THREE;
      });
    }
    return threePromise;
  };

  const ensureRenderer = () => {
    if (renderer || !webglOk || !THREE) return renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
      // Bitmaps already include DPR (see sizePreviewCanvas). Keep pixelRatio
      // at 1 so setSize(w,h) matches the 2D thumb buffer 1:1 — otherwise
      // drawImage crops to the top-left 1/dpr² of the scene on retina.
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.style.position = "fixed";
      renderer.domElement.style.left = "-9999px";
      renderer.domElement.style.top = "0";
      renderer.domElement.style.pointerEvents = "none";
      renderer.domElement.setAttribute("aria-hidden", "true");
      document.body.appendChild(renderer.domElement);
    } catch {
      webglOk = false;
      renderer = null;
    }
    return renderer;
  };

  const sizePreviewCanvas = (canvas) => {
    const dpr = previewDpr();
    const px = Math.max(1, Math.round(PREVIEW_CSS_SIZE * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
  };

  const loadGeometry = (url) => {
    if (geomCache.has(url)) return geomCache.get(url);
    const promise = new Promise((resolve, reject) => {
      loader.load(
        url,
        (geom) => {
          // Print STLs are Z-up (bed plane); Three.js cameras assume Y-up.
          geom.rotateX(-Math.PI / 2);
          geom.computeVertexNormals();
          geom.center();
          geom.computeBoundingSphere();
          resolve(geom);
        },
        undefined,
        reject,
      );
    });
    geomCache.set(url, promise);
    return promise;
  };

  const tick = (now) => {
    raf = 0;
    const r = ensureRenderer();
    if (!r) return;
    let any = false;
    for (const view of views.values()) {
      if (!view.active || !view.root || !view.ctx) continue;
      any = true;
      // Part + bed grid spin together, unless paused or reduced motion.
      view.root.rotation.y = spin ? now * 0.00045 : STILL_ANGLE;
      sizePreviewCanvas(view.canvas);
      const w = view.canvas.width;
      const h = view.canvas.height;
      // pixelRatio is 1 → drawing buffer === w×h === thumb bitmap.
      r.setSize(w, h, false);
      r.setClearColor(0x161616, 1);
      r.render(view.scene, view.camera);
      view.ctx.clearRect(0, 0, w, h);
      view.ctx.drawImage(r.domElement, 0, 0, w, h);
    }
    if (any && spin) raf = requestAnimationFrame(tick);
  };

  const requestTick = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };

  const setPlaying = (on) => {
    spin = on;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    requestTick();
  };

  const showLoading = (host) => {
    host.classList.remove("is-fallback");
    host.classList.add("is-loading");
    if (host.querySelector(".print-preview-spinner")) return;
    const spinner = document.createElement("span");
    spinner.className = "print-preview-spinner";
    spinner.setAttribute("role", "status");
    spinner.setAttribute("aria-label", "Loading preview");
    host.replaceChildren(spinner);
  };

  const showFallback = (host, swatch, label) => {
    host.classList.remove("is-loading");
    host.replaceChildren();
    host.classList.add("is-fallback");
    const sw = document.createElement("span");
    sw.className = "print-preview-swatch";
    sw.style.background = swatch || "#555";
    sw.title = label || "";
    host.appendChild(sw);
  };

  const isDarkSwatch = (color) => {
    const hex = String(color || "").toLowerCase();
    if (hex === "#262624" || hex === "262624") return true;
    const n = hexColor(color, 0xffffff);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return (r + g + b) / 3 < 70;
  };

  /**
   * Shared printer-bed size (mm) for every thumb — largest stock part footprint
   * is ~120×145 (Desk); 180 leaves margin and keeps scale comparable.
   * Grid look matches assembly `GridHelper` (colors + dark stage).
   */
  const BED_SIZE = 180;
  // 10 mm cells — denser than assembly's 20 mm so thumbs still read the mesh.
  const BED_DIVISIONS = 18;

  /** Same framing for every preview so the XY grid reads the same size. */
  const fitCameraToBed = (camera, bedSize = BED_SIZE) => {
    const center = new THREE.Vector3(0, bedSize * 0.12, 0);
    const dist = bedSize * 1.55;
    const dir = new THREE.Vector3(1.05, 0.72, 1.2).normalize();
    camera.position.copy(center).addScaledVector(dir, dist);
    camera.near = Math.max(dist / 200, 0.01);
    camera.far = dist * 200;
    camera.lookAt(center);
    camera.updateProjectionMatrix();
  };

  /**
   * Same GridHelper palette as assembly/stage.js on XZ (printer XY after STL rotate).
   * Fixed world size for every preview.
   */
  const makeBedGrid = () => {
    const grid = new THREE.GridHelper(
      BED_SIZE,
      BED_DIVISIONS,
      0x34342e,
      0x262622,
    );
    grid.position.y = 0;
    return grid;
  };

  const disposeGrid = (grid) => {
    if (!grid) return;
    grid.geometry?.dispose();
    const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const mat of mats) mat?.dispose();
  };

  const isCopperSwatch = (color) => {
    const hex = String(color || "").toLowerCase();
    return (
      hex === "#c08a3e" ||
      hex === "#d4a84b" ||
      hex === "#dbb24a" ||
      hex === "c08a3e" ||
      hex === "d4a84b"
    );
  };

  const displayColor = (color) => {
    const hex = String(color || "").toLowerCase();
    if (!hex || hex === "#7a7a72") return "#8a8a82"; // testers — mid grey on dark stage
    if (isDarkSwatch(color)) return "#3a3a38"; // lift black parts off dark clear
    // Vivid silk-gold on the dark stage (reads warmer than CAD copper).
    if (isCopperSwatch(color)) return "#e0b84f";
    return color;
  };

  const attach = (host, { url, color, label }) => {
    if (!host) return () => {};

    let dropped = false;
    let started = false;
    const dark = isDarkSwatch(color);
    host.classList.toggle("is-dark-part", dark);

    const view = {
      host,
      canvas: null,
      ctx: null,
      scene: null,
      camera: null,
      root: null,
      mesh: null,
      grid: null,
      active: false,
      color,
      label,
      url,
    };
    views.set(host, view);

    const fail = () => {
      if (dropped || !views.has(host)) return;
      showFallback(host, color, label);
      io.disconnect();
      views.delete(host);
    };

    const mountMesh = (geom) => {
      if (dropped || !views.has(host) || !view.scene) return;
      const copper = isCopperSwatch(color);
      const mat = new THREE.MeshStandardMaterial({
        color: hexColor(displayColor(color)),
        metalness: copper ? 0.55 : dark ? 0.08 : 0.1,
        roughness: copper ? 0.32 : dark ? 0.62 : 0.55,
      });
      const mesh = new THREE.Mesh(geom.clone(), mat);
      // geom.center() → lift so the part sits on the shared bed (y = 0).
      const box = new THREE.Box3().setFromObject(mesh);
      mesh.position.y = -box.min.y;

      const grid = makeBedGrid();
      const root = new THREE.Group();
      root.add(grid);
      root.add(mesh);
      view.scene.add(root);

      fitCameraToBed(view.camera);
      view.root = root;
      view.mesh = mesh;
      view.grid = grid;
      host.classList.remove("is-loading");
      host.replaceChildren(view.canvas);
      requestTick();
    };

    const begin = () => {
      if (started || dropped) return;
      started = true;
      showLoading(host);
      loadThree()
        .then(() => {
          if (dropped || !views.has(host)) return null;
          if (!ensureRenderer()) {
            fail();
            return null;
          }
          const canvas = document.createElement("canvas");
          canvas.className = "print-preview-canvas";
          sizePreviewCanvas(canvas);
          canvas.setAttribute("aria-hidden", "true");
          view.canvas = canvas;
          view.ctx = canvas.getContext("2d");

          const scene = new THREE.Scene();
          // Match assembly stage: dark clear + GridHelper bed.
          scene.background = new THREE.Color(0x161616);
          const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 5000);
          scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a34, 1.4));
          const key = new THREE.DirectionalLight(0xfff4e6, 1.6);
          key.position.set(2.4, 3.4, 4.2);
          const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
          fill.position.set(-2.8, 1.4, -1.6);
          const rim = new THREE.DirectionalLight(0xffffff, 0.35);
          rim.position.set(-1.4, 2.6, -3.2);
          scene.add(key, fill, rim);
          view.scene = scene;
          view.camera = camera;
          return loadGeometry(url);
        })
        .then((geom) => {
          if (geom) mountMesh(geom);
        })
        .catch(() => fail());
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          view.active = entry.isIntersecting;
          if (!entry.isIntersecting) continue;
          begin();
          requestTick();
        }
      },
      { rootMargin: PREVIEW_NEAR, threshold: 0.05 },
    );
    io.observe(host);

    return () => {
      dropped = true;
      host.classList.remove("is-loading");
      io.disconnect();
      if (view.mesh) {
        view.mesh.geometry.dispose();
        view.mesh.material.dispose();
      }
      disposeGrid(view.grid);
      if (view.root && view.scene) view.scene.remove(view.root);
      views.delete(host);
    };
  };

  return {
    attach,
    setPlaying,
    playing: () => spin,
    webglAvailable: () => webglOk && !!ensureRenderer(),
  };
}

/** Pause / play control for preview spin (`aria-pressed`, pause/play icon). */
export function bindPrintMotion(previews, motionBtn) {
  const paintMotion = () => {
    if (!motionBtn) return;
    const playing = previews.playing();
    motionBtn.setAttribute("aria-pressed", playing ? "true" : "false");
    motionBtn.setAttribute("aria-label", playing ? "Pause previews" : "Play previews");
    const use = motionBtn.querySelector("use");
    if (use) {
      const href = use.getAttribute("href") || "";
      const hash = href.indexOf("#");
      const base = hash < 0 ? href : href.slice(0, hash);
      use.setAttribute("href", `${base}#${playing ? "i-pause" : "i-play"}`);
    }
  };
  paintMotion();
  motionBtn?.addEventListener("click", () => {
    previews.setPlaying(!previews.playing());
    paintMotion();
  });
}

/** Relative href under a files directory. */
export function relFile(filesBase, name) {
  const base = filesBase.endsWith("/") ? filesBase : `${filesBase}/`;
  return base + name;
}

/** Prefix to web/ from the current page (`data-root` on the site header). */
export function siteRoot() {
  const root =
    document.querySelector(".site-header")?.getAttribute("data-root") || "./";
  return root.endsWith("/") ? root : `${root}/`;
}

/** Download sprite from the header `data-root`, not a hardcoded `../../`. */
export function printDownloadIconHref() {
  return `${siteRoot()}media/icons.svg#i-download`;
}

/**
 * One 3MF or STL download anchor. Pass `servoId` on the Print page;
 * omit it when the event should not carry a servo key.
 * `iconHref` defaults to the sprite path from the header `data-root`.
 */
export function makePrintDownloadLink({
  fileName,
  filesBase,
  format,
  partId,
  servoId,
  iconHref = printDownloadIconHref(),
}) {
  const a = document.createElement("a");
  // Same size; 3MF primary green, STL secondary via print-dl--stl.
  a.className =
    format === "3mf"
      ? "shop-item-buy print-dl"
      : "shop-item-buy print-dl print-dl--stl";
  a.href = relFile(filesBase, fileName);
  a.download = fileName;
  a.title = `Download ${fileName}`;
  a.setAttribute("data-umami-event", "print-download");
  a.setAttribute("data-umami-event-id", partId);
  a.setAttribute("data-umami-event-format", format);
  if (servoId) a.setAttribute("data-umami-event-servo", servoId);
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("class", "icon");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", iconHref);
  icon.appendChild(use);
  const span = document.createElement("span");
  span.textContent = format.toUpperCase();
  a.appendChild(icon);
  a.appendChild(span);
  return a;
}

/** Append 3MF then STL download links for a part's files map. */
export function appendPrintDownloads(
  actions,
  { files, filesBase, partId, servoId, iconHref },
) {
  for (const fmt of ["3mf", "stl"]) {
    const name = files?.[fmt];
    if (!name) continue;
    actions.appendChild(
      makePrintDownloadLink({
        fileName: name,
        filesBase,
        format: fmt,
        partId,
        servoId,
        iconHref,
      }),
    );
  }
}
