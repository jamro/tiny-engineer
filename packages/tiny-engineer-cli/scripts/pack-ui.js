// Puts the web control panel into this package for `tiny-engineer ui`.
// `npm pack` / `npm publish` run it as prepack; postpack removes the copy.
//   node scripts/pack-ui.js          build ui/ and copy the page to ./ui/index.html
//   node scripts/pack-ui.js --clean  remove ./ui
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(packageRoot, "..", "..", "ui");
const dest = join(packageRoot, "ui");

function npm(...args) {
  const result = spawnSync("npm", args, { cwd: source, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

rmSync(dest, { recursive: true, force: true });

if (!process.argv.includes("--clean")) {
  if (!existsSync(join(source, "package.json"))) {
    console.error("pack-ui: ui/ not found; pack from a repo checkout");
    process.exit(1);
  }
  npm("ci");
  npm("run", "build");
  mkdirSync(dest, { recursive: true });
  copyFileSync(join(source, "dist", "index.html"), join(dest, "index.html"));
  console.log("pack-ui: copied ui/dist/index.html");
}
