# cli-record Specification

## Purpose

Lets the host follow the microphone PCM stream and save it as a WAV file or write raw samples to stdout.

## Requirements

### Requirement: Record follows transport selection
`tiny-engineer record` MUST follow CLI transport selection: flag, then `TINY_ENGINEER_TRANSPORT`, then default `http`. The command MUST take a destination path. Destination `-` MUST mean stdout. A missing destination MUST exit non-zero and MUST NOT open a socket or serial link.

#### Scenario: Flag selects serial
- **WHEN** the user runs `record take.wav` with `--transport serial`
- **THEN** the command uses the serial link and does not open a WebSocket

#### Scenario: Default is HTTP
- **WHEN** no transport flag and no `TINY_ENGINEER_TRANSPORT` are set
- **THEN** `record` uses HTTP

#### Scenario: Missing path
- **WHEN** the user runs `record` with no destination
- **THEN** the command exits non-zero and opens no link

### Requirement: HTTP record uses the microphone socket
On transport `http`, `record` MUST open `ws://<host>:81/mic` from an `http:` robot base URL and MUST append `token` when a Bearer token would be sent on HTTP. It MUST also read `mic.down` and `mic.up` from the event socket. Command output MUST NOT contain the token. When the base URL uses `https:`, `record` MUST exit non-zero and MUST NOT open `ws://` or `wss://`.

#### Scenario: HTTP base connects
- **WHEN** transport is `http` and the base URL is `http:`
- **THEN** the command opens the microphone socket and can write received PCM

#### Scenario: HTTPS base URL is rejected
- **WHEN** transport is `http` and the robot base URL uses `https:`
- **THEN** the command exits non-zero and does not open a WebSocket

#### Scenario: Token is not printed
- **WHEN** `record` connects over HTTP with an access token
- **THEN** the command output does not contain the token value

### Requirement: Serial record uses the daemon audio channel
On transport `serial`, `record` MUST receive microphone audio and `mic.down` / `mic.up` from the host daemon and MUST NOT open the serial device itself. It MUST NOT require a robot URL. Audio frames from the daemon MUST be the binary chunk (sequence plus samples), carried on the daemon IPC as base64 so the text event channel stays unchanged.

#### Scenario: Serial record needs no URL
- **WHEN** transport is `serial` and no robot HTTP URL is configured
- **THEN** `record` still runs through the host daemon

#### Scenario: Serial record does not open the tty
- **WHEN** transport is `serial` and a chunk arrives
- **THEN** the command writes that chunk and the `record` process has not opened the serial device

### Requirement: Diagnostics stay off the audio output
Progress and errors MUST go to stderr. Audio bytes MUST be the only bytes written to the destination. `record` MUST NOT print PCM as text.

#### Scenario: Stdout is only PCM
- **WHEN** the destination is `-` and a chunk arrives
- **THEN** stdout receives raw samples and any status line is on stderr

### Requirement: A file is a WAV of the captured stream
A path other than `-` MUST be created only when the first PCM sample is written. The file MUST be a WAV at **22050 Hz**, mono, signed 16-bit little-endian. On clean exit, on `--once` completion, and on SIGINT after any sample was written, the RIFF sizes MUST match the data bytes in the file. SIGINT with no samples MUST exit **0** and MUST NOT leave a file.

#### Scenario: First chunk creates the file
- **WHEN** the first PCM chunk of a session arrives and the destination is `take.wav`
- **THEN** `take.wav` is created as a WAV containing those samples

#### Scenario: No press leaves no file
- **WHEN** the user stops `record take.wav` with SIGINT before any PCM
- **THEN** the command exits 0 and `take.wav` does not exist

#### Scenario: Interrupt keeps a playable file
- **WHEN** PCM has been written and the user sends SIGINT
- **THEN** the command exits 0 and the WAV header sizes match the samples on disk

### Requirement: Holds append and gaps become silence
Until SIGINT, every hold's chunks MUST append to the same destination in arrival order. A new hold MUST be recognized when `mic.down` arrives or when a chunk's sequence is less than or equal to the previous chunk's sequence, and MUST NOT be filled as a gap. Within one hold, each missing sequence number between received chunks, and each missing number before the first received chunk, MUST be written as **441** samples of silence. A received short final chunk MUST be written at its own length.

#### Scenario: Two holds one file
- **WHEN** the user completes two holds before SIGINT without `--once`
- **THEN** the destination contains the first hold's audio followed by the second hold's audio

#### Scenario: Missing chunk is silence
- **WHEN** a hold delivers sequence 0 and then sequence 2, each of 441 samples
- **THEN** the destination has 441 samples, then 441 zero samples, then the sequence 2 samples

### Requirement: Once stops after one hold
`--once` MUST exit **0** after the `mic.up` that closes the first hold. Later holds MUST NOT be written. If that hold produced no PCM, the command MUST exit 0 and MUST NOT leave a file.

#### Scenario: One hold then exit
- **WHEN** the user runs `record take.wav --once` and completes a single hold that contains PCM
- **THEN** the command writes that hold, exits 0, and does not wait for another hold

#### Scenario: Empty hold
- **WHEN** `--once` observes `mic.down` then `mic.up` with no PCM chunk
- **THEN** the command exits 0 and does not create the file

### Requirement: Stdout record is raw PCM
Destination `-` MUST write signed 16-bit little-endian mono samples at 22050 Hz, including inserted silence, and MUST NOT write a WAV header.

#### Scenario: Raw stream
- **WHEN** the destination is `-` and one full chunk arrives
- **THEN** stdout receives 882 bytes for that chunk and no RIFF header

### Requirement: Record exits when the link cannot open
`record` MUST exit non-zero and print an error on stderr when the selected link cannot be opened. After audio has been written, a later link drop MUST flush a path destination to a valid WAV and MUST exit non-zero.

#### Scenario: Unreachable robot
- **WHEN** the user runs `record take.wav` and the selected link cannot be opened
- **THEN** the command exits non-zero, prints an error on stderr, and does not create `take.wav`

#### Scenario: Drop after audio
- **WHEN** PCM has been written to `take.wav` and the link then drops
- **THEN** the WAV sizes match the samples written and the command exits non-zero

### Requirement: Serial record follows watch daemon lifetime
Serial `record` MUST keep running across `daemon release`, `daemon stop` without `--yield`, and `daemon stop --yield`. `daemon disable` and `daemon uninstall` of a supervisor-owned daemon MUST end it. A replace MUST NOT end it. The command MUST NOT open the port itself because of those daemon commands.

#### Scenario: Release leaves record running
- **WHEN** serial `record` is running and the user runs `daemon release`
- **THEN** `record` stays running and does not exit

#### Scenario: Disable ends record
- **WHEN** serial `record` is running and the user runs `daemon disable`
- **THEN** `record` exits and does not auto-start a daemon
