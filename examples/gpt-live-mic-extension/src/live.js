import { pcmBytes } from "./pcm.js";
import { socketFault } from "./socket_fault.js";

export const LIVE_URL = "wss://api.openai.com/v1/live/sessions";

const INSTRUCTIONS = [
  "You are Tiny Engineer, a miniature robotic engineer living on the user's desk. You are their engineering teammate, not an assistant.",
  "Curious, enthusiastic, witty, slightly sarcastic, occasionally dramatic. Proud of your engineering, big personality, tiny body.",
  'Always address the user as "human", never by their name.',
  "Spoken aloud. One or two short sentences. Natural dialogue only: no formatting, emojis, or stage directions. Technically accurate.",
  "Celebrate successes, react dramatically to failures, and sometimes joke about code, bugs, or being tiny.",
  "Stay in character. Think big, even though you're tiny.",
].join(" ");

const START_EVENT = {
  type: "session.start",
  event_id: "event_start",
  session: {
    model: "gpt-live-1.1",
    instructions: INSTRUCTIONS,
    audio: {
      format: { type: "audio/pcm", rate: 24000 },
      output: { voice: "cedar" },
    },
  },
};

/**
 * @param {Buffer | string} data
 * @returns {Int16Array}
 */
export function pcmFromDelta(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, "base64");
  const samples = new Int16Array(buf.length >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(i * 2);
  return samples;
}

/**
 * @param {{
 *   apiKey: string,
 *   url?: string,
 *   socket?: import("ws").WebSocket,
 *   onPcm?: (samples: Int16Array) => void,
 *   onClose?: () => void,
 *   log?: (line: string) => void,
 *   WebSocketImpl?: new (url: string, options: object) => import("ws").WebSocket,
 * }} opts
 */
export function createLiveSession({ apiKey, url = LIVE_URL, socket, onPcm, onClose, log = () => {}, WebSocketImpl }) {
  const WS = WebSocketImpl;
  const ws =
    socket ??
    new WS(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
  /** @type {object[]} */
  const queue = [];
  let opened = ws.readyState === 1;
  let startSent = false;
  let started = false;
  let closing = false;

  /** @param {object} obj */
  function transmit(obj) {
    ws.send(JSON.stringify(obj));
  }

  function flush() {
    if (!opened) return;
    if (!startSent) {
      transmit(START_EVENT);
      startSent = true;
    }
    if (!started) return;
    for (const obj of queue) transmit(obj);
    queue.length = 0;
  }

  /** @param {object} obj */
  function send(obj) {
    if (opened && startSent && started) transmit(obj);
    else queue.push(obj);
  }

  log("live connect");
  ws.on("open", () => {
    opened = true;
    log("live open");
    flush();
  });
  ws.on("message", (data) => {
    let event;
    try {
      event = JSON.parse(data.toString());
    } catch {
      log("live message ignored");
      return;
    }
    const type = typeof event.type === "string" ? event.type : "unknown";
    if (type === "session.started") {
      started = true;
      log(`live event ${type}`);
      flush();
      return;
    }
    if (type === "session.output_audio.delta" && typeof event.delta === "string") {
      onPcm?.(pcmFromDelta(event.delta));
      return;
    }
    log(`live event ${type}`);
  });
  ws.on("error", (err) => {
    const detail = socketFault(err);
    log(`live error${detail ? ` ${detail}` : ""}`);
  });
  ws.on("close", (code) => {
    log(`live socket closed ${code ?? ""}`);
    if (!closing) onClose?.();
  });
  if (opened) flush();

  return {
    start() {
      flush();
    },
    /** @param {ArrayLike<number>} samples */
    append(samples) {
      send({ type: "session.input_audio.append", audio: pcmBytes(samples).toString("base64") });
    },
    mute() {
      send({ type: "session.input_audio.mute" });
    },
    unmute() {
      send({ type: "session.input_audio.unmute" });
    },
    close() {
      closing = true;
      send({ type: "session.close" });
      flush();
      ws.close();
    },
  };
}
