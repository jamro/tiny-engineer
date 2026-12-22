import { createWriteStream, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PAGE_PATHS } from "./bridge.js";

const JSON_LIMIT = 64 * 1024;
// Ten minutes of 16-bit mono at 44.1 kHz, the longest clip the CLI plays.
const WAV_LIMIT = 64 * 1024 * 1024;

/** @param {string} text */
const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] ?? ch);

/**
 * Shown in place of the panel while it could not work; reloads until it can.
 * @param {string} title
 * @param {string[]} lines already-escaped HTML paragraphs
 */
function noticePage(title, lines) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="3">
<title>Tiny Engineer</title>
<style>
body{font-family:system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 1.5rem;line-height:1.5;color:#222;background:#fafafa}
code{background:#eee;padding:.1em .3em;border-radius:3px}
@media(prefers-color-scheme:dark){body{color:#ddd;background:#181818}code{background:#333}}
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${lines.map((line) => `<p>${line}</p>`).join("\n")}
<p><small>This page checks again every few seconds.</small></p>
</body>
</html>
`;
}

/**
 * @param {{ state: "setup" } | { state: "offline", error: string }} state
 */
function noticeFor(state) {
  if (state.state === "setup") {
    return noticePage("Robot is in setup mode", [
      "Setup runs over the robot’s own Wi-Fi, not USB.",
      "Join the <code>TinyEngineer-XXXX</code> network shown on the robot’s screen and open <code>http://192.168.4.1/config</code>.",
      "Choose <strong>USB connection only</strong> in the last step, then come back to this page.",
    ]);
  }
  return noticePage("No robot on USB", [
    escapeHtml(state.error),
    "Plug the robot’s main board into this computer with a USB-C data cable. <code>tiny-engineer port</code> lists the serial ports it can see.",
  ]);
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {number} limit
 * @returns {Promise<Buffer | null>} null when the body is over the limit
 */
async function readBody(req, limit) {
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Writes the upload to a private temp file: the daemon streams a clip from disk.
 * @param {import("node:http").IncomingMessage} req
 * @returns {Promise<{ path: string, size: number, remove: () => void } | null>} null when over the limit
 */
async function spoolBody(req) {
  const dir = mkdtempSync(join(tmpdir(), "tiny-engineer-ui-"));
  const path = join(dir, "clip.wav");
  const remove = () => rmSync(dir, { recursive: true, force: true });
  const file = createWriteStream(path, { mode: 0o600 });
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > WAV_LIMIT) {
        file.destroy();
        remove();
        return null;
      }
      if (!file.write(chunk)) await new Promise((resolve) => file.once("drain", resolve));
    }
    await new Promise((resolve, reject) => {
      file.once("error", reject);
      file.end(() => resolve(undefined));
    });
  } catch (err) {
    file.destroy();
    remove();
    throw err;
  }
  return { path, size, remove };
}

/**
 * The JSON body, `undefined` for none, or an error message. A form body gives
 * its fields, because POST /anim takes `name` that way.
 * @param {import("node:http").IncomingMessage} req
 * @returns {Promise<{ body?: unknown, error?: string, status?: number }>}
 */
async function parseBody(req) {
  const raw = await readBody(req, JSON_LIMIT);
  if (raw === null) return { error: "body too large", status: 413 };
  if (raw.length === 0) return {};
  const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (type === "application/x-www-form-urlencoded") {
    return { body: Object.fromEntries(new URLSearchParams(raw.toString("utf8"))) };
  }
  if (type !== "application/json") {
    return { error: "send a JSON body with Content-Type: application/json", status: 400 };
  }
  try {
    return { body: JSON.parse(raw.toString("utf8")) };
  } catch {
    return { error: "body must be a JSON object", status: 400 };
  }
}

/**
 * Serves the control panel page and the robot HTTP API on this machine only.
 *
 * Any web page the user visits can send requests to a localhost port. Two
 * checks keep them out: the Host header must name this server (a DNS name
 * pointed at 127.0.0.1 fails that), and a request that carries an Origin must
 * come from the panel itself.
 *
 * @param {{
 *   page: Buffer | string,
 *   bridge: ReturnType<typeof import("./bridge.js").createBridge>,
 *   port: number,
 *   host?: string,
 * }} opts
 * @returns {Promise<{ url: string, port: number, close: () => Promise<void> }>}
 */
export function startUiServer({ page, bridge, port, host = "127.0.0.1" }) {
  /** @type {Set<string>} */
  let allowedHosts = new Set();

  /**
   * @param {import("node:http").ServerResponse} res
   * @param {number} status
   * @param {unknown} json
   */
  const sendJson = (res, status, json) => {
    const text = JSON.stringify(json);
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(text),
      "Cache-Control": "no-store",
    });
    res.end(text);
  };

  /**
   * @param {import("node:http").ServerResponse} res
   * @param {number} status
   * @param {Buffer | string} html
   */
  const sendHtml = (res, status, html) => {
    res.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": Buffer.byteLength(html),
      "Cache-Control": "no-cache",
    });
    res.end(html);
  };

  /**
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   */
  async function handle(req, res) {
    const hostHeader = String(req.headers.host ?? "").toLowerCase();
    if (!allowedHosts.has(hostHeader)) {
      sendJson(res, 403, { ok: false, error: "forbidden host" });
      return;
    }
    const origin = req.headers.origin;
    if (origin !== undefined && origin.toLowerCase() !== `http://${hostHeader}`) {
      sendJson(res, 403, { ok: false, error: "forbidden origin" });
      return;
    }

    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", `http://${hostHeader}`);
    const path = url.pathname;

    if (method === "GET" && PAGE_PATHS.has(path)) {
      const state = await bridge.state();
      if (state.state === "ready") {
        sendHtml(res, 200, page);
      } else {
        sendHtml(res, 503, noticeFor(state));
      }
      return;
    }

    if (bridge.takesWav(method, path)) {
      const clip = await spoolBody(req);
      if (clip === null) {
        sendJson(res, 413, { ok: false, error: "body too large" });
        return;
      }
      try {
        const reply = await bridge.handle({
          method,
          path,
          query: url.searchParams,
          body: clip.size > 0 ? clip.path : "",
        });
        sendJson(res, reply.status, reply.json);
      } finally {
        clip.remove();
      }
      return;
    }

    const parsed = await parseBody(req);
    if (parsed.error) {
      sendJson(res, parsed.status ?? 400, { ok: false, error: parsed.error });
      return;
    }
    const reply = await bridge.handle({ method, path, query: url.searchParams, body: parsed.body });
    sendJson(res, reply.status, reply.json);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      const address = server.address();
      const bound = typeof address === "object" && address ? address.port : port;
      allowedHosts = new Set([`127.0.0.1:${bound}`, `localhost:${bound}`]);
      resolve({
        url: `http://localhost:${bound}`,
        port: bound,
        close: () =>
          new Promise((done) => {
            server.close(() => done(undefined));
            server.closeAllConnections();
          }),
      });
    });
  });
}
