# USB serial protocol

Control Tiny Engineer through a USB data cable, even if the robot is in USB-only mode or cannot join your Wi‑Fi.

## Quick start

Finish [robot setup](https://tinyengineer.dev/build/setup/), connect the data cable, and run this with Node.js 18 or later:

```bash
npx -y tiny-engineer health --transport serial
```

Expect a health summary with the robot’s firmware version. If the CLI cannot find or open the port, see [Host transport and ports](cli.md#host-transport-and-ports). The [CLI](cli.md) handles framing and port access for scripts and terminal commands. Read on if you’re building a client that opens the USB serial port itself.
