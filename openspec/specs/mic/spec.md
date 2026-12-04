# mic Specification

## Purpose

Lets the user enable an Extension-port I2S microphone that streams speech to the host while a push-to-talk button is held, and keeps that capture off the speaker.

## Requirements

### Requirement: Microphone defaults off
The setting `mic` MUST be a boolean on `GET /settings` and `POST /settings`, default **false** when unset, including after factory reset. Saving it MUST apply immediately without reboot.

#### Scenario: Fresh device
- **WHEN** the device boots with no stored `mic` value
- **THEN** `GET /settings` reports `mic` false and no microphone events or PCM are produced

#### Scenario: Factory reset clears the extension
- **WHEN** factory reset completes
- **THEN** `mic` is false

#### Scenario: Enable without reboot
- **WHEN** the client posts `{"mic": true}`
- **THEN** the extension is active before the next reboot

### Requirement: Microphone pin settings
The settings `mic_data_pin` and `mic_ptt_pin` MUST be integers on `GET /settings` and `POST /settings`. When unset, including after factory reset, they MUST default to **6** and **7**. Allowed values MUST be only **6**, **7**, **20**, and **21**, and the two values MUST differ. Any other value, or both pins equal, MUST be rejected with **400** and MUST NOT be saved. A valid pin MUST persist while `mic` is false. Saving MUST apply immediately without reboot when the extension is on.

#### Scenario: Fresh device defaults
- **WHEN** the device boots with neither pin stored
- **THEN** `GET /settings` reports `mic_data_pin` 6 and `mic_ptt_pin` 7

#### Scenario: Factory reset restores default pins
- **WHEN** factory reset completes
- **THEN** `mic_data_pin` is 6 and `mic_ptt_pin` is 7

#### Scenario: Off keeps the saved pins
- **WHEN** `mic` is false and the client posts `{"mic_data_pin": 21, "mic_ptt_pin": 20}`
- **THEN** the values are saved, `mic` stays false, and no microphone events are produced

#### Scenario: Invalid pin rejected
- **WHEN** the client posts `{"mic_data_pin": 8}`
- **THEN** the device answers 400, nothing from that request is saved, and the previous data pin remains

#### Scenario: Same pin rejected
- **WHEN** the client posts `{"mic_data_pin": 6, "mic_ptt_pin": 6}`
- **THEN** the device answers 400 and the previous pins remain

#### Scenario: Pin change while enabled rebinds
- **WHEN** `mic` is true and the client posts a different allowed `mic_ptt_pin`
- **THEN** the extension reads the new button pin before the next reboot

### Requirement: Enabled microphone claims both pins
While `mic` is true, the extension MUST claim both configured pins under the extension-pin-claims rules, using extension id `mic`. A save that would put either pin on a GPIO already claimed by another enabled extension MUST be rejected with **400**, MUST NOT save any field from that request, and MUST name the pin and the extension ids.

#### Scenario: Data pin overlaps push-button
- **WHEN** push-button is enabled on GP6 and the client enables `mic` with `mic_data_pin` 6
- **THEN** the device answers 400 naming GP6 and both extensions, and push-button stays enabled on GP6

#### Scenario: Distinct pins succeed
- **WHEN** push-button is enabled on GP20 and the client enables `mic` on data pin 6 and button pin 7
- **THEN** the save succeeds and both extensions are enabled

### Requirement: Extensions page owns the microphone
The Extensions page MUST offer a control for `mic`. The Config page MUST NOT. While the draft toggle is off, the page MUST hide this extension's pin controls, wiring, and events. While it is on, the page MUST show both pin selectors, limited to GP6, GP7, GP20, and GP21, plus a wiring note and an events table for `mic.down` and `mic.up`. User-facing copy MUST say Extension port, not J4.

#### Scenario: Details hidden when off
- **WHEN** the draft microphone toggle is off
- **THEN** the Extensions page shows no microphone pin selectors, wiring note, or events table

#### Scenario: Details shown when on
- **WHEN** the user turns the draft microphone toggle on
- **THEN** the page shows both pin selectors, the wiring note, and the events table before Save

#### Scenario: Config omits the control
- **WHEN** the user opens the Config page
- **THEN** that page has no microphone control

