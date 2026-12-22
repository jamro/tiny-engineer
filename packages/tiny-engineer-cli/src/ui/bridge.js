// Maps the robot's HTTP API onto USB serial ops, so the web control panel the
// firmware serves over Wi-Fi also works for a USB-only robot.

/**
 * @typedef {Record<string, unknown>} Json
 * @typedef {(op: string, fields?: Json, opts?: { robotTimeoutMs?: number }) => Promise<Json>} SerialRequest
 * @typedef {(opts: { path: string, name: string }) => Promise<Json>} SerialPlay
 * @typedef {{ method: string, path: string, query?: URLSearchParams, body?: unknown }} BridgeRequest
 * @typedef {{ status: number, json: Json }} BridgeReply
 */

/** Paths that serve the control panel page itself. */
export const PAGE_PATHS = new Set([
  "/",
  "/animations",
  "/servo",
  "/tests",
  "/extensions",
  "/actions",
  "/api",
  "/config",
]);

// The robot answers a serial op within 3 s unless told otherwise. These ops
// move hardware or write flash before they answer.
const SLOW_MS = 60_000;
const MOVE_MS = 30_000;
const SAVE_MS = 10_000;

const TESTS = new Map([
  ["/test/audio", "audio"],
  ["/test/audio/bell", "bell"],
  ["/test/screen", "screen"],
  ["/test/movement", "movement"],
  ["/test/led", "led"],
]);

const SETUP_PATHS = new Set(["/setup/servo", "/setup/led", "/setup/audio", "/setup/oled"]);

// Settings that firmware from before the full serial settings ops can save,
// when it also reports them. It drops every other field without an error.
const LEGACY_SET_FIELDS = new Set([
  "volume",
  "serial_log",
  "welcome",
  "mic",
  "mic_data_pin",
  "mic_ptt_pin",
  "link_mode",
  "eyes_style",
  "hostname",
  "lcd1602",
  "lcd1602_backlight_sleep",
  "lcd1602_welcome_hello",
  "lcd1602_boot",
  "lcd1602_line1",
  "lcd1602_line2",
]);

// What that firmware leaves out of settings.get and health; the panel reads them.
const LEGACY_SETTINGS = {
  push_button: false,
  push_button_pin: 20,
  mic: false,
  mic_data_pin: 6,
  mic_ptt_pin: 7,
  face_pose: [],
  wifi_networks: [],
};
const LEGACY_HEALTH = {
  heap_size: 0,
  cpu_temp_c: null,
  wifi: { connected: false, ip: "", rssi: 0, hostname: "" },
};

const LEGACY_PROBE_TTL_MS = 30_000;

/** @param {unknown} value */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {number} status
 * @param {string} error
 * @returns {BridgeReply}
 */
const refuse = (status, error) => ({ status, json: { ok: false, error } });

/**
 * @param {Json} reply
 * @returns {boolean}
 */
const unknownOp = (reply) => reply.ok === false && reply.error === "unknown op";

/**
 * A serial reply as the HTTP API would give it: `code` becomes the status.
 * @param {Json} reply
 * @param {Json} [extra] fields the HTTP reply has and the serial one lacks
 * @returns {BridgeReply}
 */
function fromSerial(reply, extra = {}) {
  const { code, ...rest } = reply;
  const ok = rest.ok !== false;
  const status = typeof code === "number" && code >= 100 && code <= 599 ? code : ok ? 200 : 500;
  return { status, json: ok ? { ...rest, ok: true, ...extra } : { ...rest, ok: false } };
}

/**
 * @param {string} op
 * @returns {BridgeReply}
 */
const needsNewerFirmware = (op) =>
  refuse(501, `the robot firmware is too old for this over USB (serial op ${op}); update the firmware`);

/**
 * @param {{ request: SerialRequest, play?: SerialPlay, now?: () => number }} deps
 */
