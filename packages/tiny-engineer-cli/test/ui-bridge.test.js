import test from "node:test";
import assert from "node:assert/strict";

import { createBridge } from "../src/ui/bridge.js";

/**
 * A robot that answers each op from `replies` and records what it was sent.
 * @param {Record<string, Record<string, unknown> | ((fields: Record<string, unknown>) => Record<string, unknown>)>} replies
 */
function fakeRobot(replies) {
  /** @type {Array<{ op: string, fields: Record<string, unknown>, opts: unknown }>} */
  const calls = [];
  const request = async (op, fields = {}, opts) => {
    calls.push({ op, fields, opts });
    const reply = replies[op];
    if (reply === undefined) return { ok: false, error: "unknown op", code: 404 };
    return typeof reply === "function" ? reply(fields) : reply;
  };
  return { calls, request };
}

const query = (text = "") => new URLSearchParams(text);

test("POST /anim reads name from the query and answers like HTTP", async () => {
  const robot = fakeRobot({ anim: { ok: true, code: 200, animation: "typing" } });
  const bridge = createBridge(robot);

  const reply = await bridge.handle({ method: "POST", path: "/anim", query: query("name=typing") });

  assert.deepEqual(reply, { status: 200, json: { ok: true, animation: "typing" } });
  assert.deepEqual(robot.calls[0].fields, { name: "typing" });
});

test("POST /anim without a name is refused before the robot is asked", async () => {
  const robot = fakeRobot({});
  const reply = await createBridge(robot).handle({ method: "POST", path: "/anim", query: query() });

  assert.deepEqual(reply, { status: 400, json: { ok: false, error: "missing name" } });
  assert.equal(robot.calls.length, 0);
});

test("a robot error keeps its status and message", async () => {
  const robot = fakeRobot({ anim: { ok: false, code: 400, error: "unknown animation" } });
  const reply = await createBridge(robot).handle({
    method: "POST",
    path: "/anim",
    query: query("name=nope"),
  });

  assert.deepEqual(reply, { status: 400, json: { ok: false, error: "unknown animation" } });
});

test("hardware tests map to the test op with a long robot timeout", async () => {
  const robot = fakeRobot({ test: (fields) => ({ ok: true, code: 200, test: fields.name }) });
  const bridge = createBridge(robot);

  const reply = await bridge.handle({ method: "POST", path: "/test/audio/bell" });

  assert.deepEqual(reply.json, { ok: true, test: "bell" });
  assert.deepEqual(robot.calls[0], {
    op: "test",
    fields: { name: "bell" },
    opts: { robotTimeoutMs: 60_000 },
  });
});

test("POST /test/servo answers with the HTTP reply shape", async () => {
  const robot = fakeRobot({ servo: (fields) => ({ ok: true, code: 200, ...fields }) });
  const reply = await createBridge(robot).handle({
    method: "POST",
    path: "/test/servo",
    body: { index: 2, angle: 95.5 },
  });

  assert.deepEqual(reply.json, { ok: true, index: 2, angle: 95.5, test: "servo" });
});

test("POST /test/servo refuses a body without a numeric index and angle", async () => {
  const bridge = createBridge(fakeRobot({}));

  assert.equal((await bridge.handle({ method: "POST", path: "/test/servo", body: { angle: 90 } })).json.error, "invalid index");
  assert.equal((await bridge.handle({ method: "POST", path: "/test/servo", body: { index: 1, angle: "90" } })).json.error, "invalid angle");
});

test("PUT /settings/wifi sends the array as networks", async () => {
  const robot = fakeRobot({ "settings.wifi": { ok: true, code: 200, wifi_networks: ["home"] } });
  const bridge = createBridge(robot);
  const networks = [{ ssid: "home", password: "secret-pass" }];

  const reply = await bridge.handle({ method: "PUT", path: "/settings/wifi", body: networks });

  assert.equal(reply.status, 200);
  assert.deepEqual(robot.calls[0].fields, { networks });
  assert.equal(
    (await bridge.handle({ method: "PUT", path: "/settings/wifi", body: {} })).json.error,
    "body must be a JSON array",
  );
});

test("actions routes map to the actions ops", async () => {
  const actions = [{ on: "button.press", do: "sound", sound: "click" }];
  const robot = fakeRobot({
    "actions.get": { ok: true, code: 200, actions },
    "actions.set": (fields) => ({ ok: true, code: 200, actions: fields.actions }),
    "actions.test": (fields) => ({ ok: true, code: 200, type: fields.type }),
  });
  const bridge = createBridge(robot);

  assert.deepEqual((await bridge.handle({ method: "GET", path: "/settings/actions" })).json, { ok: true, actions });
  assert.deepEqual(
    (await bridge.handle({ method: "PUT", path: "/settings/actions", body: { actions } })).json,
    { ok: true, actions },
  );
  assert.deepEqual(
    (await bridge.handle({ method: "POST", path: "/actions/test", body: { type: "button.press" } })).json,
    { ok: true, type: "button.press" },
  );
});

