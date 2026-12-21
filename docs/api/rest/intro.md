# REST API

Use REST to start an animation, read or change settings, or play a WAV file over Wi‑Fi. For live events or microphone data, use [WebSocket](websocket.md).

## Quick start

Finish [robot setup](https://tinyengineer.dev/build/setup/) in Wi‑Fi mode and put your computer on the same local network. Use `http://tiny-engineer.local` or replace the hostname with the IP shown on the robot’s OLED.

1. **Check the connection.** [`GET /auth`](#get-auth) is always public. Look for `"ok":true` and check `required` to see whether you need a token.

   ```bash
   curl http://tiny-engineer.local/auth
   ```

2. **Make the robot type.** [`POST /anim`](#post-anim) accepts `name` in the URL. Expect `"ok":true` and alternating hand movements. The reply’s `animation` may still show the previous pose until it finishes its minimum hold.

   ```bash
   curl -X POST "http://tiny-engineer.local/anim?name=typing"
   ```

   If `required` is `true`, send the same request with your access token:

   ```bash
   curl -X POST "http://tiny-engineer.local/anim?name=typing" \
     -H "Authorization: Bearer YOUR_TOKEN"
   ```

**If it fails:** Use the OLED IP if `.local` does not resolve. For `401 unauthorized`, check the Bearer token. For `503 not provisioned`, finish the Connection step of the setup wizard. If the robot is set to USB-only, use [USB serial](serial.md) or the [CLI](cli.md) instead.

Jump to: [Check device health](#get-health) · [Request an animation](#post-anim) · [Play a WAV file](#post-play)

