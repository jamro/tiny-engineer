/**
 * Build a device WebSocket URL on port 81 from an HTTP base URL.
 * Device has no TLS on port 81 — `https:` bases are rejected.
 * @param {string} baseUrl
 * @param {string} pathname
 * @param {string | null} token
 * @param {string} command
 * @returns {string}
 */
function deviceWebSocketUrl(baseUrl, pathname, token, command) {
  const http = new URL(baseUrl);
  if (http.protocol === "https:") {
    throw new Error(
      `${command} HTTP transport requires an http: robot URL (device has no TLS on port 81)`,
    );
  }
  if (http.protocol !== "http:") {
    throw new Error(`${command} HTTP transport requires an http: robot URL, got ${http.protocol}`);
  }
  const ws = new URL(http.href);
  ws.protocol = "ws:";
  ws.port = "81";
  ws.pathname = pathname;
  ws.search = "";
  ws.hash = "";
  if (token) {
    ws.search = `token=${encodeURIComponent(token)}`;
  }
  return ws.toString();
}

/**
 * Build the outbound-events WebSocket URL from an HTTP base URL.
 * @param {string} baseUrl
 * @param {string | null} [token]
 * @returns {string}
 */
export function eventsWebSocketUrl(baseUrl, token = null) {
  return deviceWebSocketUrl(baseUrl, "/events", token, "watch");
}

/**
 * Build the microphone PCM WebSocket URL from an HTTP base URL.
 * @param {string} baseUrl
 * @param {string | null} [token]
 * @returns {string}
 */
export function micWebSocketUrl(baseUrl, token = null) {
  return deviceWebSocketUrl(baseUrl, "/mic", token, "record");
}

/**
 * Options for a device WebSocket on port 81.
 * `family: 4` skips the IPv6 lookup. On macOS that lookup stalls `.local`
 * for longer than a short handshake timer, which surfaces as
 * "Opening handshake has timed out" before the name resolves.
 */
export const deviceWebSocketOptions = {
  family: 4,
  handshakeTimeout: 10_000,
};

/**
 * Redact the token query for logs/errors.
 * @param {string} url
 * @returns {string}
 */
export function redactEventsUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.searchParams.has("token")) {
      parsed.searchParams.set("token", "***");
    }
    return parsed.toString();
  } catch {
    return url.replace(/([?&]token=)[^&]*/i, "$1***");
  }
}
