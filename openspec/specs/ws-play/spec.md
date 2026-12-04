# ws-play Specification

## Purpose

Lets a host stream one speaker clip over WebSocket `/play` without holding the HTTP server, so a long live reply does not freeze the panel.

## Requirements

### Requirement: Play socket follows the HTTP server
While the HTTP control server is running, the device MUST accept WebSocket connections on port 81 at path `/play`, with the same token query rule as `/events`. It MUST NOT listen there when the HTTP server is not running, and MUST NOT log the token.

#### Scenario: Wi-Fi client connects
- **WHEN** the HTTP server is running and the token matches
- **THEN** the handshake on port 81 path `/play` succeeds

#### Scenario: USB-only has no play socket
- **WHEN** the device is in USB-only mode
- **THEN** nothing accepts WebSocket connections on port 81 path `/play`

#### Scenario: Wrong token
- **WHEN** an access token is set and `token` is missing or different
- **THEN** the handshake fails and the client cannot start a clip

### Requirement: A clip starts with a pose name
The client MUST start a clip with one JSON text frame. `name` MUST be `talking`, `typing`, `reading`, `thinking`, `waiting`, or `none`. A missing `name` MUST mean `talking`. An unknown name, or a pose that has its own sound, MUST be answered with text `{"ok":false,"error":"name must be talking, typing, reading, thinking, waiting or none"}` and MUST NOT write speaker samples or change the animation. Binary frames before the name frame MUST NOT be played.

#### Scenario: Default pose
- **WHEN** the client sends `{}` and then an even-length PCM frame
- **THEN** the device plays those samples with the pose `talking`

#### Scenario: Unknown name
- **WHEN** the client sends `{"name":"dance"}`
- **THEN** the device answers that name error, the speaker stays silent, and the animation does not change

#### Scenario: Binary before a name
- **WHEN** the first frame of a clip is binary
- **THEN** the device does not write those samples and does not start a pose

### Requirement: Audio frames are raw PCM
After the name frame, each binary frame MUST be 22050 Hz mono signed 16-bit little-endian samples and MUST contain an even number of bytes. The device MUST play samples as frames arrive. A frame with an odd length MUST stop the clip, release the play lock, and send `{"ok":false,"error":"bad audio"}`.

#### Scenario: Samples play as they arrive
- **WHEN** the name is valid and a binary frame contains two samples
- **THEN** those samples are written to the speaker before the clip ends

#### Scenario: Odd length
- **WHEN** a binary frame contains an odd number of bytes
- **THEN** the device sends `bad audio`, stops the speaker, and releases the play lock

### Requirement: Talking motion follows the samples
When the pose is `talking`, the device MUST drive motion from the PCM energy the same way `POST /play` does. The pose MUST start when the first accepted PCM frame arrives, not when the name is rejected.

#### Scenario: Talking pose moves with the clip
- **WHEN** the name is `talking` and a PCM frame arrives
- **THEN** the device plays those samples and updates motion from their energy

### Requirement: A clean end reports played time
A text frame `{"end":true}` MUST finish samples already accepted, release the play busy lock, restore the pose the way a finished HTTP clip does, and send `{"ok":true,"played_ms":N}` where `N` is the played duration in milliseconds. The socket MUST stay open so a later name frame can start another clip. Closing the socket before `end` MUST stop the speaker and release the lock, and the clip MUST NOT resume.

#### Scenario: End frame
- **WHEN** the client sends PCM and then `{"end":true}`
- **THEN** the speaker stops after those samples, the lock is free, and the client receives `{"ok":true,"played_ms":N}`

#### Scenario: Socket stays open
- **WHEN** a clip has ended cleanly and the client sends another name frame plus PCM
- **THEN** a second clip plays on the same socket

#### Scenario: Drop mid-clip
- **WHEN** the client closes the socket while samples are playing
- **THEN** the speaker stops, the lock is free, and the clip does not resume

### Requirement: A quiet socket releases the lock
After a clip has started, 30 seconds with no further frame MUST stop the speaker, release the lock, and send `{"ok":false,"error":"stream stalled"}`. The socket MUST stay open. A later play MUST NOT stay busy because this clip never released the lock.

#### Scenario: No frames for 30 seconds
- **WHEN** a clip has started and no frame arrives for 30 seconds
- **THEN** the device sends `stream stalled` and the play lock is free

### Requirement: Socket play shares the busy lock
A socket clip MUST use the same busy lock as HTTP `POST /play` and serial play. While that lock is held, or while the microphone button is held, a new socket clip MUST answer `{"ok":false,"error":"busy"}` and MUST NOT write speaker samples. A socket clip MUST make a new HTTP or serial play fail with the busy error those paths already use.

#### Scenario: Second socket clip
- **WHEN** one socket clip is playing and another client sends a name frame
- **THEN** the second client receives `busy` and its samples are not played

#### Scenario: HTTP play is busy
- **WHEN** a socket clip is playing and a client starts `POST /play`
- **THEN** that request fails with the existing busy error and does not write the speaker

#### Scenario: Held button
- **WHEN** the microphone button is held and a client sends a name frame
- **THEN** the client receives `busy` and the speaker stays silent

### Requirement: A press preempts a socket clip
A press that starts capture MUST stop a socket clip before PCM is captured, send `{"ok":false,"error":"preempted"}`, and release the lock. The stopped clip MUST NOT resume after release.

#### Scenario: Press cuts the clip
- **WHEN** a socket clip is still playing and the user presses the microphone button
- **THEN** speaker samples stop, the client receives `preempted`, and a later play after release can start

### Requirement: HTTP stays available during a socket clip
While a socket clip is playing, `GET /health` MUST be answered. The socket clip MUST NOT be the reason that request waits for the clip to end.

#### Scenario: Health during playback
- **WHEN** a socket clip is still receiving PCM and the client requests `GET /health`
- **THEN** the device answers health before the clip ends

### Requirement: The hub fits the play client
The port 81 server MUST accept at least 6 WebSocket clients at once.

#### Scenario: Sixth client connects
- **WHEN** five clients are already connected on port 81
- **THEN** a sixth handshake succeeds

### Requirement: Device status is a text frame
The device MUST send `busy`, `preempted`, `bad audio`, `stream stalled`, the name error, and the clean-end result as one JSON text frame each. It MUST NOT send binary frames on `/play`.

#### Scenario: Status is text
- **WHEN** the device reports the end of a clip or an error on `/play`
- **THEN** that report is one JSON text frame and no binary frame

### Requirement: The live example uses the play socket
The program in `examples/gpt-live-mic-extension` MUST send reply PCM on port 81 path `/play` and MUST NOT open `POST /play` for that reply.

#### Scenario: Reply does not use HTTP play
- **WHEN** the example receives reply audio and the button is up
- **THEN** it writes that audio on the play socket and does not open `POST /play`
