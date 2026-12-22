## Connection and request rules

The HTTP server listens on **port 80** after the robot joins Wi‑Fi or at `http://192.168.4.1/` on its temporary setup network. The robot joins 2.4 GHz Wi‑Fi. Use its IP address (OLED or serial) or `http://tiny-engineer.local` (mDNS). The firmware answers both IPv4 and IPv6 link-local mDNS queries. If the hostname is slow to resolve, use `curl -4` or the OLED IP.

### Authentication

An empty `access_token` (the default) turns auth off. When a token is configured, protected routes require `Authorization: Bearer <token>`. A missing or wrong token returns **401** `{"ok":false,"error":"unauthorized"}`. [`GET /auth`](#get-auth) and the HTML panel are public; the panel prompts for a token when it needs one. See [`src/http/routes.cpp`](../../src/http/routes.cpp) for the full access rules.

### Request and response format

API replies use `Content-Type: application/json` unless documented otherwise. Routes with input generally expect a JSON object and `Content-Type: application/json`. Exceptions: [`POST /anim`](#post-anim) uses a query parameter and [`POST /play`](#post-play) takes a WAV body. For JSON routes, query parameters or form fields return **400** `send a JSON body with Content-Type: application/json`; a JSON body that is not an object returns **400** `body must be a JSON object`.

Requests with an `Origin` header get `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: Authorization, Content-Type`, and `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`. A preflight `OPTIONS` returns **200**.

### Setup and connection modes

Control routes such as `/anim`, `/test/*`, and `/play` return **503** `{"ok":false,"error":"not provisioned"}` until a connection mode is chosen. Setup routes stay available on the setup network: `/`, `/config`, `/auth`, `/health`, `/settings`, `/setup/servo`, `/setup/led`, `/setup/audio`, `/setup/oled`, and `/servos/park`. On the setup AP, `GET /` redirects to `/config`. Settings, auth, and health report the chosen mode as `link_mode`: `wifi` or `usb`. USB-only mode disables Wi‑Fi and HTTP; use the [USB serial protocol](serial.md).

If Wi‑Fi credentials are missing or fail, the robot opens `TinyEngineer-XXXX` and serves the [setup wizard](https://tinyengineer.dev/build/setup/) at `/config`. The phone can open it as a captive portal: DHCP advertises the portal URL (option 114), and DNS resolves names to the setup IP. See also [hardware tests](../hardware/testing.md) and [IDE integration](../integration.md).
