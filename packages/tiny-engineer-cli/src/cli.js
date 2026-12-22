import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { loadDotEnv } from "./config/env.js";
import { runExt } from "./commands/ext.js";
import {
  runHealth,
  runPark,
  runReset,
  runServo,
  runSettings,
  runTest,
} from "./commands/parity.js";
import { runDaemon } from "./daemon/commands.js";
import { runMonitor } from "./commands/monitor.js";
import { runPort } from "./commands/port.js";
import { runRules } from "./commands/rules.js";
import { runRecord } from "./commands/record.js";
import { runWatch } from "./commands/watch.js";
import { rootHelp } from "./help/root.js";
import { get as getIntegration, list as listIntegrations } from "./integrations/registry.js";
import { validateAnimName, validatePlayAnimName } from "./robot/client.js";
import { loadCueFile, withCueChunk } from "./robot/cues.js";
import { formatRobotError, robotPlay, robotSetAnim } from "./robot/transport.js";
import {
  parseAnimArgs,
  parseCommonArgs,
  parsePlayArgs,
  stripGlobalFlags,
} from "./util/args.js";
import { createOutput } from "./util/output.js";
import { createStyle, detectColor } from "./util/style.js";
import { readStdin } from "./util/stdin.js";
import { runDoctor } from "./wizard/doctor.js";
import { runSetup } from "./wizard/setup.js";
import { runUninstall } from "./wizard/uninstall.js";

const { version } = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
);

function printHelp() {
  console.log(rootHelp(listIntegrations().join(", ")));
}

/**
 * @param {import("./util/output.js").Output} out
 * @param {string[]} argv
 * @param {boolean} quietGlobal
 */
async function runHook(out, argv, quietGlobal) {
  const opts = parseCommonArgs(argv);
  const quiet = quietGlobal || opts.quiet;
  const localOut = quiet === out.quiet ? out : createOutput({ quiet, style: out.style });

  if (opts.error) {
    localOut.error(opts.error);
    process.exitCode = 1;
    return;
  }
  if (opts.help) {
    printHelp();
    return;
  }

  const ide = opts.rest[0];
  const available = listIntegrations().join(", ") || "(none)";
  if (!ide) {
    localOut.error(`hook needs an integration id, e.g. tiny-engineer hook cursor (available: ${available})`);
    process.exitCode = 1;
    return;
  }

  const integration = getIntegration(ide);
  if (!integration) {
    localOut.error(`Unknown integration: ${ide} (available: ${available})`);
    process.exitCode = 1;
    return;
  }

  const stdinText = await readStdin();
  const input = integration.parseHook(opts.rest.slice(1), stdinText);
  if (!input) {
    process.exitCode = 0;
    return;
  }

  const anim = integration.mapToAnim(input);
  if (anim) {
    // Fail-open: ignore result so an offline robot never stalls the agent.
    await robotSetAnim(anim, { url: opts.url, transport: opts.transport, port: opts.port });
  }

  await integration.afterAnim?.({
    anim,
    input,
    url: opts.url,
    transport: opts.transport,
    port: opts.port,
  });

  const fileLines = integration.describeFiles?.(input, localOut.style) ?? [];
  for (const line of fileLines) {
    localOut.info(line);
  }

  integration.respond?.({ animPosted: Boolean(anim), anim, input });

  // Claude Code async hooks have no timeout; exit so undici connect attempts
  // cannot linger ~10s after a timed-out POST.
  if (integration.hardExitAfterPost && anim) {
    process.exit(0);
  }
  process.exitCode = 0;
}

/**
 * @param {import("./util/output.js").Output} out
 * @param {string[]} argv
 * @param {boolean} quietGlobal
 */
async function runAnim(out, argv, quietGlobal) {
  const opts = parseAnimArgs(argv);
  const quiet = quietGlobal || opts.quiet;
  const localOut = quiet === out.quiet ? out : createOutput({ quiet, style: out.style });

  if (opts.error) {
    localOut.error(opts.error);
    process.exitCode = 1;
    return;
  }
  if (opts.help) {
    printHelp();
    return;
  }

  const name = /** @type {string} */ (opts.name);
  const invalid = validateAnimName(name);
  if (invalid) {
    localOut.error(invalid);
    process.exitCode = 1;
    return;
  }

  const result = await robotSetAnim(name, {
    url: opts.url,
    transport: opts.transport,
    port: opts.port,
  });
  if (!result.ok) {
    localOut.error(formatRobotError(result));
    process.exitCode = 1;
    return;
  }
  localOut.ok(`animation ${name} → ${localOut.style.dim(result.target ?? "robot")}`);
  process.exitCode = 0;
}

