import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import WebSocket from "ws";

import { loadEnvFile, mergeEnv } from "./env-file.js";
import { createLiveSession } from "./live.js";
import { createHoldAssembler, parseMicFrame } from "./mic.js";
import { playSocketUrl, startPlay } from "./play.js";
import { socketFault } from "./socket_fault.js";
import { createDownsampler, createUpsampler } from "./resample.js";
import { createTurn } from "./turn.js";

/**
 * @param {string} baseUrl
 * @param {string} token
 */
/** Drop the query so a logged socket URL cannot carry the access token. */
export function redactUrl(value) {
  const parsed = new URL(value);
  parsed.search = "";
  parsed.username = "";
  parsed.password = "";
  return parsed.href;
}

export function robotSocketUrls(baseUrl, token) {
  const url = new URL(baseUrl);
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return {
    mic: `ws://${url.hostname}:81/mic${query}`,
    events: `ws://${url.hostname}:81/events${query}`,
  };
}

/**
 * Clock, milliseconds since the first line, and the gap since the previous line.
 * @param {() => number} [now]
 * @param {() => Date} [clock]
 */
export function createLogStamp(now = () => performance.now(), clock = () => new Date()) {
  const started = now();
  let last = started;
  return (line) => {
    const at = now();
    const elapsed = Math.max(0, Math.round(at - started));
    const delta = Math.max(0, Math.round(at - last));
    last = at;
    const t = clock();
    const hh = String(t.getHours()).padStart(2, "0");
    const mm = String(t.getMinutes()).padStart(2, "0");
    const ss = String(t.getSeconds()).padStart(2, "0");
    const ms = String(t.getMilliseconds()).padStart(3, "0");
    return `${hh}:${mm}:${ss}.${ms} +${elapsed}ms dt=${delta}ms ${line}`;
  };
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {{ log?: (line: string) => void, error?: (line: string) => void }} [io]
 * @returns {{ ok: true, url: string, token: string, key: string } | { ok: false, code: number }}
 */
export function readConfig(env, io = {}) {
  const error = io.error ?? (() => {});
  const url = env.TINY_ENGINEER_URL ?? "";
  const key = env.OPENAI_API_KEY ?? "";
  const token = env.TINY_ENGINEER_TOKEN ?? "";
  if (!url || !key) {
    error("Set TINY_ENGINEER_URL and OPENAI_API_KEY.");
    return { ok: false, code: 1 };
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    error("TINY_ENGINEER_URL is not a URL.");
    return { ok: false, code: 1 };
  }
  if (parsed.protocol !== "http:") {
    error("TINY_ENGINEER_URL must use http.");
    return { ok: false, code: 1 };
  }
  return { ok: true, url, token, key };
}

/**
 * @param {{
 *   env: NodeJS.ProcessEnv,
 *   log?: (line: string) => void,
 *   error?: (line: string) => void,
 *   openLive?: typeof createLiveSession,
 *   openPlay?: typeof startPlay,
 *   connect?: (urls: { mic: string, events: string }) => {
 *     close: () => void,
 *     emitFrame?: (frame: Buffer) => void,
 *     emitEvent?: (event: object) => void,
 *   },
 *   bindSignal?: (name: string, fn: () => void) => void,
 *   WebSocketImpl?: new (url: string) => WebSocket,
 * }} options
 * @returns {Promise<number>}
 */
export function runSession(options) {
  const stamp = createLogStamp();
  const writeLog = options.log ?? (() => {});
  const writeError = options.error ?? (() => {});
  const log = (line) => writeLog(stamp(line));
  const error = (line) => writeError(stamp(line));
  const config = readConfig(options.env, { error });
  if (!config.ok) return Promise.resolve(config.code);

  const urls = robotSocketUrls(config.url, config.token);
  const openLive = options.openLive ?? ((opts) => createLiveSession({ ...opts, WebSocketImpl: WebSocket }));
  const openPlay = options.openPlay ?? startPlay;
  const assembler = createHoldAssembler();
  const up = createUpsampler();
  const down = createDownsampler();
  /** @type {{ finish: () => Promise<unknown> } | null} */
  let activePlay = null;
  let stopping = false;
  /** @type {(code: number) => void} */
  let resolveCode = () => {};
  const done = new Promise((resolve) => {
    resolveCode = resolve;
  });

  function finish(code) {
    if (stopping) return;
    stopping = true;
    robot.close();
    if (activePlay) void activePlay.finish();
    live.close();
    resolveCode(code);
  }

  /** @type {ReturnType<typeof createTurn>} */
  let turn;

  const live = openLive({
    apiKey: config.key,
    log,
    onPcm(samples) {
      turn.reply(samples);
    },
    onClose() {
      error("live closed");
      finish(1);
    },
  });

  turn = createTurn({
    live,
    log,
    openPlay() {
      log(`play connect ${redactUrl(playSocketUrl(config.url, config.token))}`);
      const play = openPlay({ baseUrl: config.url, token: config.token || null, log });
      activePlay = play;
      const original = play.finish.bind(play);
      play.finish = () => {
        if (activePlay === play) activePlay = null;
        return original();
      };
      return play;
    },
    resampleUp: (samples) => up.process(samples),
    resampleDown: (samples) => down.process(samples),
    schedule: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (timer) => clearTimeout(timer),
    onPlayError(result) {
      error(`play failed: ${result.status}${result.error ? ` ${result.error}` : ""}`);
    },
  });

  function onFrame(frame) {
    let parsed;
    try {
      parsed = parseMicFrame(frame);
    } catch {
      error("mic frame ignored");
      return;
    }
    if (parsed.sequence === 0 || parsed.sequence % 25 === 0) {
      log(`mic seq=${parsed.sequence} samples=${parsed.samples.length}`);
    }
    const held = assembler.push(parsed);
    turn.audio(held.samples);
  }

  /** @param {object} event */
  function onEvent(event) {
    if (!event || typeof event !== "object") return;
    if (typeof event.type === "string") log(`event ${event.type}`);
    if (event.type === "mic.down") {
      assembler.reset();
      turn.down();
    } else if (event.type === "mic.up") {
      turn.up();
    }
  }

  const connect =
    options.connect ??
    ((endpoints) => {
      const WS = options.WebSocketImpl ?? WebSocket;
      const mic = new WS(endpoints.mic);
      const events = new WS(endpoints.events);
      watchSocket("mic", mic);
      watchSocket("events", events);
      mic.on("message", (data) => {
        onFrame(Buffer.isBuffer(data) ? data : Buffer.from(data));
      });
      events.on("message", (data) => {
        try {
          onEvent(JSON.parse(data.toString()));
        } catch {
          // ignore non-JSON event frames
        }
      });
      return {
        close() {
          mic.close();
          events.close();
        },
      };
    });

  let robotDown = false;

  /**
   * @param {string} name
   * @param {WebSocket} socket
   */
  function watchSocket(name, socket) {
    socket.on("open", () => log(`${name} open`));
    socket.on("error", (err) => {
      const detail = socketFault(err);
      error(`${name} error${detail ? ` ${detail}` : ""}`);
    });
    socket.on("close", (code, reason) => {
      const why = Buffer.isBuffer(reason) ? reason.toString("utf8") : String(reason || "");
      error(`${name} closed ${code ?? ""}${why ? ` ${why}` : ""}`);
      if (stopping || robotDown) return;
      robotDown = true;
      error("robot down, no reconnect");
    });
  }

  const robot = connect(urls);
  robot.emitFrame = onFrame;
  robot.emitEvent = onEvent;

  const bind = options.bindSignal ?? ((name, fn) => process.once(name, fn));
  bind("SIGINT", () => {
    log("stopping");
    finish(0);
  });
  log(`listening mic=${redactUrl(urls.mic)} events=${redactUrl(urls.events)}`);
  return done;
}

const isDirect = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirect) {
  const envPath = join(dirname(fileURLToPath(import.meta.url)), "..", ".env");
  void runSession({
    env: mergeEnv(process.env, loadEnvFile(envPath)),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
  }).then(
    (code) => {
      process.exit(code);
    },
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
