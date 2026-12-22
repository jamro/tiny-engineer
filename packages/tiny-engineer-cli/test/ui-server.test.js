import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";

import { parseUiArgs } from "../src/commands/ui.js";
import { createBridge } from "../src/ui/bridge.js";
import { startUiServer } from "../src/ui/server.js";

const PAGE = "<!doctype html><title>panel</title>";

/**
 * @param {Record<string, unknown>} [overrides] bridge methods to replace
 */
async function startServer(overrides = {}) {
  /** @type {unknown[]} */
  const seen = [];
  const bridge = {
    ...createBridge({
      request: async (op, fields) => {
        seen.push({ op, fields });
        if (op === "sync") return { provisioning: false, link_mode: "usb" };
        return { ok: true, code: 200, echo: fields };
      },
    }),
    ...overrides,
  };
  const server = await startUiServer({ page: PAGE, bridge, port: 0 });
  return { server, seen };
}

/**
 * Raw request, so a test can set Host and Origin (fetch forbids both).
 * @param {number} port
 * @param {{ method?: string, path?: string, headers?: Record<string, string>, body?: string | Buffer }} [opts]
 * @returns {Promise<{ status: number, text: string, type: string }>}
 */
function send(port, { method = "GET", path = "/", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () =>
        resolve({
          status: res.statusCode ?? 0,
          text: Buffer.concat(chunks).toString("utf8"),
          type: String(res.headers["content-type"] ?? ""),
        }),
      );
    });
    req.on("error", reject);
    req.end(body);
  });
}

test("serves the panel page on every page route", async () => {
  const { server } = await startServer();
  try {
    for (const path of ["/", "/animations", "/config", "/actions"]) {
      const reply = await send(server.port, { path });
      assert.equal(reply.status, 200, path);
      assert.equal(reply.text, PAGE);
      assert.match(reply.type, /text\/html/);
    }
  } finally {
    await server.close();
  }
});

test("shows a setup notice while the robot is in setup mode", async () => {
  const { server } = await startServer({ state: async () => ({ state: "setup" }) });
  try {
    const reply = await send(server.port, { path: "/config" });
    assert.equal(reply.status, 503);
    assert.match(reply.text, /setup mode/);
    assert.match(reply.text, /192\.168\.4\.1/);
  } finally {
    await server.close();
  }
});

test("shows the reason, escaped, when no robot answers", async () => {
  const { server } = await startServer({
    state: async () => ({ state: "offline", error: "no port <ttyACM0>" }),
  });
  try {
    const reply = await send(server.port);
    assert.equal(reply.status, 503);
    assert.match(reply.text, /No robot on USB/);
    assert.match(reply.text, /no port &lt;ttyACM0&gt;/);
  } finally {
    await server.close();
  }
});

test("passes a JSON body to the bridge and returns its reply", async () => {
  const { server, seen } = await startServer();
  try {
    const reply = await send(server.port, {
      method: "POST",
      path: "/test/servo",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ index: 1, angle: 90 }),
    });
    assert.equal(reply.status, 200);
    assert.deepEqual(JSON.parse(reply.text), { ok: true, echo: { index: 1, angle: 90 }, test: "servo" });
    assert.deepEqual(seen, [{ op: "servo", fields: { index: 1, angle: 90 } }]);
  } finally {
    await server.close();
  }
});

test("reads POST /anim name from a form body", async () => {
  const { server, seen } = await startServer();
  try {
    const reply = await send(server.port, {
      method: "POST",
      path: "/anim",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "name=typing",
    });
    assert.equal(reply.status, 200);
    assert.deepEqual(seen, [{ op: "anim", fields: { name: "typing" } }]);
  } finally {
    await server.close();
  }
});

test("refuses a body that is not JSON", async () => {
  const { server, seen } = await startServer();
  try {
    const broken = await send(server.port, {
      method: "POST",
      path: "/settings",
      headers: { "Content-Type": "application/json" },
      body: "{nope",
    });
    assert.equal(broken.status, 400);
    assert.equal(JSON.parse(broken.text).error, "body must be a JSON object");

    const plain = await send(server.port, { method: "POST", path: "/settings", body: "volume=3" });
    assert.equal(plain.status, 400);
    assert.equal(seen.length, 0);
  } finally {
    await server.close();
  }
});

test("refuses a request for another host name (DNS rebinding)", async () => {
  const { server, seen } = await startServer();
  try {
    const reply = await send(server.port, {
      method: "POST",
      path: "/settings/reset",
      headers: { Host: `evil.example:${server.port}` },
    });
    assert.equal(reply.status, 403);
    assert.equal(seen.length, 0);
  } finally {
    await server.close();
  }
});

test("refuses a request sent by another site (cross-origin)", async () => {
  const { server, seen } = await startServer();
  try {
    const reply = await send(server.port, {
      method: "POST",
      path: "/settings/reset",
      headers: { Origin: "https://evil.example" },
    });
    assert.equal(reply.status, 403);
    assert.equal(seen.length, 0);

    const own = await send(server.port, {
      method: "POST",
      path: "/settings/reset",
      headers: { Host: `localhost:${server.port}`, Origin: `http://localhost:${server.port}` },
    });
    assert.equal(own.status, 200);
  } finally {
    await server.close();
  }
});

test("spools a WAV upload to a file for play and removes it after", async () => {
  /** @type {{ path?: string, bytes?: Buffer }} */
  const got = {};
  const { server } = await startServer({
    handle: async (req) => {
      got.path = String(req.body);
      got.bytes = readFileSync(got.path);
      return { status: 200, json: { ok: true } };
    },
  });
  try {
    const wav = Buffer.from("RIFF....WAVEfmt ");
    const reply = await send(server.port, {
      method: "POST",
      path: "/play/talking",
      headers: { "Content-Type": "audio/wav" },
      body: wav,
    });
    assert.equal(reply.status, 200);
    assert.deepEqual(got.bytes, wav);
    assert.equal(existsSync(/** @type {string} */ (got.path)), false);
  } finally {
    await server.close();
  }
});

test("parseUiArgs reads --listen and keeps the serial port", () => {
  assert.equal(parseUiArgs([]).listen, 8317);
  assert.equal(parseUiArgs(["--listen", "9000"]).listen, 9000);
  assert.equal(parseUiArgs(["--listen=0", "--port", "/dev/ttyACM0"]).port, "/dev/ttyACM0");
  assert.match(String(parseUiArgs(["--listen", "abc"]).error), /TCP port/);
  assert.match(String(parseUiArgs(["--listen"]).error), /TCP port/);
  assert.match(String(parseUiArgs(["extra"]).error), /unknown argument extra/);
});
