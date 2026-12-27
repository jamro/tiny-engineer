/** Live 3D preview of the current emblem mesh. */

const PREVIEW_DPR_CAP = 2;
const EMBLEM_COLOR = 0xe0b84f;
const EDGE_COLOR = 0x2a2112;
const EDGE_ANGLE = 24;

export function createEmblemPreview(canvas, fallback) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let THREE = null;
  let OrbitControls = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let model = null;
  let raf = 0;
  let inFrame = false;
  let autoSpin = !reduceMotion.matches;
  let dragging = false;
  let ready = false;
  let webglOk = true;
  const lastCamera = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };

  const setFallback = (message) => {
    if (!fallback) return;
    fallback.hidden = !message;
    fallback.textContent = message || "";
  };

  const resize = () => {
    if (!renderer || !camera || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, PREVIEW_DPR_CAP);
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  const cameraMoved = () => {
    if (!camera) return false;
    const moved = Math.hypot(
      camera.position.x - lastCamera.x,
      camera.position.y - lastCamera.y,
      camera.position.z - lastCamera.z,
    ) > 0.002 || Math.hypot(
      camera.quaternion.x - lastCamera.qx,
      camera.quaternion.y - lastCamera.qy,
      camera.quaternion.z - lastCamera.qz,
      camera.quaternion.w - lastCamera.qw,
    ) > 0.0002;
    lastCamera.x = camera.position.x;
    lastCamera.y = camera.position.y;
    lastCamera.z = camera.position.z;
    lastCamera.qx = camera.quaternion.x;
    lastCamera.qy = camera.quaternion.y;
    lastCamera.qz = camera.quaternion.z;
    lastCamera.qw = camera.quaternion.w;
    return moved;
  };

  const frame = () => {
    raf = 0;
    inFrame = true;
    try {
      if (!ready || !renderer || !scene || !camera) return;
      if (controls) controls.update();
      renderer.render(scene, camera);
      const coasting = cameraMoved();
      if (autoSpin || dragging || coasting) raf = requestAnimationFrame(frame);
    } finally {
      inFrame = false;
    }
  };

  const startLoop = () => {
    // OrbitControls fires change inside update(); ignore that or each frame queues another rAF.
    if (raf || inFrame) return;
    raf = requestAnimationFrame(frame);
  };

  async function init() {
    try {
      THREE = await import("three");
      ({ OrbitControls } = await import("three/addons/controls/OrbitControls.js"));
    } catch {
      webglOk = false;
      setFallback("3D preview could not load. The rest of the editor still works.");
      return false;
    }
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      webglOk = false;
      setFallback("WebGL is unavailable. The rest of the editor still works.");
      return false;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
    // Look from -Y so leveled wings (X) read left-right and SVG up (+Y) reads up.
    camera.position.set(0.9, -78, 52);
    camera.up.set(0, 0, 1);
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !reduceMotion.matches;
    controls.dampingFactor = 0.08;
    controls.autoRotate = autoSpin;
    controls.autoRotateSpeed = 1.2;
    controls.target.set(0.9, -4.45, 1.5);
    controls.addEventListener("start", () => {
      startLoop();
      // Wheel zoom fires start with state still idle; only a grab stops the idle spin.
      if (controls.state === -1) return;
      dragging = true;
      autoSpin = false;
      controls.autoRotate = false;
    });
    controls.addEventListener("end", () => {
      dragging = false;
      startLoop();
    });
    controls.addEventListener("change", () => {
      startLoop();
    });
    scene.add(camera);
    const head = new THREE.DirectionalLight(0xfff6e8, 1.15);
    head.position.set(0.2, 0.35, 0.4);
    camera.add(head);
    camera.add(head.target);
    head.target.position.set(0, 0, -1);
    // Low side lights catch vertical walls, so edges stay readable from above and from the sides.
    scene.add(new THREE.AmbientLight(0xffffff, 0.46));
    scene.add(new THREE.HemisphereLight(0xfff4dc, 0x3a3224, 0.7));
    const lights = [
      [36, -28, 64, 0.75],
      [-32, 24, 40, 0.4],
      [48, 36, 52, 0.45],
      [-44, -32, 48, 0.4],
      [70, 0, 16, 0.62],
      [-70, 0, 16, 0.5],
      [0, 70, 16, 0.55],
      [0, -70, 16, 0.55],
      [12, -8, 90, 1.05],
    ];
    for (const [x, y, z, intensity] of lights) {
      const light = new THREE.DirectionalLight(0xffffff, intensity);
      light.position.set(x, y, z);
      scene.add(light);
    }
    ready = true;
    setFallback("");
    resize();
    startLoop();
    return true;
  }

  const clearModel = () => {
    if (!model) return;
    scene.remove(model);
    model.traverse((child) => {
      child.geometry?.dispose();
      child.material?.dispose();
    });
    model = null;
  };

  const geometryFromManifold = (manifoldMesh) => {
    const geometry = new THREE.BufferGeometry();
    const numProp = manifoldMesh.numProp || 3;
    const src = manifoldMesh.vertProperties;
    const tri = manifoldMesh.triVerts;
    // Unweld so computeVertexNormals keeps CAD edges sharp instead of rounding corners.
    const positions = new Float32Array(tri.length * 3);
    for (let i = 0, j = 0; i < tri.length; i += 1, j += 3) {
      const srcOff = tri[i] * numProp;
      positions[j] = src[srcOff];
      positions[j + 1] = src[srcOff + 1];
      positions[j + 2] = src[srcOff + 2];
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  };

  const addPart = (manifoldMesh) => {
    if (!manifoldMesh) return;
    const geometry = geometryFromManifold(manifoldMesh);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: EMBLEM_COLOR,
        metalness: 0.38,
        roughness: 0.38,
        flatShading: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    // Top faces of the ring and logo share one light; dark creases keep the outline readable.
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry, EDGE_ANGLE),
      new THREE.LineBasicMaterial({ color: EDGE_COLOR }),
    );
    model.add(mesh);
    model.add(edges);
  };

  function setModel(parts) {
    if (!ready || !THREE || !scene) return;
    clearModel();
    if (!parts?.blank) {
      renderer.render(scene, camera);
      return;
    }
    model = new THREE.Group();
    addPart(parts.blank);
    addPart(parts.logo);
    addPart(parts.bridges);
    scene.add(model);
    startLoop();
  }

  reduceMotion.addEventListener("change", () => {
    if (!reduceMotion.matches) return;
    autoSpin = false;
    if (controls) {
      controls.autoRotate = false;
      controls.enableDamping = false;
    }
    if (renderer && scene && camera) renderer.render(scene, camera);
  });

  window.addEventListener("resize", () => {
    resize();
    if (renderer && scene && camera) renderer.render(scene, camera);
  });

  if (typeof ResizeObserver !== "undefined" && canvas) {
    const observer = new ResizeObserver(() => {
      resize();
      if (renderer && scene && camera) renderer.render(scene, camera);
    });
    observer.observe(canvas);
  }

  return {
    init,
    setModel,
    webglAvailable: () => webglOk,
  };
}
