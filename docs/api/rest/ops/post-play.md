#### Voice cues

A clip can carry timed moves, eye cues and pose changes, like the `.cue` phrase marks of the stock clips. Put the cue list (UTF-8 text) in a RIFF chunk with ID `tecu` **before** the `data` chunk. A `tecu` chunk after `data` is skipped. A body with no `tecu` chunk plays as before. The serial `play` op reads the same chunk. The CLI builds it from a `<clip>.cues` file next to the WAV.

One cue per line: `<ms>=<action> [key=value ...]`. `<ms>` is a whole number 0..600000: milliseconds from the first audio sample. Cues start on the audio clock, so a slow network does not move them. A cue starts with the 256-sample batch (about 12 ms) that holds its time, so it can be up to one batch plus the I2S buffer ahead of its sound. Times must not go down from one line to the next; equal times are fine. Text after `#` is a comment. Limits: 64 cues, 120 bytes per line, 8192 bytes per chunk.

| Action | Arguments | Effect |
|--------|-----------|--------|
| `move` | `<joint>=<value> ...` `ease=<ms>` `hold=<ms>` | Joints `head`, `neck`, `body`, `hand_left`, `hand_right`; value −1..1 in pose units ([robot-movement.md](../robot-movement.md#voice-cue-moves)). `ease` 0..10000 (default `300`) is the travel time, unless the servo speed limit makes the move longer (`ease=0` = top speed); `hold` 0..60000 (default `500`) is the time at the target. Then the running animation takes the joint back |
| `blink` | none | One blink. It waits for a blink in progress, then for the eyes to be open 150 ms; blink cues that wait together give one blink, and one that cannot start within 1 s is dropped |
| `look` | `left` \| `right` \| `up` \| `down` \| `center`, `hold=<ms>` | Eyes look that way from the default pose (`center` = straight ahead), whatever glance the pose has (`hold` default `800`). Classic, dots and kawaii eyes; cover eyes show only `up` and `down`; kaomoji ignores it |
| `mood` | kawaii mood name or `auto`, `hold=<ms>` | Kawaii face mood (`hold` default `0`). `auto` gives the mood back to the animation. Names: `content`, `smile`, `grin`, `wink_left`, `wink_right`, `excited`, `love`, `focused`, `reading`, `thinking`, `surprised`, `curious`, `angry`, `panic`, `sleepy`, `sad`, `dizzy`, `talking`, `pleased`, `aha`, `suspense`, `yell`, `bliss`, `afterglow`. Other eye styles ignore it. While the pose is `talking`, the mouth still follows the audio |
| `pose` | `talking` \| `typing` \| `reading` \| `thinking` \| `waiting` \| `none` | Switch the running animation. Speech-energy motion runs while the pose is `talking`. After the clip the robot still goes back to the animation from before the request |

`hold=0` keeps a joint, look or mood until a later cue for the same joint (or a later `look` / `mood`) or the clip end. A cue moves only what it names: speech-energy motion and the pose's own motion go on for every other joint. When the clip ends, all holds end; a `look` or `mood` in the last ~70 ms may not show. A `blink` near the end still blinks after the clip. With a `Content-Length` upload the HTTP server waits inside its body read, so a network stall in the middle of the clip can make a hold last longer than `hold`.

```text
# hello.cues — "Hello! Let me think about that."
0=mood grin
300=move hand_right=0.7 ease=250 hold=600
1200=look left hold=500
1250=blink
1800=pose thinking
```

| Error reason | When |
|--------------|------|
| `bad time` | `<ms>` is not a whole number 0..600000 |
| `expected <ms>=<action>` | No `=` or no action |
| `time goes back` | Time lower than the line before |
| `unknown action`, `unknown joint`, `unknown direction`, `unknown mood`, `unknown pose`, `unknown key` | Name not in the table above (`asleep` is not a cue mood) |
| `repeated joint`, `repeated key` | Same joint or key twice on one line |
| `bad value`, `bad ease`, `bad hold` | Number format or range wrong (no exponents) |
| `move needs a joint`, `missing argument`, `extra argument` | Wrong argument count |
| `line too long`, `too many cues`, `cue chunk too big` | Limits above |
| `bad character` | A NUL byte in a line |

While a chunked body is open, and after playback has started:

| Status | `error` | When |
| --- | --- | --- |
| `409` | `preempted` | Push-to-talk cut the clip. The speaker stopped; the clip does not resume |
| `400` | `stream stalled` | No further body byte for 30 seconds. The speaker stops and the play busy lock is released. Other routes keep their existing read timeout. A stall before any sample does not change the animation |
| `400` | `bad chunked body` | `Transfer-Encoding` is not `chunked` and `Content-Length` is absent, or the chunked framing is invalid. Samples already accepted have played. A break before any sample does not change the animation |
