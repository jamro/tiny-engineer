import { ensureDaemon } from "./ensure.js";
import { supervisorInstalled } from "./flags.js";
import { delay } from "./proc.js";

/**
 * @param {string} op
 * @param {Record<string, unknown>} fields
 * @param {{ port?: string | null, configDir?: string, timeoutMs?: number, robotTimeoutMs?: number }} [opts]
 *   `timeoutMs` bounds the whole call. `robotTimeoutMs` is how long the robot
 *   may take to answer the op (the daemon's default is 3 s); it also stretches
 *   the call so the daemon can report the robot's timeout itself.
 */
export async function daemonRobotRequest(op, fields = {}, opts = {}) {
  const conn = await ensureDaemon({ configDir: opts.configDir, port: opts.port ?? null });
  const robotTimeoutMs = opts.robotTimeoutMs;
  try {
    const res = await conn.peer.request(
      "robot.request",
      {
        op,
        fields,
        port: opts.port ?? null,
        ...(robotTimeoutMs ? { timeoutMs: robotTimeoutMs } : {}),
      },
      opts.timeoutMs ?? Math.max(15_000, (robotTimeoutMs ?? 0) + 5000),
    );
    if (typeof res.error === "string") throw new Error(res.error);
    return /** @type {Record<string, unknown>} */ (res.result && /** @type {{ body?: Record<string, unknown> }} */ (res.result).body) ?? {};
  } finally {
    conn.socket.end();
  }
}

/**
 * @param {{ path: string, cues?: string, name?: string, port?: string | null, configDir?: string }} opts
 */
export async function daemonPlay(opts) {
  const conn = await ensureDaemon({ configDir: opts.configDir, port: opts.port ?? null });
  try {
    const res = await conn.peer.request(
      "play",
      {
        path: opts.path,
        ...(opts.cues ? { cues: opts.cues } : {}),
        name: opts.name ?? "talking",
        port: opts.port ?? null,
      },
      11 * 60 * 1000,
    );
    if (typeof res.error === "string") throw new Error(res.error);
    return /** @type {Record<string, unknown>} */ (
      /** @type {{ body?: Record<string, unknown> }} */ (res.result)?.body ?? {}
    );
  } finally {
    conn.socket.end();
  }
}

/**
 * Ordered serial sync probe through the host daemon (auto-start like other serial RPCs).
 * @param {{ candidates: string[], configDir?: string }} opts
 * @returns {Promise<{
 *   ok: boolean,
 *   results: Array<{ path: string, ok: boolean, detail: string, skipped?: boolean }>,
 *   port: string | null,
 * }>}
 */
export async function daemonProbe(opts) {
  const conn = await ensureDaemon({ configDir: opts.configDir });
  try {
    const res = await conn.peer.request(
      "robot.probe",
      { candidates: opts.candidates },
      30_000,
    );
    if (typeof res.error === "string") throw new Error(res.error);
    const wrapped = /** @type {{ body?: {
      ok: boolean,
      results: Array<{ path: string, ok: boolean, detail: string, skipped?: boolean }>,
      port: string | null,
    } }} */ (res.result);
    if (!wrapped || typeof wrapped.body !== "object" || wrapped.body === null) {
      throw new Error("daemon probe returned no body");
    }
    return wrapped.body;
  } finally {
    conn.socket.end();
  }
}

/**
 * @param {{
 *   channel: "serial.events" | "serial.logs" | "serial.audio",
 *   port?: string | null,
 *   configDir?: string,
 *   onLine: (line: string) => void,
 *   onLinkDown?: (reason?: "drop" | "release") => void,
 *   onSubscribed?: () => void,
 *   signal?: AbortSignal,
 * }} opts
 * @returns {Promise<"stop" | "replace" | "drop">}
 */