#### Scenario: Save posts pins
- **WHEN** the toggle is on, the user selects data GP21 and button GP20, and saves
- **THEN** the UI posts `mic` true, `mic_data_pin` 21, and `mic_ptt_pin` 20

### Requirement: Wiring note names the Extension port hookup
The wiring note MUST name 3.3 V rather than servo 5 V, SEL tied to ground, BCLK and LRC from the Extension port clocks, the selected data pin, and the selected button pin to ground, active-low. It MUST state that PCM has no HTTP route and is not on the event hub.

#### Scenario: Note visible while enabled
- **WHEN** the draft microphone toggle is on
- **THEN** the wiring note shows 3.3 V, SEL to ground, the port clocks, both selected pins, and that PCM is outside HTTP and the event hub

### Requirement: Disabled extension leaves pins idle
When `mic` is false, the firmware MUST NOT publish microphone events, MUST NOT stream PCM, and MUST NOT hold either configured pin as a microphone input or data line.

#### Scenario: Off ignores the button
- **WHEN** `mic` is false and the button contact closes on `mic_ptt_pin`
- **THEN** no `mic.down` event is published and no PCM is streamed

### Requirement: Push-to-talk publishes down and up
When `mic` is true, the firmware MUST read `mic_ptt_pin` active-low with the internal pull-up. A stable press to ground MUST publish one `mic.down`, and the following release one `mic.up`. Bounce MUST NOT publish a burst. Each event MUST use `v` 1, `source` `mic`, and `ms`.

#### Scenario: Press and release
- **WHEN** the extension is on and the user presses then releases the button
- **THEN** each outbound event sink that can accept the event receives `mic.down` followed by `mic.up`

#### Scenario: Non-default button pin
- **WHEN** `mic` is true, `mic_ptt_pin` is 20, `mic_data_pin` is 6, and the user presses then releases on GP20
- **THEN** sinks receive `mic.down` then `mic.up` as for the default button pin

### Requirement: No gesture events
The extension MUST NOT publish `mic.click`, `mic.double_click`, or `mic.long_click`.

#### Scenario: Short press has no click
- **WHEN** the user presses and releases quickly
- **THEN** sinks receive `mic.down` and `mic.up` and no click, double-click, or long-click event

### Requirement: Enable while held stays quiet
Enabling the extension while the button is already held MUST NOT publish until the button is released and pressed again.

#### Scenario: Enable while held
- **WHEN** the button is already held and the user turns the extension on
- **THEN** no microphone event is published until the button is released and pressed again

### Requirement: Hold captures and the speaker stays silent
From `mic.down` until the matching `mic.up`, the device MUST capture microphone PCM and MUST NOT write samples to the speaker. BCLK and LRC stay the Extension port clock nets. Speaker playback MUST use its normal format again after `mic.up`, the same format as when `mic` is false.

#### Scenario: No speaker samples during the hold
- **WHEN** the user holds the button
- **THEN** the speaker receives no audio samples until the button is released

#### Scenario: Playback works again after release
- **WHEN** the user releases the button and then requests a speaker clip
- **THEN** the clip is accepted and played at the same rate and slot layout as when the extension is off

### Requirement: Push-to-talk preempts in-progress play
A press that starts capture MUST stop an in-progress HTTP `POST /play`, serial play, or WebSocket `/play` clip before PCM is captured. That play MUST complete as an error, HTTP **409** `{"ok":false,"error":"preempted"}`, the serial equivalent `preempted`, or a `/play` text frame `{"ok":false,"error":"preempted"}`, and MUST release the play busy lock. The stopped clip MUST NOT resume after release.

#### Scenario: HTTP play is cut off
- **WHEN** `POST /play` is still sending samples and the user presses the button
- **THEN** speaker samples stop, the play response is 409 `preempted`, and a later play after release can start

#### Scenario: Serial play is cut off
- **WHEN** a serial play is in progress and the user presses the button
- **THEN** the play completion is an error `preempted`, the busy lock is free once the button is released, and the cut clip does not continue

#### Scenario: Socket play is cut off
- **WHEN** a WebSocket `/play` clip is still playing and the user presses the button
- **THEN** speaker samples stop, the play client receives `{"ok":false,"error":"preempted"}`, and a later play after release can start

