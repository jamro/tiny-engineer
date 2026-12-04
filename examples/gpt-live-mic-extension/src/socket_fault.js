/**
 * One line for a socket failure. Drops any query string so a token in a URL stays out of the log.
 * @param {unknown} err
 * @returns {string}
 */
export function socketFault(err) {
  if (!err || typeof err !== "object") return "";
  const code = "code" in err && err.code != null ? String(err.code) : "";
  const message = "message" in err && err.message != null ? String(err.message) : "";
  const safe = message.replace(/[?#][^\s]*/g, "");
  return [code, safe].filter((part) => part.length > 0).join(" ");
}
