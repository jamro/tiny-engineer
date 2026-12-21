# CLI

Control the robot from your terminal without writing an HTTP or USB client. Run with Node.js 18 or later; no global installation is needed.

## Quick start

Finish [robot setup](https://tinyengineer.dev/build/setup/) first. For Wi‑Fi, run the commands below from a computer on the same local network; the default URL is `http://tiny-engineer.local`. If the name does not resolve, add `--url http://ROBOT_IP` using the IP on the OLED. If you set an access token, configure [`TINY_ENGINEER_TOKEN`](#config-and-auth).

1. **Check the connection:** `npx -y tiny-engineer doctor` reports the chosen transport, configuration, and device health.
2. **Make the robot type:** `npx -y tiny-engineer anim typing` starts alternating hand movements.
3. **Play a file:** `npx -y tiny-engineer play clip.wav` plays a local WAV file on the robot. Use a 22050 Hz, 16-bit mono PCM WAV.

**Using a USB cable?** Connect a USB data cable and add `--transport serial`, for example `npx -y tiny-engineer doctor --transport serial`. The robot’s **Connection** setting controls whether it joins Wi‑Fi; `--transport` controls how this CLI invocation reaches it. The CLI defaults to HTTP and does not fall back to USB automatically. See [Host transport and ports](#host-transport-and-ports) for persistent settings and port selection.

[IDE integration guide](../integration.md) · [USB wire protocol](serial.md) · [Command reference](#commands)
