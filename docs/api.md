# API

Tiny Engineer talks to a host over four APIs. This page is the map. Wire details live in the linked docs.

| API | Transport | Doc |
| --- | --- | --- |
| REST | JSON and WAV over HTTP, **port 80** | [REST](api/rest.md) · [OpenAPI](api/openapi.yaml) |
| WebSocket | JSON events and raw PCM, **port 81** | [WebSocket](api/websocket.md) · [AsyncAPI](api/asyncapi.yaml) |
| USB serial | Framed COBS on the USB CDC port | [Serial protocol](api/serial.md) · [protocol.yml](api/serial/protocol.yml) |
| CLI | Host commands (`npx -y tiny-engineer`) | [CLI](api/cli.md) |

HTTP and WebSocket listen after STA Wi-Fi connects, and during setup AP mode at `http://192.168.4.1/`. Base URL is the board IP (OLED / serial) or `http://tiny-engineer.local` (mDNS, 2.4 GHz only). USB-only mode (`link_mode` `usb`) disables Wi-Fi station and both sockets after reboot; control then uses the [serial protocol](api/serial.md). Host CLI, transport, and the daemon that holds the port: [CLI](api/cli.md) (legacy map: [serial.md](serial.md)).

When the robot is not yet provisioned, control calls fail until a connection mode is chosen. Setup routes stay available on the setup AP. Full rules: [REST](api/rest.md).

## Auth

An empty `access_token` (default) means no auth. When a token is set, REST JSON routes require `Authorization: Bearer <token>`, and WebSocket clients pass `?token=<access_token>`. Serial has no Bearer. `GET /auth` is always public. HTML panel routes stay public. Details: [REST](api/rest.md), [WebSocket](api/websocket.md#websocket-wshost81events).

## Audio

Audio is not a separate API. PCM is 22050 Hz, mono, signed 16-bit little-endian. One busy lock covers HTTP play, WebSocket `/play`, and serial play.

| Direction | REST | WebSocket | Serial |
| --- | --- | --- | --- |
| Microphone, device to host | — | [`/mic`](api/websocket.md#websocket-wshost81mic) | stream kind 5 ([serial](api/serial.md#protocol-overview)) |
| Speaker, WAV file | [`POST /play`](api/rest.md#post-play) | — | op `play` ([serial](api/serial.md#protocol-overview)) |
| Speaker, live | chunked `POST /play` holds the HTTP connection | [`/play`](api/websocket.md#websocket-wshost81play) | same `play` stream |

Voice cues travel inside the WAV (`tecu` chunk) on `POST /play` and serial `play`. Grammar: [Voice cues](api/rest.md#voice-cues). WebSocket `/play` sends raw PCM after a JSON name frame and does not carry cues. Push-to-talk cuts a clip on every transport: [Play cut off by push-to-talk](api/websocket.md#play-cut-off-by-push-to-talk).

## Where to change code

REST routes and access rules: [`src/http/routes.cpp`](../src/http/routes.cpp). Driving the robot from an agent: [integration.md](integration.md).
