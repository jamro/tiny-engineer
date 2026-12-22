## Behaviour

Test handlers **block** until the test finishes. The client waits. After each test, OLED returns to `ROBOT READY` plus IP (or `WIFI FAIL`).

`/anim` responses return immediately; typing motion runs in the main loop via non-blocking servo updates. Animation switches may defer up to 1s so the active animation holds its minimum duration; only the latest pending request is applied. Continuous animations (`typing`, `reading`, `thinking`, `talking`, `listening`, `waiting`) that stay active longer than `continuous_timeout` minutes switch to `attention`, which holds ~1 minute then finishes to `none`. Re-`POST`ing the same continuous animation (e.g. `typing` while already `typing`) does not restart motion, but resets the continuous-timeout clock.

The onboard RGB LED follows the active animation (see [RGB LED](#rgb-led)).

`POST /play` holds the connection until the clip ends. A long live stream uses [`ws://<host>:81/play`](websocket.md#websocket-wshost81play) and does not hold HTTP.

One request at a time — the Arduino `WebServer` is single-threaded. While `POST /play` streams, other HTTP requests wait. A `/play` WebSocket clip does not.

