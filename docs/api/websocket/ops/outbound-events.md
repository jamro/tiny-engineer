## Outbound events

The default build does not emit events. The WebSocket and serial paths stay up so an extension or a mod can publish. Built-in producers are the push-button extension (`push_button`) and the microphone extension (`mic`), each off until enabled. Mods such as the [bell button](../../mods/bell_button/README.md) use the push-button extension.

Producers publish a versioned JSON envelope to `/events` clients and as one serial `Evt` frame. REST stays inbound-only. Client payloads on `/events` are ignored. There is no replay of past events. Microphone PCM is binary on `/mic` only, never on `/events`. Speaker PCM from the host is binary on `/play`.

Push-button producer (`source` `push-button`) publishes:

| `type` | When |
| --- | --- |
| `button.down` / `button.up` | Immediate on debounced press / release |
| `button.click` | **350 ms** after a short release if no second press in that window |
| `button.double_click` | Second short press whose down falls within 350 ms of the first short up (no `button.click` for that pair) |
| `button.long_click` | Still held after **800 ms**; later release is `button.up` only (no click / double_click) |

Microphone producer (`source` `mic`) publishes only:

| `type` | When |
| --- | --- |
| `mic.down` / `mic.up` | Debounced press / release. No click, double-click, or long-click |

PCM for that hold is a separate binary stream (below), not a JSON event.
