# USB serial protocol

Control Tiny Engineer through a USB data cable in USB-only mode after setup. If saved Wi-Fi cannot connect, the robot opens the setup AP and serial then accepts only `ping`, `sync`, and `servos_park`.

## Quick start

Finish [robot setup](https://tinyengineer.dev/build/setup/) — Wi-Fi or USB-only on the Connection step — connect the data cable, and run this with Node.js 18 or later:

```bash
npx -y tiny-engineer health --transport serial
```

Expect a health summary with the robot’s firmware version. While the setup AP is up, `health` returns **503** `provisioning`; `ping` still works. See [Provisioning and behaviour](#provisioning-and-behaviour). If the CLI cannot find or open the port, see [Host transport and ports](cli.md#host-transport-and-ports). The [CLI](cli.md) handles framing and port access for scripts and terminal commands. Read on if you’re building a client that opens the USB serial port itself.
