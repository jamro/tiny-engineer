# GPT-Live microphone example

Host program that listens to the Tiny Engineer microphone extension and plays a GPT-Live reply on the robot speaker. It is not part of `tiny-engineer`. It does not use the host daemon. It talks to the robot over the port 81 sockets.

The board is half-duplex. Hold the microphone button to talk. Release it, and the reply plays. Playback starts only when a GPT-Live reply has audible energy, and a second without that energy ends the clip. Press the button again to interrupt playback. Audio still arriving while the button is held is discarded. Audio after release is the next reply.

Enable the `mic` extension on the robot before starting. Reply audio uses `ws://<host>:81/play`, not `POST /play`. The robot firmware must serve that path. Port 81 accepts 6 WebSocket clients. A daemon reaction listener may already be using one.

Copy the example env file, fill it in, install dependencies, then start the program:

```bash
cp .env.example .env
npm install
node src/main.js
```

`.env` lives in this directory (`examples/gpt-live-mic-extension/.env`), not in the shell's current directory. A missing file is fine. Variables already set in the process win over the file. `TINY_ENGINEER_URL` must be `http`. Leave `TINY_ENGINEER_TOKEN` empty when the robot has no access token. The process exits if the URL or `OPENAI_API_KEY` is missing. It logs socket open and close, microphone holds, live events, and play results. A socket error line includes the error code. `play open` means the play handshake finished. `robot down` means the microphone and event sockets are gone and the process does not reconnect. Each line starts with the local time, milliseconds since the process started, and `dt=` milliseconds since the previous line. A turn logs `latency reply` from the button press to the first model audio and `latency speak` from release until playback starts. `play ok` includes `wall_ms`, the host time from the pose name until the robot finishes the clip. It does not print the token or the API key.

```bash
npm test
```
