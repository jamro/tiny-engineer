import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { resolveTransport } from "../config/env.js";
import { serialPlay, serialRequest } from "../daemon/robot.js";
import { createBridge } from "../ui/bridge.js";
import { startUiServer } from "../ui/server.js";
import { parseCommonArgs } from "../util/args.js";

export const DEFAULT_LISTEN_PORT = 8317;

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * The built control panel page: the copy shipped in the npm package, else the
 * build output of a repo checkout.
 * @param {string} [packageRoot]
 * @returns {string | null}
 */
export function findUiPage(packageRoot = PACKAGE_ROOT) {
  const candidates = [
    join(packageRoot, "ui", "index.html"),
    join(packageRoot, "..", "..", "ui", "dist", "index.html"),
  ];
  return candidates.find((path) => existsSync(path)) ?? null;
}

/**
 * @param {string[]} argv
 * @returns {ReturnType<typeof parseCommonArgs> & { listen: number }}
 */
export function parseUiArgs(argv) {
  let listen = DEFAULT_LISTEN_PORT;
  /** @type {string | undefined} */
  let error;
  /** @type {string[]} */
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const inline = arg.startsWith("--listen=") ? arg.slice("--listen=".length) : undefined;
    if (arg !== "--listen" && inline === undefined) {
      rest.push(arg);
      continue;
    }
    const value = inline ?? argv[++i];
    const port = Number(value);
    if (!value || !Number.isInteger(port) || port < 0 || port > 65535) {
      error = "--listen requires a TCP port number";
      continue;
    }
    listen = port;
  }
  const common = parseCommonArgs(rest);
  if (!common.error && common.rest.length > 0) {
    error ??= `unknown argument ${common.rest[0]}`;
  }
  return { ...common, error: common.error ?? error, listen };
}

const HELP = `Usage: tiny-engineer ui [--listen <tcp-port>] [--port <path>]

Open the robot's web control panel over USB serial, for a robot set to
USB-only (Wi-Fi off). Serves the panel on this computer only, at
http://localhost:${DEFAULT_LISTEN_PORT}, and passes each request to the robot through
the host daemon. Ctrl+C stops the server. The daemon keeps running.

The same address answers the HTTP API (docs/api.md), so curl works against
it. /events and /mic are not served: use tiny-engineer watch and record.

Setup-only steps (servo ranges, screen rotation, LED mapping) stay in the
robot's setup Wi-Fi wizard.

Options:
  --listen <tcp-port>   Port to serve on (default ${DEFAULT_LISTEN_PORT}; 0 picks a free one)
  --port <path>         Serial port of the robot (default: auto-detect)
`;

/**
 * @param {import("../util/output.js").Output} out
 * @param {string[]} argv
 */
export async function runUi(out, argv) {
  const opts = parseUiArgs(argv);
  if (opts.error) {
    out.error(opts.error);
    process.exitCode = 1;
    return;
  }
  if (opts.help) {
    console.log(HELP);
    return;
  }

  // The panel is for USB, whatever the saved transport: over Wi-Fi the robot serves it.
  const resolved = resolveTransport(opts.transport ?? "serial");
  if (resolved.error) {
    out.error(resolved.error);
    process.exitCode = 1;
    return;
  }
  if (resolved.transport !== "serial" || opts.url) {
    out.error("ui serves the panel over USB serial. Over Wi-Fi, open the robot's own address in a browser");
    process.exitCode = 1;
    return;
  }

  const pagePath = findUiPage();
  if (!pagePath) {
    out.error(
      "web panel build not found. In a repo checkout run: npm ci --prefix ui && npm run build --prefix ui",
    );
    process.exitCode = 1;
    return;
  }

  const port = opts.port ?? null;
  const bridge = createBridge({
    request: (op, fields, requestOpts) => serialRequest(op, fields, { port, ...requestOpts }),
    play: ({ path, name }) => serialPlay({ path, name, port }),
  });

  let server;
  try {
    server = await startUiServer({ page: readFileSync(pagePath), bridge, port: opts.listen });
  } catch (err) {
    const inUse = /** @type {{ code?: string }} */ (err)?.code === "EADDRINUSE";
    out.error(
      inUse
        ? `port ${opts.listen} is in use. Pick another with --listen <tcp-port>`
        : err instanceof Error ? err.message : String(err),
    );
    process.exitCode = 1;
    return;
  }

  out.ok(`web panel over USB serial → ${server.url}`);
  out.info("Ctrl+C to stop");
  if (await bridge.oldFirmware()) {
    out.warn(
      "this robot's firmware is older than the USB panel. Animations, servo moves, tests and some settings work; Actions, the saved Wi-Fi list, timeouts, face pose, push button and the API token need newer firmware",
    );
  }

  await new Promise((resolve) => {
    const stop = () => resolve(undefined);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  await server.close();
}
