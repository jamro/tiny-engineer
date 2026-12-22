# Robot layout and movement

The robot sits in a chair beside a desk. A miniature laptop and a service bell sit on the desk in front of it. Five micro servos drive the pose; limits and channel IDs are in [`include/servos.h`](../include/servos.h).

| Index | Servo | Motion | At `min` | At `max` | Safe range (°) |
|------:|-------|--------|----------|----------|----------------|
| 0 | **Head** | Face up / down (pitch) | down | up | 80 – 100 (stock) |
| 1 | **Neck** | Head left / right (yaw) | right | left | 80 – 100 (stock) |
| 2 | **Left hand** | Hand up / down | up | down | 80 – 100 (stock) |
| 3 | **Right hand** | Hand up / down (inverted scale) | down | up | 80 – 100 (stock) |
| 4 | **Body** | Whole torso left / right | right | left | 80 – 100 (stock) |

Stock defaults match `SERVO_SPECS` in [`include/servos.h`](../include/servos.h): **80°–100°** on every joint when NVS is empty (mid 90°). After setup AP guided calibration the wider per-build limits are stored in NVS. Factory reset keeps the saved ranges. Retune them from the setup wizard servos hub (**Calibrate servos**) when AP mode is open, or **Skip** to keep the current values.

Animations author poses in **−1..1** relative to each joint’s saved min/max (`−1` = min, `0` = mid, `+1` = max). Horn offset after assembly is absorbed by calibration; firmware maps those poses with `servoNormToDeg`. Right-hand rest is still electrical min (`−1`); left-hand rest is electrical max (`+1`).

**Head** tilts the face toward or away from the laptop. **Neck** pans the head side to side. **Hands** lift and lower over the keyboard; the forearms have no elbow servo — the arm linkage is fixed, so only the hand joint moves. **Left** and **right** hand servos use opposite scales: on the left, higher angle is down; on the right, higher angle is up (rest pose for typing is left at `max`, right at `min` — both over the keyboard). Setup AP guided calibration sets those keyboard bounds first, then the upper bounds. **Body** rotates the whole upper body in the chair while the base stays put.

## Face me

Each desk is different, so the robot does not know where the user sits. The optional **face me** pose stores the head, neck and body pose that looks at the user, in the same −1..1 units as the animations. Set it on the web UI **Servo** page (section **Face me**), as the last step of guided servo calibration in the setup wizard, or with `POST /settings` `{"face_pose":[head, neck, body]}` ([api/rest.md](api/rest.md#post-settings)). Skipping servo calibration in the wizard also skips face me. Send `[]` to clear it.

When it is set, `talking` rests on that pose and nods, drifts and sways around it, `listening` rests on it and adds a small neck cock and occasional head nods around it, and `attention` uses it as the rest pose for prep, audio cues and the waiting loop (same relative glances and nods, clamped to −1..1). When it is not set, `talking` and `listening` rest at head `1/7`, neck `0`, body `0`, and `attention` keeps head `6/35`, neck `0`, body `0`, as before. Other animations do not use it yet. The pose is relative to the saved servo min/max, so check it again after a servo calibration. Factory reset keeps it.

## Bench checks

Command a single joint for bench checks:

```bash
curl -X POST "http://tiny-engineer.local/test/servo" -H "Content-Type: application/json" -d '{"index":0,"angle":90}'
```

Use angles inside the saved safe range on the assembled robot. During setup AP, `POST /setup/servo` can command the full 0–180° electrical range so you can find those limits.

## Voice cue moves

A streamed clip can carry `move` cues ([api/rest.md](api/rest.md#voice-cues)). They use the same −1..1 units, so `hand_right=1` is the right hand up and `hand_left=-1` is the left hand up (opposite scales, as above). `neck=1` turns the head to the robot's left, `body=1` turns the torso to its left, `head=1` is face up. The cue holds only the joints it names: the running animation keeps moving all other joints. When the hold ends, the joint goes back to the last target the animation asked for. A target set with `setTarget` or `setNormTarget` returns at the animation's own speed. A position set with `setPosition` or `setNormPosition` (thinking and waiting write positions) during the hold or the return goes back at 60°/s. A joint whose last position was written before the cue, and that gets no new write during the hold, goes back at the speed the joint had when the first cue of an uninterrupted hold started (a later cue that replaces the hold keeps that speed) (usually its last `setTarget` speed; the servo top speed if it never had one). While the hold lasts, the animation's own timing goes on: it sees the joint move to its targets at its own speed, as if there were no cue, so its steps do not run faster. A very short `ease` is capped at the servo top speed, so the joint never jumps. Park and a servo driver fault end every hold at once. A `POST /test/servo` move (it can arrive during serial play) ends the hold on that joint, and the joint stays at the test angle until the animation or a later cue moves it.

Related: [servos.md](hardware/servos.md) (PWM and electrical limits), [api/rest.md](api/rest.md) (`/test/servo`, `/anim`).