test("POST /settings forwards the patch and returns the saved settings", async () => {
  const robot = fakeRobot({
    "anim.get": { ok: true, code: 200, animation: "none" },
    "settings.set": (fields) => ({ ok: true, code: 200, hostname: "robot", ...fields }),
  });
  const bridge = createBridge(robot);

  const reply = await bridge.handle({
    method: "POST",
    path: "/settings",
    body: { sleep_timeout: 20, access_token: "t0ken" },
  });

  assert.deepEqual(reply.json, { ok: true, hostname: "robot", sleep_timeout: 20, access_token: "t0ken" });
  assert.deepEqual(robot.calls.at(-1).fields, { sleep_timeout: 20, access_token: "t0ken" });
});

test("POST /settings refuses a field named op", async () => {
  const robot = fakeRobot({});
  const reply = await createBridge(robot).handle({
    method: "POST",
    path: "/settings",
    body: { op: "factory_reset" },
  });

  assert.deepEqual(reply, { status: 400, json: { ok: false, error: "unknown field op" } });
  assert.equal(robot.calls.length, 0);
});

test("old firmware: settings.get and health gain the fields the panel reads", async () => {
  const robot = fakeRobot({
    "settings.get": { ok: true, code: 200, hostname: "robot" },
    health: { ok: true, code: 200, version: "v0.3.0", free_heap: 1000 },
  });
  const bridge = createBridge(robot);

  const settings = (await bridge.handle({ method: "GET", path: "/settings" })).json;
  assert.deepEqual(settings.wifi_networks, []);
  assert.deepEqual(settings.face_pose, []);
  assert.equal(settings.push_button, false);

  const health = (await bridge.handle({ method: "GET", path: "/health" })).json;
  assert.equal(health.heap_size, 0);
  assert.equal(health.cpu_temp_c, null);
  assert.deepEqual(health.wifi, { connected: false, ip: "", rssi: 0, hostname: "" });
});

test("new firmware: its own settings and health values win", async () => {
  const robot = fakeRobot({
    "settings.get": { ok: true, code: 200, wifi_networks: ["home"], push_button: true },
    health: { ok: true, code: 200, heap_size: 300000, cpu_temp_c: 41.5 },
  });
  const bridge = createBridge(robot);

  const settings = (await bridge.handle({ method: "GET", path: "/settings" })).json;
  assert.deepEqual(settings.wifi_networks, ["home"]);
  assert.equal(settings.push_button, true);
  assert.equal((await bridge.handle({ method: "GET", path: "/health" })).json.cpu_temp_c, 41.5);
});

test("old firmware: only changed settings are sent, then read back", async () => {
  const saved = { ok: true, code: 200, volume: 70, sleep_timeout: 10, hostname: "robot" };
  const robot = fakeRobot({
    "settings.get": () => saved,
    "settings.set": (fields) => {
      Object.assign(saved, fields);
      return { ok: true, code: 200 };
    },
  });
  const bridge = createBridge(robot);

  const reply = await bridge.handle({
    method: "POST",
    path: "/settings",
    body: { volume: 40, sleep_timeout: 10, hostname: "robot" },
  });

  assert.equal(reply.status, 200);
  assert.equal(reply.json.volume, 40);
  const set = robot.calls.find((call) => call.op === "settings.set");
  assert.deepEqual(set?.fields, { volume: 40 });
});

test("old firmware: a change it would drop in silence is refused", async () => {
  const robot = fakeRobot({
    "settings.get": { ok: true, code: 200, volume: 70, sleep_timeout: 10 },
    "settings.set": { ok: true, code: 200 },
  });
  const bridge = createBridge(robot);

  const reply = await bridge.handle({
    method: "POST",
    path: "/settings",
    body: { volume: 40, sleep_timeout: 30 },
  });

  assert.equal(reply.status, 501);
  assert.match(String(reply.json.error), /too old to save sleep_timeout/);
  assert.ok(!robot.calls.some((call) => call.op === "settings.set"));
});

test("old firmware: a setting it does not report is not sent to it", async () => {
  const robot = fakeRobot({
    "settings.get": { ok: true, code: 200, volume: 70 },
    "settings.set": { ok: true, code: 200 },
  });

  const reply = await createBridge(robot).handle({ method: "POST", path: "/settings", body: { mic: true } });

  assert.equal(reply.status, 501);
  assert.match(String(reply.json.error), /too old to save mic/);
  assert.ok(!robot.calls.some((call) => call.op === "settings.set"));
});

test("oldFirmware is true only for a robot that lacks the new ops", async () => {
  const offline = createBridge({
    request: async () => {
      throw new Error("no serial port found");
    },
  });

  assert.equal(await createBridge(fakeRobot({})).oldFirmware(), true);
  assert.equal(await createBridge(fakeRobot({ "anim.get": { ok: true, code: 200 } })).oldFirmware(), false);
  assert.equal(await offline.oldFirmware(), false);
});

test("old firmware: ops it lacks answer 501 with a firmware hint", async () => {
  const bridge = createBridge(fakeRobot({}));

  const reply = await bridge.handle({ method: "GET", path: "/settings/actions" });

  assert.equal(reply.status, 501);
  assert.match(String(reply.json.error), /firmware is too old.*actions\.get/);
});

