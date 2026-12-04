# Spec Delta

## MODIFIED Requirements

### Requirement: Audio stream flow control
During host-to-device WAV (or PCM) play streaming, the device MUST apply credit-based flow control so the host does not send more outstanding play stream payload than the device advertises. The device MUST refuse to accept play stream data that would exceed its advertised credits. Device-to-host microphone PCM MUST NOT use this credit window.

#### Scenario: Credits gate chunks
- **WHEN** the host has exhausted stream credits
- **THEN** the host MUST wait for additional credits before sending further play stream payload frames

#### Scenario: Successful play completes
- **WHEN** the host opens a play stream, sends WAV data within credits, and closes the stream
- **THEN** the device plays the audio and returns a successful play completion response

#### Scenario: Microphone uplink is outside play credits
- **WHEN** the microphone extension sends a PCM chunk to the host
- **THEN** the device does not wait for play-stream credits and does not require the host to grant credits

## ADDED Requirements

### Requirement: Device-to-host microphone PCM
While the microphone extension is capturing, each PCM chunk it can queue MUST be one serial stream frame. The payload MUST be raw binary, not Base64, in the microphone WebSocket layout, and MUST fit in one frame under the existing maximum payload size. The stream kind MUST be uplink-only and MUST NOT be play data, credit, end, or error.

#### Scenario: Uplink frame is binary
- **WHEN** the microphone extension captures a chunk and the serial link can accept it
- **THEN** the host receives one stream frame whose payload is the binary sequence and samples, not JSON and not Base64

### Requirement: Microphone serial frame drop does not stall
A microphone frame that cannot be queued MUST be dropped, and the device MUST NOT block. That frame MUST NOT resolve or fail a play credit wait.

#### Scenario: Full serial buffer does not stall
- **WHEN** a microphone chunk cannot be queued on serial
- **THEN** the device continues, that chunk is absent on serial, and an in-progress play credit wait is unchanged

### Requirement: USB-only emits microphone PCM
USB-only mode MUST still emit microphone stream frames for chunks the link accepts.

#### Scenario: USB-only still emits microphone PCM
- **WHEN** the device is in USB-only mode and the user holds the button
- **THEN** captured chunks that fit on the link are sent as microphone stream frames

### Requirement: Serial settings include microphone fields
`settings.get` over serial MUST include `mic`, `mic_data_pin`, and `mic_ptt_pin` with the same types and defaults as `GET /settings`. `settings.set` MUST accept those keys with the same validation, pin-conflict rejection, and immediate apply as `POST /settings`.

#### Scenario: Get reports defaults
- **WHEN** the host calls `settings.get` on a fresh device
- **THEN** the body includes `mic` false, `mic_data_pin` 6, and `mic_ptt_pin` 7

#### Scenario: Set enables and applies
- **WHEN** the host `settings.set` includes `mic` true
- **THEN** the extension is active before the next reboot and a later `settings.get` reports `mic` true

#### Scenario: Invalid pin rejected
- **WHEN** the host `settings.set` includes `mic_data_pin` 8
- **THEN** the device answers an error, and the stored pins are unchanged
