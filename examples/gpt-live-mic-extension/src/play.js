import WebSocket from "ws";

import { pcmBytes } from "./pcm.js";
import { socketFault } from "./socket_fault.js";

/** Links2004 drops the socket when one frame exceeds 15 KiB. 2048 samples is 4 KiB. */
export const PLAY_FRAME_SAMPLES = 2048;
/** Device queue is 8192 samples. Stay about 185 ms ahead so a burst does not overflow it. */
export const PLAY_AHEAD_SAMPLES = 4096;
export const PLAY_SAMPLE_RATE = 22050;

/**
 * Play socket for an http robot base URL. Port 81, same token query as /mic.
 * @param {string} baseUrl
 * @param {string | null | undefined} token
 */
export function playSocketUrl(baseUrl, token) {
  const url = new URL(baseUrl);
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `ws://${url.hostname}:81/play${query}`;
}

/**
 * @param {ArrayLike<number>} samples
 * @returns {Int16Array[]}
 */
function framesFrom(samples) {
  const view = samples instanceof Int16Array ? samples : Int16Array.from(samples);
  /** @type {Int16Array[]} */
  const frames = [];
  for (let offset = 0; offset < view.length; offset += PLAY_FRAME_SAMPLES) {
    frames.push(view.subarray(offset, Math.min(view.length, offset + PLAY_FRAME_SAMPLES)));
  }
  return frames;
}

/**
 * One clip on ws://<host>:81/play. The first write sends {"name":"talking"}.
 * Later writes are raw s16le PCM, split and paced so one reply cannot drop the socket.
 * finish sends {"end":true} after those frames are on the wire.
 * @param {{
 *   baseUrl: string,
 *   token?: string | null,
 *   WebSocketImpl?: typeof WebSocket,
 *   log?: (line: string) => void,
 *   now?: () => number,
 *   schedule?: (fn: () => void, ms: number) => unknown,
 *   clearSchedule?: (timer: unknown) => void,
 * }} opts
 */
export function startPlay({
  baseUrl,
  token,
  WebSocketImpl = WebSocket,
  log = () => {},
  now = () => performance.now(),
  schedule = setTimeout,
  clearSchedule = clearTimeout,
}) {
  const socket = new WebSocketImpl(playSocketUrl(baseUrl, token));
  /** @type {(value: { status: number, body: string, error: string | null, preempted: boolean }) => void} */
  let resolveResult = () => {};
  const done = new Promise((resolve) => {
    resolveResult = resolve;
  });
  let settled = false;
  let named = false;
  /** @type {number | null} */
  let namedAt = null;
  let finishRequested = false;
  let endSent = false;
  let totalSamples = 0;
  let samplesOnWire = 0;
  let originMs = 0;
  /** @type {unknown} */
  let timer = null;
  /** @type {Int16Array[]} */
  const pending = [];
  /** @type {Array<string | Buffer>} */
  const queued = [];

  /**
   * @param {{ status: number, body: string, error: string | null, preempted: boolean }} value
   */
  function settle(value) {
    if (settled) return;
    settled = true;
    clearTimer();
    resolveResult(value);
    // One clip, one socket. Leaving it open fills the robot's 6 client slots.
    if (socket.readyState === 0 || socket.readyState === 1) socket.close();
  }

  /**
   * @param {string | Buffer} data
   */
  function send(data) {
    if (socket.readyState === WebSocketImpl.OPEN) socket.send(data);
    else queued.push(data);
  }

  function flush() {
    const batch = queued.splice(0);
    for (const item of batch) socket.send(item);
  }

  function clearTimer() {
    if (timer === null) return;
    clearSchedule(timer);
    timer = null;
  }

  /**
   * @param {number} at
   */
  function ahead(at) {
    if (samplesOnWire === 0) return 0;
    const consumed = Math.floor(((at - originMs) * PLAY_SAMPLE_RATE) / 1000);
    const left = samplesOnWire - consumed;
    if (left > 0) return left;
    // The buffer is empty. Time spent silent is not credit for the next burst.
    samplesOnWire = 0;
    originMs = at;
    return 0;
  }

  function sinceName() {
    if (namedAt === null) return "";
    return ` wall_ms=${Math.max(0, Math.round(now() - namedAt))}`;
  }

  function sendEnd() {
    if (endSent || settled || !finishRequested || pending.length > 0) return;
    endSent = true;
    send('{"end":true}');
  }

  function pump() {
    clearTimer();
    if (settled || socket.readyState !== WebSocketImpl.OPEN) return;
    const at = now();
    while (pending.length > 0) {
      const next = pending[0];
      if (next === undefined) break;
      if (samplesOnWire > 0 && ahead(at) + next.length > PLAY_AHEAD_SAMPLES) {
        const over = ahead(at) + next.length - PLAY_AHEAD_SAMPLES;
        const delay = Math.max(5, Math.ceil((over * 1000) / PLAY_SAMPLE_RATE));
        timer = schedule(pump, delay);
        return;
      }
      pending.shift();
      if (samplesOnWire === 0) originMs = at;
      samplesOnWire += next.length;
      send(pcmBytes(next));
    }
    sendEnd();
  }

  socket.on("open", () => {
    log(`play open${sinceName()}`);
    flush();
    pump();
  });
  socket.on("message", (data) => {
    const body = Buffer.isBuffer(data) ? data.toString("utf8") : String(data);
    let error = null;
    let ok = false;
    /** @type {any} */
    let parsed = null;
    try {
      parsed = JSON.parse(body);
      if (parsed && typeof parsed.error === "string") error = parsed.error;
      ok = Boolean(parsed && parsed.ok === true);
    } catch {
      return;
    }
    if (ok) {
      const played = parsed && typeof parsed.played_ms === "number" ? parsed.played_ms : 0;
      log(`play ok played_ms=${played}${sinceName()}`);
      settle({ status: 200, body, error: null, preempted: false });
      return;
    }
    if (error === "preempted") {
      log(`play preempted${sinceName()}`);
      settle({ status: 409, body, error, preempted: true });
      return;
    }
    if (error) {
      log(`play status ${error}${sinceName()}`);
      settle({ status: 400, body, error, preempted: false });
    }
  });
  socket.on("error", (err) => {
    const detail = socketFault(err);
    log(`play error${detail ? ` ${detail}` : ""}${sinceName()}`);
    settle({ status: 0, body: "", error: "play socket error", preempted: false });
  });
  socket.on("close", (code) => {
    log(`play closed ${code ?? ""}${sinceName()}`);
    settle({ status: 0, body: "", error: "closed", preempted: false });
  });
  if (socket.readyState === WebSocketImpl.OPEN) flush();

  return {
    done,
    /**
     * @param {ArrayLike<number>} samples
     */
    write(samples) {
      if (settled) return;
      if (!named) {
        send('{"name":"talking"}');
        named = true;
        namedAt = now();
        log("play name talking");
      }
      if (samples.length) {
        totalSamples += samples.length;
        pending.push(...framesFrom(samples));
      }
      pump();
    },
    finish() {
      if (!named) {
        log("play finish with no audio");
        settle({ status: 0, body: "", error: "no audio", preempted: false });
        return done;
      }
      log(`play end samples=${totalSamples}`);
      finishRequested = true;
      if (!settled) pump();
      return done;
    },
  };
}
