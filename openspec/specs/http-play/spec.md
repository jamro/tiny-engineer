# http-play Specification

## Purpose

Lets a client play a 22050 Hz WAV on the speaker over HTTP while the clip is still being produced, without declaring the body length first.

## Requirements

### Requirement: Chunked play has no declared length
`POST /play` and `POST /play/{name}` MUST accept a body with `Transfer-Encoding: chunked` and no `Content-Length` header. The device MUST play WAV bytes as HTTP chunks arrive and MUST NOT wait for a declared body length before the first samples.

#### Scenario: Header and audio arrive in separate chunks
- **WHEN** a client sends a chunked `POST /play` whose first HTTP chunk is a WAV header and whose later chunk contains PCM
- **THEN** the speaker plays those PCM samples before the client sends the terminating chunk

#### Scenario: Empty post is not chunked
- **WHEN** a client sends `POST /play` with `Content-Length: 0` and no `Transfer-Encoding`
- **THEN** the device does not play audio and answers the existing unsupported-WAV error

### Requirement: Declared length stays an exact read
When `Content-Length` is present, the device MUST read exactly that many body bytes and MUST NOT decode the body as chunked framing, including when `Transfer-Encoding` is also present.

#### Scenario: File upload unchanged
- **WHEN** a client posts a complete 16-bit mono 22050 Hz WAV with `Content-Length` set to the body size and no `Transfer-Encoding`
- **THEN** the device plays the clip and answers success with `played_ms` equal to the clip duration

#### Scenario: Both length headers
- **WHEN** a client sends both `Content-Length` and `Transfer-Encoding: chunked`
- **THEN** the device treats the body as raw bytes of the declared length and does not parse HTTP chunk framing

### Requirement: Streamed WAV format
A chunked body MUST be a WAV of 16-bit mono PCM at 22050 Hz. The `data` chunk size MUST be `0` or `0xFFFFFFFF`. Any other format MUST be rejected with the existing unsupported-WAV error and MUST NOT write speaker samples or change the animation.

#### Scenario: Unknown data length plays
- **WHEN** the chunked WAV header declares 16-bit mono PCM at 22050 Hz and a `data` size of `0` or `0xFFFFFFFF`
- **THEN** the device accepts the header and plays the PCM that follows

#### Scenario: Wrong rate rejected before audio
- **WHEN** the chunked WAV header declares a sample rate other than 22050 Hz
- **THEN** the device answers the unsupported-WAV error, writes no speaker samples, and leaves the current animation unchanged

### Requirement: Terminating chunk ends the clip
The device MUST treat the HTTP chunk of size 0 as the end of the body. It MUST then finish playback of the samples received, release the play busy lock, restore the pose the way a finished clip does, and answer **200** `{"ok":true,"played_ms":N}` where `N` is the duration of the samples played.

#### Scenario: Clean end
- **WHEN** the client sends a chunked WAV and then the terminating chunk
- **THEN** the speaker stops at the end of the received samples and the response is 200 with `played_ms` for those samples

### Requirement: Chunked play uses the same session rules
A chunked play MUST use the same access check, animation names, busy lock, and push-to-talk preempt as a `Content-Length` play. An unauthorized or not-yet-provisioned request MUST NOT read the clip into the speaker.

#### Scenario: Push-to-talk cuts a chunked clip
- **WHEN** a chunked `POST /play` is still sending samples and the user presses the microphone button
- **THEN** speaker samples stop, the response is **409** `{"ok":false,"error":"preempted"}`, and a later play after release can start

#### Scenario: Second HTTP play waits out the first
- **WHEN** a chunked HTTP play is in progress and another HTTP client starts `POST /play`
- **THEN** the second request is not handled until the first request finishes, and it is not rejected solely because that first clip used HTTP

#### Scenario: Serial play holds the busy lock
- **WHEN** a serial play is in progress and a client starts a chunked `POST /play`
- **THEN** the HTTP play gets the busy error and the serial clip continues

#### Scenario: Missing token
- **WHEN** an access token is set and a chunked `POST /play` omits it
- **THEN** the device answers **401** and writes no speaker samples

### Requirement: Stalled chunked body ends the clip
If a chunked play receives no further body bytes for **30 seconds**, the device MUST stop the speaker, release the play busy lock, leave the play pose the way a finished clip does, and answer **400** `{"ok":false,"error":"stream stalled"}`. Other HTTP routes MUST keep their existing read timeout.

#### Scenario: Generator goes quiet after audio started
- **WHEN** a chunked play has already played samples and then no body byte arrives for 30 seconds
- **THEN** the speaker stops, the busy lock is free, and the response is 400 `stream stalled`

#### Scenario: Generator goes quiet before audio
- **WHEN** a chunked play has not yet delivered a sample and no body byte arrives for 30 seconds
- **THEN** the device answers 400 `stream stalled`, writes no speaker samples, and leaves the animation unchanged

### Requirement: Broken chunked framing ends the clip
A chunked body that is not valid HTTP chunked framing MUST stop playback, release the play busy lock, and answer **400** `{"ok":false,"error":"bad chunked body"}`. Samples already accepted MUST have been played. A break before any sample MUST NOT change the animation.

#### Scenario: Size line is not hexadecimal
- **WHEN** a chunked `POST /play` sends a chunk-size line that is not hexadecimal
- **THEN** the device answers 400 `bad chunked body` and does not stay busy

### Requirement: Client disconnect releases play
If the client closes the connection before the terminating chunk, the device MUST stop the speaker and MUST release the play busy lock. The clip MUST NOT resume. A later play MUST be able to start.

#### Scenario: Connection drops mid-clip
- **WHEN** a chunked play has started and the client connection closes before the terminating chunk
- **THEN** the speaker stops, the busy lock is free, and a following `POST /play` is not rejected solely because the dropped clip left the lock held