### Requirement: New playback during a hold is busy
While capture is active, HTTP `POST /play`, serial play, and a new WebSocket `/play` clip MUST fail with the same busy error used when a play is already running, and MUST NOT write speaker samples. Animation motion and eye updates MUST continue during the hold.

#### Scenario: Play rejected while held
- **WHEN** the button is held and the client starts `POST /play`
- **THEN** the device answers the busy error and the speaker stays silent

#### Scenario: Socket play rejected while held
- **WHEN** the button is held and the client sends a `/play` name frame
- **THEN** the device answers `{"ok":false,"error":"busy"}` and the speaker stays silent

#### Scenario: Animation motion continues
- **WHEN** the button is held and an animation is active
- **THEN** servo and eye updates still run, and that animation's speaker audio does not

### Requirement: Health stays available during capture
During capture, after any preempted play has released the main loop, `GET /health` MUST be answered. Capture MUST NOT be the reason a health request waits for the button to be released.

#### Scenario: Health during a hold
- **WHEN** the button is held, no play is blocking the loop, and the client requests `GET /health`
- **THEN** the device answers health

### Requirement: PCM format and sequence
Captured audio MUST be 22050 Hz, mono, signed 16-bit little-endian. Each hold MUST be split into chunks of **441** samples, except the last chunk of a hold, which MAY be shorter. Sequence numbers MUST start at **0** on each `mic.down` and increase by 1 for every captured chunk, including a chunk a sink then drops. `mic.down` MUST be published before the first PCM chunk of that hold. `mic.up` MUST be published after capture stops, and no further PCM from that hold MUST follow it.

#### Scenario: First chunk
- **WHEN** the user presses the button and the microphone delivers 20 ms of audio
- **THEN** sinks that accept the chunk receive sequence 0 and 441 little-endian samples, after `mic.down`

#### Scenario: Release ends the hold
- **WHEN** the user releases the button
- **THEN** sinks receive `mic.up` and no later chunk of that hold

### Requirement: PCM stays off the event hub
`mic.down` and `mic.up` MUST go out as discrete JSON events on the existing event hub. Microphone PCM MUST NOT be sent on WebSocket `/events` or inside a serial `Evt` frame.

#### Scenario: Watch socket stays JSON
- **WHEN** a client is connected to `/events` during a hold
- **THEN** that socket receives `mic.down` and `mic.up` as JSON text and receives no PCM bytes

### Requirement: Microphone WebSocket follows the HTTP server
While the HTTP control server is running, the device MUST accept WebSocket connections on port **81** at path `/mic`, with the same token query rule as `/events`. It MUST NOT listen there when the HTTP server is not running, and MUST NOT log the token. Client payloads on `/mic` MUST NOT change robot state.

#### Scenario: USB-only has no microphone socket
- **WHEN** the device is in USB-only mode
- **THEN** nothing accepts WebSocket connections on port 81 path `/mic`

#### Scenario: Wrong token
- **WHEN** an access token is set and `token` is missing or different
- **THEN** the handshake fails and the client receives no PCM

### Requirement: Microphone WebSocket frames are binary chunks
Each PCM chunk on `/mic` MUST be one binary frame: `uint16` little-endian sequence, then that chunk's samples. A client that connects during a hold MUST NOT receive chunks captured before it connected.

#### Scenario: Wi-Fi client receives a chunk
- **WHEN** the HTTP server is running, the token matches, and the user holds the button
- **THEN** the client receives binary frames of sequence plus samples

#### Scenario: Late client misses earlier chunks
- **WHEN** a client connects after sequence 0 was sent
- **THEN** that client does not receive sequence 0

### Requirement: A stalled sink drops its chunk
When a PCM sink cannot accept a chunk, the device MUST drop that chunk for that sink only, MUST keep the sequence number of later chunks, and MUST NOT block the main loop or the other sink.

#### Scenario: Full serial path still feeds the socket
- **WHEN** a chunk cannot be queued on serial and a `/mic` client is connected
- **THEN** the socket still receives that chunk at its original sequence, and the loop keeps running

#### Scenario: Dropped serial chunk leaves a sequence gap
- **WHEN** serial cannot accept sequence 2 and can accept sequence 3
- **THEN** the host sees sequence 3 after sequence 1 on serial, with 2 absent
