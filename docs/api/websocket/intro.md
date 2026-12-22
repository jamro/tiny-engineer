# WebSocket API

Use WebSocket for live events and audio. Connect on **port 81** while the robot’s HTTP server is running (Wi‑Fi or the setup network). Use `ws://`, not `wss://`: the device does not offer TLS. The robot accepts **6** WebSocket clients in total across `/events`, `/mic`, and `/play`. In USB-only mode, use [USB serial](serial.md).

| Channel | Direction | What it carries |
| --- | --- | --- |
| [`/events`](#websocket-wshost81events) | Robot → your app | JSON events, such as a button press |
| [`/mic`](#websocket-wshost81mic) | Robot → your app | Binary microphone samples while push-to-talk is held |
| [`/play`](#websocket-wshost81play) | Your app → robot | Live binary speaker audio with JSON control and status replies |

## Quick start

Connect a [push button](https://tinyengineer.dev/customise/bell-button/), then open the robot’s web panel and turn on **Extensions → Push button → Enable extension** (`push_button`). With `websocat` installed, open `/events` and press the button. A connection alone does not produce events: extensions that send events are off by default, and past events are not replayed.

```bash
websocat "ws://tiny-engineer.local:81/events"
```

If you set an access token, use `ws://tiny-engineer.local:81/events?token=YOUR_TOKEN` instead. If the hostname does not resolve, replace it with the robot’s OLED IP and keep port `81`.

Expect a JSON message like this when you press the button:

```json
{"v":1,"type":"button.down","source":"push-button","ms":123456}
```

`ms` is the number of milliseconds since boot. See [Outbound events](#outbound-events) for the other button and microphone events.
