# gpt-live-mic-extension Specification

## Purpose

Lets a host example turn one microphone-button hold into a GPT-Live spoken reply played on the robot through the play socket.

## Requirements

### Requirement: Startup fails closed
The example MUST read the robot base URL from `TINY_ENGINEER_URL`, the bearer token from `TINY_ENGINEER_TOKEN` when that variable is set, and the live API key from `OPENAI_API_KEY`. A missing URL or key, or a base URL whose scheme is not `http`, MUST exit non-zero and MUST NOT open a socket.

#### Scenario: Missing key
- **WHEN** the process starts without `OPENAI_API_KEY`
- **THEN** it exits non-zero and opens no socket

#### Scenario: HTTPS robot URL
- **WHEN** `TINY_ENGINEER_URL` uses `https`
- **THEN** the process exits non-zero and does not open `ws://` or `wss://`

### Requirement: A local env file fills unset variables
`node src/main.js` MUST read `.env` in the example directory and MUST use a key from that file only when the process has not set the same variable. A missing file MUST leave the process environment unchanged. The file MUST NOT be required for startup.

#### Scenario: File supplies an unset URL
- **WHEN** the process has not set `TINY_ENGINEER_URL` and the env file sets it to an `http` URL
- **THEN** startup uses the file's URL

#### Scenario: Process env wins
- **WHEN** the process and the env file both set `TINY_ENGINEER_URL`
- **THEN** startup uses the process value

### Requirement: Robot I/O stays on the public HTTP API
The example MUST use the microphone WebSocket, the events WebSocket, and the play WebSocket on port 81. It MUST NOT open the host daemon, a serial port, or `POST /play`. A configured token MUST be sent as the `token` query on all three sockets. Process output MUST NOT contain the token or the API key.

#### Scenario: Authenticated robot
- **WHEN** `TINY_ENGINEER_TOKEN` is set and the process connects
- **THEN** the microphone, events, and play socket URLs include that token as the `token` query and the play socket does not send an Authorization header

#### Scenario: Secrets stay off the output
- **WHEN** the process runs with a token and an API key
- **THEN** stdout and stderr do not contain either secret

### Requirement: Speech is forwarded during the hold
From `mic.down` until the matching `mic.up`, the example MUST send microphone audio to the live session as 24000 Hz mono signed 16-bit little-endian, paced with capture. It MUST NOT wait until release to send the hold. Inside one hold, each missing sequence number MUST count as 441 samples of silence at 22050 Hz before resampling. A sequence number less than or equal to the previous one MUST start a new hold for that gap rule.

#### Scenario: Audio leaves before the button is released
- **WHEN** a hold produces a PCM chunk and `mic.up` has not arrived
- **THEN** the corresponding 24000 Hz audio is sent to the live session before `mic.up`

#### Scenario: A dropped chunk becomes silence
- **WHEN** a hold delivers sequence 0 and then sequence 2
- **THEN** the audio sent for that hold includes 441 samples of silence at 22050 Hz between those chunks, after which the stream is resampled to 24000 Hz

### Requirement: Release ends the user turn
After `mic.up` the example MUST send a short silence tail to the live session and then stop presenting captured audio as live input until the next `mic.down`. Audio played on the robot MUST NOT be sent to the live session.

#### Scenario: Tail then quiet input
- **WHEN** `mic.up` arrives after a hold
- **THEN** the live session receives a short silence tail and no further microphone audio until the next `mic.down`

#### Scenario: Playback is not looped back
- **WHEN** the robot is playing a reply
- **THEN** those played samples are not appended to the live session input

### Requirement: Reply plays on the play socket
When the first audible reply sample arrives and the button is up, the example MUST open `ws://<host>:81/play` and send one text frame `{"name":"talking"}`, then binary frames of 22050 Hz mono signed 16-bit little-endian PCM. It MUST NOT open `POST /play`. The socket MUST NOT start before the first audible sample. A reply whose samples stay under the speech peak MUST NOT open the play socket. When the reply ends, the example MUST send `{"end":true}`.

#### Scenario: Name precedes samples
- **WHEN** the first audible reply sample arrives while the button is up
- **THEN** the play socket's first frame is `{"name":"talking"}` and a later binary frame contains the sample

#### Scenario: No audio does not open play
- **WHEN** the live session sends no reply audio
- **THEN** the example does not open the play socket

#### Scenario: Silence does not open play
- **WHEN** the live session sends reply audio below the speech peak and the button is up
- **THEN** the example does not open the play socket

### Requirement: A quiet reply releases the speaker
After playback has started, if no further audible reply sample arrives for an idle gap shorter than the robot's 30 second stream stall, the example MUST send `{"end":true}`. Samples below the speech peak MUST NOT extend that gap. A later audible reply sample MUST open a new play socket.

#### Scenario: Idle gap ends the clip
- **WHEN** a play socket is open and no audible reply sample arrives for the idle gap
- **THEN** the example sends `{"end":true}`

#### Scenario: Silence does not extend the gap
- **WHEN** a play socket is open and only inaudible samples arrive
- **THEN** those samples do not reset the idle gap

### Requirement: A press during playback starts a new hold
If `mic.down` arrives while a play socket is open, the example MUST stop forwarding reply audio and MUST treat a `preempted` text frame as a completed turn. It MUST stream the new hold. It MUST NOT open the play socket while the button is held.

#### Scenario: Press cuts the reply
- **WHEN** `mic.down` arrives during an open play
- **THEN** reply audio stops being written, `preempted` is not a failure, and the new hold is streamed to the live session

#### Scenario: Play waits until release
- **WHEN** reply audio arrives while the button is held
- **THEN** the example does not open the play socket until the matching `mic.up`

### Requirement: One live session spans holds
The example MUST keep one live session for the life of the process. A later hold MUST be further input on that session, not a new session.

#### Scenario: Second hold reuses the session
- **WHEN** the user completes one hold and then presses again
- **THEN** both holds are sent on the same live session

### Requirement: Interrupt exits cleanly
On SIGINT the example MUST close the live session and any open play socket and MUST exit 0.

#### Scenario: Ctrl+C during playback
- **WHEN** the process receives SIGINT while the play socket is open
- **THEN** the play socket ends, the live session closes, and the process exits 0

### Requirement: A dropped live session exits
If the live session ends on its own, the example MUST stop any open play socket and MUST exit non-zero.

#### Scenario: Live socket closes mid-reply
- **WHEN** the live session closes while a reply is playing
- **THEN** the play socket ends and the process exits non-zero