test("old firmware: GET /anim answers the last pose set here", async () => {
  const robot = fakeRobot({ anim: (fields) => ({ ok: true, code: 200, animation: fields.name }) });
  const bridge = createBridge(robot);

  assert.equal((await bridge.handle({ method: "GET", path: "/anim" })).json.animation, "none");
  await bridge.handle({ method: "POST", path: "/anim", query: query("name=reading") });
  assert.equal((await bridge.handle({ method: "GET", path: "/anim" })).json.animation, "reading");
});

test("the old-firmware check is asked again after a while, a new-firmware answer is kept", async () => {
  let clock = 0;
  const replies = { "settings.get": { ok: true, code: 200 }, "settings.set": { ok: true, code: 200 } };
  const robot = fakeRobot(replies);
  const bridge = createBridge({ request: robot.request, now: () => clock });
  const save = () => bridge.handle({ method: "POST", path: "/settings", body: { volume: 1 } });
  const probes = () => robot.calls.filter((call) => call.op === "anim.get").length;

  await save();
  await save();
  assert.equal(probes(), 1);

  clock = 31_000;
  replies["anim.get"] = { ok: true, code: 200, animation: "none" };
  await save();
  assert.equal(probes(), 2);

  clock = 120_000;
  await save();
  assert.equal(probes(), 2);
});

test("GET /auth reports no token and the robot's link mode", async () => {
  const robot = fakeRobot({
    sync: { proto: 1, provisioning: false, link_mode: "usb" },
    health: { ok: true, code: 200, version: "v0.4.0", wifi_configured: false },
  });

  const reply = await createBridge(robot).handle({ method: "GET", path: "/auth" });

  assert.deepEqual(reply.json, {
    ok: true,
    version: "v0.4.0",
    required: false,
    wifi_configured: false,
    link_mode: "usb",
    provisioning: false,
  });
});

test("state tells ready, setup and offline apart", async () => {
  const ready = createBridge(fakeRobot({ sync: { provisioning: false, link_mode: "usb" } }));
  const setup = createBridge(fakeRobot({ sync: { provisioning: true, link_mode: "" } }));
  const offline = createBridge({
    request: async () => {
      throw new Error("no serial port found");
    },
  });

  assert.deepEqual(await ready.state(), { state: "ready" });
  assert.deepEqual(await setup.state(), { state: "setup" });
  assert.deepEqual(await offline.state(), { state: "offline", error: "no serial port found" });
});

test("a robot that cannot be reached answers 503 with the reason", async () => {
  const bridge = createBridge({
    request: async () => {
      throw new Error("serial request timed out (op=health)");
    },
  });

  const reply = await bridge.handle({ method: "GET", path: "/health" });

  assert.deepEqual(reply, {
    status: 503,
    json: { ok: false, error: "serial request timed out (op=health)" },
  });
});

test("setup routes are refused like outside the setup Wi-Fi", async () => {
  const robot = fakeRobot({});
  const reply = await createBridge(robot).handle({ method: "POST", path: "/setup/servo", body: { all: 90 } });

  assert.deepEqual(reply, { status: 400, json: { ok: false, error: "setup only in AP mode" } });
  assert.equal(robot.calls.length, 0);
});

test("unknown paths are 404 and wrong methods 405", async () => {
  const bridge = createBridge(fakeRobot({}));

  assert.equal((await bridge.handle({ method: "GET", path: "/nope" })).status, 404);
  assert.equal((await bridge.handle({ method: "DELETE", path: "/settings" })).status, 405);
  assert.equal((await bridge.handle({ method: "GET", path: "/play" })).status, 405);
});

test("extension routes map to the ext op and cannot rename the call", async () => {
  const robot = fakeRobot({ ext: { ok: true, code: 200, line1: "HI" } });
  const bridge = createBridge(robot);

  const reply = await bridge.handle({
    method: "POST",
    path: "/extensions/lcd1602/text",
    body: { line1: "HI", op: "factory_reset", id: "other" },
  });

  assert.deepEqual(reply.json, { ok: true, line1: "HI" });
  assert.deepEqual(robot.calls[0].fields, { line1: "HI", id: "lcd1602", suffix: "text", method: "POST" });
});

test("POST /play/<name> plays the spooled clip with that pose", async () => {
  /** @type {unknown[]} */
  const played = [];
  const bridge = createBridge({
    request: fakeRobot({}).request,
    play: async (opts) => {
      played.push(opts);
      return { ok: true, code: 200, played_ms: 1200 };
    },
  });

  assert.equal(bridge.takesWav("POST", "/play/thinking"), true);
  assert.equal(bridge.takesWav("POST", "/settings"), false);

  const reply = await bridge.handle({ method: "POST", path: "/play/thinking", body: "/tmp/clip.wav" });

  assert.deepEqual(reply.json, { ok: true, played_ms: 1200 });
  assert.deepEqual(played, [{ path: "/tmp/clip.wav", name: "thinking" }]);
  assert.equal((await bridge.handle({ method: "POST", path: "/play", body: "" })).json.error, "empty body");
});
