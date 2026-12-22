import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";

import { connectSerialRobot } from "../robot/serial/client.js";
import { createPeer } from "./ipc.js";
import { disableActive, yieldActive } from "./flags.js";
import { createSerialLink } from "./link.js";
import { appendLog } from "./log.js";
import { daemonPaths } from "./paths.js";
import {
  DISABLE_ERROR,
  loadIdentity,
  packageRootFromScript,
  resolveCliScript,
  YIELD_ERROR,
} from "./policy.js";
import { createReactions } from "./reactions.js";

/**
 * @param {import("node:net").Socket} socket
 * @param {Record<string, unknown>} msg
 */
function send(socket, msg) {
  if (socket.destroyed) return;
  socket.write(`${JSON.stringify(msg)}\n`);
}

/**
 * Long-lived host daemon. Resolves when the process is asked to stop
 * unless `exitProcess` is set, in which case it exits.
 * @param {{
 *   configDir: string,
 *   preferredPort?: string | null,
 *   connect?: typeof connectSerialRobot,
 *   identity?: ReturnType<typeof loadIdentity>,
 *   exitProcess?: boolean,
 *   openWebSocket?: (url: string) => Promise<{
 *     on: (ev: string, fn: (data?: unknown) => void) => void,
 *     close?: () => void,
 *     terminate?: () => void,
 *   }>,
 *   retryMs?: number,
 *   controls?: (api: { reload: () => Promise<void> }) => void,
 * }} opts
 */