export function createBridge({ request, play, now = Date.now }) {
  /** @type {{ legacy: boolean, at: number } | null} */
  let probe = null;
  // Firmware without anim.get cannot say what it plays; this is the last pose set here.
  let lastAnimation = "none";

  /** True when the firmware predates the serial ops the panel needs. */
  async function legacyFirmware() {
    if (probe && (!probe.legacy || now() - probe.at < LEGACY_PROBE_TTL_MS)) {
      return probe.legacy;
    }
    const reply = await request("anim.get");
    // A robot in setup refuses every op, which says nothing about its firmware.
    if (reply.ok === false && !unknownOp(reply)) return false;
    probe = { legacy: unknownOp(reply), at: now() };
    return probe.legacy;
  }

  /**
   * @param {string} op
   * @param {Json} [fields]
   * @param {{ robotTimeoutMs?: number, extra?: Json }} [opts]
   * @returns {Promise<BridgeReply>}
   */
  async function forward(op, fields = {}, { robotTimeoutMs, extra } = {}) {
    const reply = await request(op, fields, robotTimeoutMs ? { robotTimeoutMs } : undefined);
    return unknownOp(reply) ? needsNewerFirmware(op) : fromSerial(reply, extra);
  }

  async function auth() {
    const sync = await request("sync");
    const provisioning = sync.provisioning === true;
    /** @type {Json} */
    let health = {};
    if (!provisioning) {
      health = await request("health");
      if (health.ok === false) return fromSerial(health);
    }
    return {
      status: 200,
      json: {
        ok: true,
        version: typeof health.version === "string" ? health.version : "",
        // Serial has no Bearer auth: the USB cable is the credential.
        required: false,
        wifi_configured: health.wifi_configured === true,
        link_mode: typeof sync.link_mode === "string" ? sync.link_mode : "",
        provisioning,
      },
    };
  }

  async function health() {
    const reply = await request("health");
    return reply.ok === false ? fromSerial(reply) : fromSerial({ ...LEGACY_HEALTH, ...reply });
  }

  async function settingsGet() {
    const reply = await request("settings.get");
    return reply.ok === false ? fromSerial(reply) : fromSerial({ ...LEGACY_SETTINGS, ...reply });
  }

  /**
   * Old firmware saves a few fields and drops the rest in silence. Send it only
   * what changed, and refuse a change it would drop.
   * @param {Json} body
   * @returns {Promise<BridgeReply>}
   */
  async function legacySettingsSet(body) {
    const current = await request("settings.get");
    if (current.ok === false) return fromSerial(current);

    /** @type {Json} */
    const changed = {};
    for (const [key, value] of Object.entries(body)) {
      if (JSON.stringify(current[key]) === JSON.stringify(value)) continue;
      if (!LEGACY_SET_FIELDS.has(key) || !(key in current)) {
        return refuse(
          501,
          `the robot firmware is too old to save ${key} over USB; update the firmware`,
        );
      }
      changed[key] = value;
    }

    if (Object.keys(changed).length > 0) {
      const saved = await request("settings.set", changed, { robotTimeoutMs: SAVE_MS });
      if (saved.ok === false) return fromSerial(saved);
    }
    return settingsGet();
  }

  /**
   * @param {unknown} body
   * @returns {Promise<BridgeReply>}
   */
  async function settingsSet(body) {
    if (!isObject(body)) return refuse(400, "body must be a JSON object");
    const fields = /** @type {Json} */ (body);
    // `op` would replace the op name in the serial request.
    if ("op" in fields) return refuse(400, "unknown field op");
    if (Object.keys(fields).length === 0) return refuse(400, "send at least one setting");
    if (await legacyFirmware()) return legacySettingsSet(fields);
    return forward("settings.set", fields, { robotTimeoutMs: SAVE_MS });
  }

  async function animGet() {
    const reply = await request("anim.get");
    if (unknownOp(reply)) return { status: 200, json: { ok: true, animation: lastAnimation } };
    return fromSerial(reply);
  }

  /**
   * @param {BridgeRequest} req
   * @returns {Promise<BridgeReply>}
   */
  async function animSet(req) {
    const form = isObject(req.body) ? /** @type {Json} */ (req.body).name : undefined;
    const name = req.query?.get("name") ?? (typeof form === "string" ? form : null);
    if (name === null) return refuse(400, "missing name");
    const reply = await forward("anim", { name });
    if (reply.status === 200 && typeof reply.json.animation === "string") {
      lastAnimation = reply.json.animation;
    }
    return reply;
  }

  /**
   * @param {unknown} body
   * @returns {Promise<BridgeReply>}
   */
  async function servo(body) {
    if (!isObject(body)) return refuse(400, "body must be a JSON object");
    const { index, angle } = /** @type {Json} */ (body);
    if (!Number.isInteger(index)) return refuse(400, "invalid index");
    if (typeof angle !== "number") return refuse(400, "invalid angle");
    return forward("servo", { index, angle }, { robotTimeoutMs: MOVE_MS, extra: { test: "servo" } });
  }

  /**
   * @param {string} id
   * @param {string} suffix
   * @param {BridgeRequest} req
   * @returns {Promise<BridgeReply>}
   */
  async function extension(id, suffix, req) {
    if (req.method !== "GET" && req.method !== "POST" && req.method !== "DELETE") {
      return refuse(405, "method not allowed");
    }
    if (req.body !== undefined && !isObject(req.body)) {
      return refuse(400, "body must be a JSON object");
    }
    // These four name the call itself; the firmware strips them from the body too.
    const { op: _op, id: _id, suffix: _suffix, method: _method, ...body } =
      /** @type {Json} */ (req.body ?? {});
    return forward("ext", { ...body, id, suffix, method: req.method }, { robotTimeoutMs: SAVE_MS });
  }

  /**
   * @param {string} name
   * @param {BridgeRequest} req
   * @returns {Promise<BridgeReply>}
   */
  async function playClip(name, req) {
    if (!play) return refuse(501, "play is not available here");
    if (typeof req.body !== "string" || !req.body) return refuse(400, "empty body");
    return fromSerial(await play({ path: req.body, name }));
  }

  /** @type {Record<string, (req: BridgeRequest) => Promise<BridgeReply>>} */
  const routes = {
    "GET /auth": auth,
    "GET /health": health,
    "GET /anim": animGet,
    "POST /anim": animSet,
    "GET /settings": settingsGet,
    "POST /settings": (req) => settingsSet(req.body),
    // After a reset the robot is unprovisioned and refuses settings.get.
    "POST /settings/reset": () => forward("factory_reset", {}, { robotTimeoutMs: SAVE_MS }),
    "PUT /settings/wifi": (req) =>
      Array.isArray(req.body)
        ? forward("settings.wifi", { networks: req.body }, { robotTimeoutMs: SAVE_MS })
        : Promise.resolve(refuse(400, "body must be a JSON array")),
    "GET /settings/actions": () => forward("actions.get"),
    "PUT /settings/actions": (req) =>
      isObject(req.body)
        ? forward(
            "actions.set",
            { actions: /** @type {Json} */ (req.body).actions },
            { robotTimeoutMs: SAVE_MS },
          )
        : Promise.resolve(refuse(400, "body must be a JSON object")),
    "POST /actions/test": (req) =>
      isObject(req.body)
        ? forward(
            "actions.test",
            { type: /** @type {Json} */ (req.body).type },
            { robotTimeoutMs: MOVE_MS },
          )
        : Promise.resolve(refuse(400, "body must be a JSON object")),
    "POST /test/servo": (req) => servo(req.body),
    "POST /servos/park": () => forward("servos_park", {}, { robotTimeoutMs: MOVE_MS }),
  };
  for (const [path, name] of TESTS) {
    routes[`POST ${path}`] = () => forward("test", { name }, { robotTimeoutMs: SLOW_MS });
  }
  for (const path of SETUP_PATHS) {
    // The firmware keeps these to its setup Wi-Fi: they move servos past the saved limits.
    routes[`POST ${path}`] = () => Promise.resolve(refuse(400, "setup only in AP mode"));
  }
  const knownPaths = new Set(Object.keys(routes).map((key) => key.slice(key.indexOf(" ") + 1)));

  return {
    /**
     * True when `handle` reads the body of this request as a WAV file path
     * (the server spools the upload to disk first).
     * @param {string} method
     * @param {string} path
     */
    takesWav(method, path) {
      return method === "POST" && (path === "/play" || path.startsWith("/play/"));
    },

    /**
     * True when the robot's firmware lacks serial ops the panel uses; false
     * also when the robot could not be asked.
     */
    async oldFirmware() {
      try {
        return await legacyFirmware();
      } catch {
        return false;
      }
    },

    /**
     * What the robot is ready for, for the page the server shows.
     * @returns {Promise<{ state: "ready" | "setup" } | { state: "offline", error: string }>}
     */
    async state() {
      try {
        const sync = await request("sync");
        return { state: sync.provisioning === true ? "setup" : "ready" };
      } catch (err) {
        return { state: "offline", error: err instanceof Error ? err.message : String(err) };
      }
    },

    /**
     * @param {BridgeRequest} req
     * @returns {Promise<BridgeReply>}
     */
    async handle(req) {
      try {
        const route = routes[`${req.method} ${req.path}`];
        if (route) return await route(req);
        if (knownPaths.has(req.path)) return refuse(405, "method not allowed");

        const ext = /^\/extensions\/([^/]+)\/([^/]+)$/.exec(req.path);
        if (ext) return await extension(ext[1], ext[2], req);

        const clip = /^\/play(?:\/([^/]+))?$/.exec(req.path);
        if (clip) {
          if (req.method !== "POST") return refuse(405, "method not allowed");
          return await playClip(clip[1] ?? "talking", req);
        }

        return refuse(404, "not found");
      } catch (err) {
        // No robot on USB, the port is busy, or the op timed out.
        return refuse(503, err instanceof Error ? err.message : String(err));
      }
    },
  };
}
