# Spec Delta

## MODIFIED Requirements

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
