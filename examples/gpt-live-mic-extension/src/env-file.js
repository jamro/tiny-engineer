import { readFileSync } from "node:fs";

/**
 * Parse dotenv text. Blank lines and `#` comments are ignored.
 * An optional `export ` prefix is allowed. First key wins.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseDotEnv(text) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("export ")) trimmed = trimmed.slice("export ".length).trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (out[key] === undefined) out[key] = value;
  }
  return out;
}

/**
 * Read a dotenv file. A missing file or a read error yields an empty object.
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
export function loadEnvFile(filePath) {
  try {
    return parseDotEnv(readFileSync(filePath, "utf8"));
  } catch {
    return {};
  }
}

/**
 * File values fill keys the process has not set. Process values win, including empty ones.
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} processEnv
 * @param {Record<string, string>} fileEnv
 * @returns {NodeJS.ProcessEnv}
 */
export function mergeEnv(processEnv, fileEnv) {
  /** @type {NodeJS.ProcessEnv} */
  const merged = { ...fileEnv };
  for (const [key, value] of Object.entries(processEnv)) {
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}
