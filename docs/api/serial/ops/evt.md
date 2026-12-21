## Serial `Evt` frames

Same JSON payload as the WebSocket text frame ([Outbound events](websocket.md#outbound-events)), packed as a typed serial message (`Evt`). No Bearer. Best-effort: if the CDC transmit buffer cannot take the frame, that serial copy is dropped and WebSocket delivery is unaffected. Host CLI and the daemon that holds the port: [serial.md](../serial.md).

CLI: `tiny-engineer watch` (`http:` base → WebSocket; `--transport serial` → `Evt` frames).
