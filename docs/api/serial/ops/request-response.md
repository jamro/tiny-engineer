## Send a request and read its response

This example asks a configured robot to start [`anim`](#anim). USB serial uses the robot’s USB CDC port, the same data port used for flashing. Do not send the JSON as a line of text.

1. **Host → robot:** Build a `Req` frame (`type=1`) with `ver=1`, request ID `42`, `flags=0`, and `len` set to the byte count of the JSON payload:

   ```json
   {"op":"anim","name":"typing"}
   ```

   Join the [7-byte header](#framing) and payload, COBS-encode them together, then append the `0x00` delimiter.

2. **Robot → host:** Read through the delimiter and COBS-decode the bytes before it. Find a `Res` frame (`type=2`) with the same request ID `42`; logs, events, or streams can arrive on the same connection. Read `len` bytes after the header. A successful response is:

   ```json
   {"ok":true,"code":200,"animation":"typing"}
   ```

   `animation` reports the pose playing at reply time, so it may still be the previous one. On failure, the reply includes `"ok":false`, a numeric `code`, and an `error` string. `ping` and `sync` as `Req` reply with a Sync frame (`type=6`) and the same request ID; other ops reply with `Res`.