/**
 * @param {import("./util/output.js").Output} out
 * @param {string[]} argv
 * @param {boolean} quietGlobal
 */
async function runPlay(out, argv, quietGlobal) {
  const opts = parsePlayArgs(argv);
  const quiet = quietGlobal || opts.quiet;
  const localOut = quiet === out.quiet ? out : createOutput({ quiet, style: out.style });

  if (opts.error) {
    localOut.error(opts.error);
    process.exitCode = 1;
    return;
  }

  if (opts.name) {
    const invalid = validatePlayAnimName(opts.name);
    if (invalid) {
      localOut.error(invalid);
      process.exitCode = 1;
      return;
    }
  }

  let wav;
  try {
    wav = readFileSync(opts.wavPath);
  } catch (err) {
    localOut.error(`cannot read ${opts.wavPath}: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  // Voice cues: checked here, so a bad file stops before anything is sent.
  let cues = null;
  try {
    cues = loadCueFile(/** @type {string} */ (opts.wavPath), { cuesPath: opts.cues, noCues: opts.noCues });
    if (cues) wav = withCueChunk(wav, cues.text);
  } catch (err) {
    localOut.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const pose = opts.name ?? "talking";
  const result = await robotPlay({
    wav,
    wavPath: opts.wavPath,
    cuesPath: cues?.path,
    name: opts.name,
    url: opts.url,
    transport: opts.transport,
    port: opts.port,
  });
  if (!result.ok) {
    localOut.error(formatRobotError(result));
    process.exitCode = 1;
    return;
  }
  // Over serial the daemon reads the cue file again: show what it sent.
  const cueCount = result.cuesIgnored ? 0 : (result.cuesSent ?? cues?.count ?? 0);
  const cueNote = cueCount > 0 ? `, ${cueCount} cue${cueCount === 1 ? "" : "s"}` : "";
  localOut.ok(
    `played ${basename(/** @type {string} */ (opts.wavPath))} (${pose}${cueNote}) → ${localOut.style.dim(result.target ?? "robot")}`,
  );
  // The clip played, so exit 0: a caller that retries on failure must not play it twice.
  if (result.cuesIgnored) {
    localOut.warn("the clip played without its cues: the running daemon is older than voice cues. Run `tiny-engineer daemon restart` before the next play");
  } else if (cues && cueCount !== cues.count) {
    localOut.warn(`the cue file changed before the daemon read it: ${cueCount} of ${cues.count} cues sent`);
  }
  process.exitCode = 0;
}

/**
 * @param {string[]} argv
 */
export async function run(argv) {
  loadDotEnv();

  const global = stripGlobalFlags(argv);
  const style = createStyle({
    color: detectColor(process.stdout) || detectColor(process.stderr),
  });
  const out = createOutput({ quiet: global.quiet, style });

  const args = global.rest;
  if (args.length === 0 || args[0] === "-h" || args[0] === "--help") {
    printHelp();
    return;
  }
  if (args[0] === "-v" || args[0] === "--version") {
    console.log(version);
    return;
  }

  const [command, ...rest] = args;

  switch (command) {
    case "setup":
      await runSetup(out, rest);
      return;
    case "uninstall":
      await runUninstall(out, rest);
      return;
    case "doctor":
      await runDoctor(out, rest);
      return;
    case "hook":
      await runHook(out, rest, global.quiet);
      return;
    case "anim":
      await runAnim(out, rest, global.quiet);
      return;
    case "play":
      await runPlay(out, rest, global.quiet);
      return;
    case "settings":
      await runSettings(out, rest, global.quiet);
      return;
    case "ext":
      await runExt(out, rest, global.quiet);
      return;
    case "test":
      await runTest(out, rest, global.quiet);
      return;
    case "servo":
      await runServo(out, rest, global.quiet);
      return;
    case "park":
      await runPark(out, rest, global.quiet);
      return;
    case "health":
      await runHealth(out, rest, global.quiet);
      return;
    case "reset":
      await runReset(out, rest, global.quiet);
      return;
    case "monitor":
      await runMonitor(out, rest);
      return;
    case "watch":
      await runWatch(out, rest);
      return;
    case "record":
      await runRecord(out, rest);
      return;
    case "rules":
      await runRules(out, rest);
      return;
    case "port":
      await runPort(out, rest);
      return;
    case "daemon":
      await runDaemon(out, rest);
      return;
    default:
      out.error(`Unknown command: ${command}`);
      printHelp();
      process.exitCode = 1;
  }
}