export async function subscribeOnce(opts) {
  const conn = await ensureDaemon({ configDir: opts.configDir, port: opts.port ?? null });
  if (opts.signal?.aborted) {
    conn.socket.destroy();
    return "stop";
  }

  // Ctrl+C during the subscribe RPC must not wait out the 5000 ms timeout.
  const cancelRequest = () => {
    conn.socket.destroy();
  };
  opts.signal?.addEventListener("abort", cancelRequest);
  /** @type {Record<string, unknown>} */
  let res;
  try {
    res = await conn.peer.request(
      "subscribe",
      { channel: opts.channel, port: opts.port ?? null },
      5000,
    );
  } catch (err) {
    if (opts.signal?.aborted) return "stop";
    throw err;
  } finally {
    opts.signal?.removeEventListener("abort", cancelRequest);
  }
  if (opts.signal?.aborted) {
    conn.socket.destroy();
    return "stop";
  }
  if (typeof res.error === "string") {
    conn.socket.destroy();
    throw new Error(res.error);
  }
  opts.onSubscribed?.();
  return new Promise((resolve) => {
    let settled = false;
    /** @type {(() => void) | null} */
    let onAbort = null;
    const finish = (reason) => {
      if (settled) return;
      settled = true;
      if (onAbort && opts.signal) {
        opts.signal.removeEventListener("abort", onAbort);
        onAbort = null;
      }
      resolve(reason);
    };
    if (opts.signal) {
      if (opts.signal.aborted) {
        conn.socket.destroy();
        finish("stop");
        return;
      }
      onAbort = () => {
        conn.socket.destroy();
        finish("stop");
      };
      opts.signal.addEventListener("abort", onAbort);
    }
    conn.socket.on("close", () => {
      setTimeout(() => finish("drop"), 30);
    });
    conn.socket.on("error", () => {
      setTimeout(() => finish("drop"), 30);
    });
    conn.peer.on((msg) => {
      if (msg.method === "event" && msg.params && /** @type {{ channel?: string }} */ (msg.params).channel === opts.channel) {
        const data = /** @type {{ data?: string }} */ (msg.params).data;
        if (typeof data === "string") opts.onLine(data);
      }
      if (msg.method === "link-down") {
        const reason = /** @type {{ reason?: "drop" | "release" }} */ (msg.params)?.reason;
        opts.onLinkDown?.(reason);
      }
      if (msg.method === "bye") {
        const reason = /** @type {{ reason?: string }} */ (msg.params)?.reason;
        finish(reason === "replace" ? "replace" : "stop");
      }
    });
  });
}

/**
 * @param {{
 *   channel: "serial.events" | "serial.logs" | "serial.audio",
 *   port?: string | null,
 *   configDir?: string,
 *   onLine: (line: string) => void,
 *   onLinkDown?: (reason?: "drop" | "release") => void,
 *   onSubscribed?: () => void,
 *   signal?: AbortSignal,
 *   subscribe?: (opts: {
 *     channel: "serial.events" | "serial.logs" | "serial.audio",
 *     port?: string | null,
 *     configDir?: string,
 *     onLine: (line: string) => void,
 *     onLinkDown?: (reason?: "drop" | "release") => void,
 *     onSubscribed?: () => void,
 *     signal?: AbortSignal,
 *   }) => Promise<"stop" | "replace" | "drop">,
 * }} opts
 */
export async function followDaemonChannel(opts) {
  const subscribe = opts.subscribe ?? ((inner) => subscribeOnce(inner));
  let drops = 0;
  for (;;) {
    if (opts.signal?.aborted) return;
    const reason = await subscribe({
      ...opts,
      onSubscribed() {
        drops = 0;
        opts.onSubscribed?.();
      },
    });
    if (reason === "stop") return;
    if (reason === "replace") {
      drops = 0;
      continue;
    }
    const supervised = Boolean(opts.configDir && supervisorInstalled(opts.configDir));
    if (supervised) {
      drops += 1;
      if (drops > 40) throw new Error("daemon connection lost");
      await delay(30);
      continue;
    }
    drops += 1;
    if (drops > 1) throw new Error("daemon connection lost");
  }
}