export async function serveDaemon(opts) {
  const paths = daemonPaths(opts.configDir);
  const exitProcess = opts.exitProcess === true;
  const identity =
    opts.identity ?? loadIdentity(packageRootFromScript(resolveCliScript()));
  const link = createSerialLink({
    connect: opts.connect ?? ((connectOpts) => connectSerialRobot(connectOpts)),
    preferredPort: opts.preferredPort ?? null,
  });
  const reactions = createReactions({
    configDir: opts.configDir,
    link,
    openWebSocket: opts.openWebSocket,
    retryMs: opts.retryMs,
  });
  opts.controls?.({ reload: () => reactions.reload() });
  mkdirSync(paths.dir, { recursive: true, mode: 0o700 });

  /** @type {Set<import("node:net").Socket>} */
  const sockets = new Set();
  let shuttingDown = false;
  /** @type {(() => void) | null} */
  let finish = null;
  const done = new Promise((resolve) => {
    finish = resolve;
  });

  const writeState = () => {
    writeFileSync(
      paths.state,
      JSON.stringify({
        pid: process.pid,
        proto: identity.proto,
        version: identity.version,
        channel: identity.channel,
        packageRoot: identity.packageRoot,
        sourceHash: identity.sourceHash,
        port: link.port,
      }),
      { mode: 0o600 },
    );
  };

  const helloParams = () => ({
    proto: identity.proto,
    version: identity.version,
    channel: identity.channel,
    packageRoot: identity.packageRoot,
    sourceHash: identity.sourceHash,
    pid: process.pid,
    port: link.port,
    ...reactions.status(),
  });

  /**
   * @param {"stop" | "replace"} reason
   */
  const shutdown = async (reason) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const bye = { method: "bye", params: { reason } };
    for (const socket of sockets) {
      send(socket, bye);
      socket.end();
    }
    reactions.stop();
    try {
      await link.close();
    } catch {
      // port already gone
    }
    writeState();
    await new Promise((resolve) => server.close(() => resolve(undefined)));
    // server.close unlinks a unix socket before this callback. A replacement
    // daemon may already own the path, so do not rmSync it here.
    process.off("SIGHUP", onHup);
    process.off("SIGTERM", onTerm);
    process.off("SIGINT", onTerm);
    appendLog(paths.log, `daemon exit reason=${reason}`);
    if (exitProcess) process.exit(0);
    finish?.();
  };

  const onHup = () => {
    void reactions.reload();
  };
  const onTerm = () => {
    void shutdown("stop");
  };
  process.on("SIGHUP", onHup);
  process.on("SIGTERM", onTerm);
  process.on("SIGINT", onTerm);

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    send(socket, { method: "hello", params: helloParams() });
    const peer = createPeer(socket);
    peer.on((msg) => {
      if (msg.id == null || typeof msg.method !== "string") return;
      void handle(socket, /** @type {number} */ (msg.id), msg.method, msg.params ?? {});
    });
  });

  /**
   * @param {import("node:net").Socket} socket
   * @param {number} id
   * @param {string} method
   * @param {Record<string, unknown>} params
   */
  function assertPortAllowed() {
    if (disableActive(opts.configDir)) throw new Error(DISABLE_ERROR);
    if (yieldActive(opts.configDir)) throw new Error(YIELD_ERROR);
  }

  async function handle(socket, id, method, params) {
    try {
      if (method === "daemon.release") {
        const force = params.force === true;
        const released = await link.release(force);
        if (!released) {
          send(socket, { id, error: "play-active" });
          return;
        }
        reactions.noteReleased();
        writeState();
        send(socket, { id, result: { ok: true, port: link.port } });
        return;
      }
      if (method === "daemon.stop") {
        const reason = params.reason === "replace" ? "replace" : "stop";
        send(socket, { id, result: { ok: true } });
        await shutdown(reason);
        return;
      }
      if (method === "daemon.status") {
        send(socket, { id, result: { ok: true, ...helloParams(), playActive: link.playActive } });
        return;
      }
      if (method === "reactions.sync") {
        await reactions.reload();
        send(socket, { id, result: { ok: true, ...reactions.status() } });
        return;
      }
      if (method === "robot.request") {
        assertPortAllowed();
        const port = typeof params.port === "string" ? params.port : null;
        const timeoutMs =
          typeof params.timeoutMs === "number" && params.timeoutMs > 0 ? params.timeoutMs : undefined;
        const body = await link.request(
          String(params.op ?? ""),
          /** @type {Record<string, unknown>} */ (params.fields ?? {}),
          port,
          timeoutMs,
        );
        reactions.onPortOpened();
        writeState();
        send(socket, { id, result: { ok: true, body } });
        return;
      }
      if (method === "robot.probe") {
        assertPortAllowed();
        const raw = params.candidates;
        const candidates = Array.isArray(raw)
          ? raw.filter((item) => typeof item === "string")
          : [];
        const body = await link.probe(candidates);
        if (body.ok) reactions.onPortOpened();
        writeState();
        send(socket, { id, result: { ok: true, body } });
        return;
      }
      if (method === "play") {
        assertPortAllowed();
        const port = typeof params.port === "string" ? params.port : null;
        const cues = typeof params.cues === "string" && params.cues ? params.cues : null;
        const body = await link.play(String(params.path ?? ""), String(params.name ?? "talking"), port, cues);
        reactions.onPortOpened();
        writeState();
        send(socket, { id, result: { ok: true, body } });
        return;
      }
      if (method === "subscribe") {
        assertPortAllowed();
        const channel =
          params.channel === "serial.logs"
            ? "serial.logs"
            : params.channel === "serial.audio"
              ? "serial.audio"
              : "serial.events";
        const port = typeof params.port === "string" ? params.port : null;
        await link.ensure(port);
        reactions.onPortOpened();
        writeState();
        const unsub = link.subscribe(channel, (line) => {
          // A paused serial.audio reader must not grow the daemon queue for the whole hold.
          if (channel === "serial.audio" && socket.writableLength > 65536) return;
          send(socket, { method: "event", params: { channel, data: line } });
        });
        const unsubDown = channel === "serial.logs"
          ? () => {}
          : link.onLinkDown((reason) => {
            send(socket, { method: "link-down", params: { reason } });
          });
        socket.on("close", () => {
          unsub();
          unsubDown();
        });
        send(socket, { id, result: { ok: true, port: link.port } });
        return;
      }
      send(socket, { id, error: `unknown method ${method}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      appendLog(paths.log, message);
      send(socket, { id, error: message });
    }
  }

  if (process.platform !== "win32") rmSync(paths.sock, { force: true });
  await new Promise((resolve, reject) => {
    server.once("error", (err) => {
      if (/** @type {NodeJS.ErrnoException} */ (err).code === "EADDRINUSE") {
        appendLog(paths.log, "daemon socket busy");
        if (exitProcess) process.exit(0);
        reject(err);
        return;
      }
      reject(err);
    });
    server.listen(paths.sock, () => {
      if (process.platform !== "win32") chmodSync(paths.sock, 0o600);
      writeState();
      appendLog(paths.log, `daemon listening pid=${process.pid}`);
      resolve(undefined);
    });
  });

  void reactions.reconcile();
  await done;
}
