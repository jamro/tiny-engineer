import { getBaseUrl, getHttpAuthToken, resolveTransport } from "../config/env.js";
import { userConfigDir } from "../config/paths.js";
import { followDaemonChannel } from "../daemon/client.js";
import { createPcmSink } from "../audio/wav-sink.js";
import {
  deviceWebSocketOptions,
  eventsWebSocketUrl,
  micWebSocketUrl,
  redactEventsUrl,
} from "../robot/events-url.js";
import { parseCommonArgs } from "../util/args.js";

/**
 * @param {string} line
 * @param {{ down: () => void, onceUp?: () => void }} sink
 */
function noteMicEvent(line, sink) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "mic.down") sink.down();
  if (msg.type === "mic.up") sink.onceUp?.();
}

/**
 * @param {import("../util/output.js").Output} out
 * @param {string[]} argv
 * @param {{
 *   follow?: typeof followDaemonChannel,
 *   loadWebSocket?: () => Promise<{ default: new (url: string, options: object) => unknown }>,
 *   connectTimeoutMs?: number,
 * }} [deps]
 */
export async function runRecord(out, argv, deps = {}) {
  const follow = deps.follow ?? followDaemonChannel;
  const loadWebSocket = deps.loadWebSocket ?? (() => import("ws"));
  const onceGraceMs = 100;
  const connectTimeoutMs = deps.connectTimeoutMs ?? deviceWebSocketOptions.handshakeTimeout;
  const once = argv.includes("--once");
  const opts = parseCommonArgs(argv.filter((arg) => arg !== "--once"));
  if (opts.error) {
    out.error(opts.error);
    process.exitCode = 1;
    return;
  }
  if (opts.help) {
    console.log(`Usage: tiny-engineer record <file|-> [options]

Save microphone PCM until Ctrl+C. A path is a 22050 Hz mono WAV, created
on the first sample. "-" writes raw s16le to stdout.
  --once                    Exit after the first mic.up
  --transport http|serial   Flag > TINY_ENGINEER_TRANSPORT > http
  --url <base>              HTTP base when transport is http
  --port <path>             Serial port when transport is serial

HTTP opens ws://<host>:81/mic and /events. https: is rejected.
Serial uses the host daemon and does not open the tty.
`);
    return;
  }
  const dest = opts.rest[0];
  if (!dest) {
    out.error("record requires a destination path (or - for raw PCM)");
    process.exitCode = 1;
    return;
  }
  if (opts.rest.length > 1) {
    out.error("record takes one destination");
    process.exitCode = 1;
    return;
  }

  const resolved = resolveTransport(opts.transport);
  if (resolved.error) {
    out.error(resolved.error);
    process.exitCode = 1;
    return;
  }

  const sink = createPcmSink(dest);
  const ac = new AbortController();
  let stopped = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let upTimer = null;

  const clearUpTimer = () => {
    if (upTimer === null) return;
    clearTimeout(upTimer);
    upTimer = null;
  };

  /**
   * @param {number} code
   */
  const stop = (code) => {
    if (stopped) return;
    clearUpTimer();
    stopped = true;
    process.exitCode = code;
    sink.finish();
    ac.abort();
  };

  /**
   * mic.up can beat the last PCM frame across two sockets.
   * @param {() => void} finish
   */
  const armOnce = (finish) => {
    if (stopped || upTimer !== null) return;
    upTimer = setTimeout(() => {
      upTimer = null;
      finish();
    }, onceGraceMs);
  };

  const onSigint = () => stop(0);
  process.once("SIGINT", onSigint);

  try {
    if (resolved.transport === "serial") {
      out.info(once ? "record serial --once" : "record serial (Ctrl+C to stop)");
      try {
        await Promise.all([
          follow({
            channel: "serial.audio",
            port: opts.port ?? null,
            configDir: userConfigDir(),
            signal: ac.signal,
            onLine: (line) => sink.chunk(Buffer.from(line, "base64")),
            onLinkDown: (reason) => {
              if (reason === "release") return;
              stop(1);
            },
          }),
          follow({
            channel: "serial.events",
            port: opts.port ?? null,
            configDir: userConfigDir(),
            signal: ac.signal,
            onLine: (line) => {
              noteMicEvent(line, {
                down: () => sink.down(),
                onceUp: once ? () => armOnce(() => stop(0)) : undefined,
              });
            },
            onLinkDown: (reason) => {
              if (reason === "release") return;
              stop(1);
            },
          }),
        ]);
      } catch (err) {
        if (!stopped) {
          out.error(err instanceof Error ? err.message : String(err));
          process.exitCode = 1;
          sink.finish();
          stopped = true;
          ac.abort();
        }
      }
      if (!stopped) sink.finish();
      return;
    }

    const baseUrl = opts.url ?? getBaseUrl();
    const token = getHttpAuthToken({ urlOverride: opts.url !== undefined });
    let micUrl;
    let eventsUrl;
    try {
      micUrl = micWebSocketUrl(baseUrl, token);
      eventsUrl = eventsWebSocketUrl(baseUrl, token);
    } catch (err) {
      out.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
      return;
    }

    let WebSocketImpl;
    try {
      ({ default: WebSocketImpl } = await loadWebSocket());
    } catch {
      out.error("record requires the ws package");
      process.exitCode = 1;
      return;
    }
    if (stopped || ac.signal.aborted) return;

    out.info(`record ${redactEventsUrl(micUrl)}${once ? " --once" : " (Ctrl+C to stop)"}`);
    await new Promise((resolve) => {
      const mic = new WebSocketImpl(micUrl, deviceWebSocketOptions);
      const events = new WebSocketImpl(eventsUrl, deviceWebSocketOptions);
      let settled = false;
      let micOpen = false;
      let eventsOpen = false;

      /**
       * close() waits for a handshake that may never start. terminate()
       * aborts the TCP socket, including one still in SYN.
       * @param {{ terminate?: () => void, close?: () => void }} sock
       */
      const kill = (sock) => {
        if (typeof sock.terminate === "function") sock.terminate();
        else sock.close?.();
      };

      const fail = (err, which) => {
        if (settled) return;
        clearUpTimer();
        clearTimeout(openTimer);
        settled = true;
        const raw = err instanceof Error ? err.message : String(err);
        const hidden = token ? raw.split(token).join("***") : raw;
        out.error(which ? `${which}: ${hidden}` : hidden);
        process.exitCode = 1;
        sink.finish();
        kill(mic);
        kill(events);
        resolve(undefined);
      };

      const done = (code) => {
        if (settled) return;
        clearUpTimer();
        clearTimeout(openTimer);
        settled = true;
        process.exitCode = code;
        sink.finish();
        kill(mic);
        kill(events);
        resolve(undefined);
      };

      const openTimer = setTimeout(() => {
        const which = micOpen ? "/events" : "/mic";
        fail(new Error("timed out waiting for the robot"), which);
      }, connectTimeoutMs);

      const noteConnected = () => {
        if (!micOpen || !eventsOpen) return;
        clearTimeout(openTimer);
        out.info(once ? "connected — hold the button" : "connected (Ctrl+C to stop)");
      };

      if (ac.signal.aborted) {
        done(process.exitCode ?? 0);
        return;
      }
      ac.signal.addEventListener("abort", () => done(process.exitCode ?? 0));
      mic.on("open", () => {
        micOpen = true;
        noteConnected();
      });
      events.on("open", () => {
        eventsOpen = true;
        noteConnected();
      });
      mic.on("message", (data) => {
        const frame = Buffer.isBuffer(data) ? data : Buffer.from(data);
        sink.chunk(frame);
      });
      events.on("message", (data) => {
        const text = Buffer.isBuffer(data) ? data.toString("utf8") : String(data);
        noteMicEvent(text, {
          down: () => sink.down(),
          onceUp: once ? () => armOnce(() => done(0)) : undefined,
        });
      });
      mic.on("error", (err) => fail(err, "/mic"));
      events.on("error", (err) => fail(err, "/events"));
      mic.on("close", () => {
        if (settled) return;
        fail(new Error(sink.bytes > 0 ? "link dropped" : "microphone link closed"), "/mic");
      });
      events.on("close", () => {
        if (settled) return;
        fail(new Error("events link closed"), "/events");
      });
    });
  } finally {
    clearUpTimer();
    process.removeListener("SIGINT", onSigint);
  }
}
