# USB serial (map)

Tiny Engineer USB serial spans two docs:

| Topic | Doc |
| --- | --- |
| Wire protocol (COBS framing, ops, streams, `Evt`) | [api/serial.md](api/serial.md) · [protocol.yml](api/serial/protocol.yml) |
| Host CLI, transport, port selection, daemon | [api/cli.md](api/cli.md) |

Device `link_mode` (`wifi` \| `usb`) is chosen in the AP wizard and stored in NVS. Host transport (`http` \| `serial`) is how the CLI talks to the robot — see [api/cli.md](api/cli.md#host-transport-and-ports).

## Related

- API index: [api.md](api.md)
- REST: [api/rest.md](api/rest.md)
- WebSocket: [api/websocket.md](api/websocket.md)
- IDE hooks: [integration.md](integration.md)
