#pragma once

// Position writes after a voice-cue return. They chase until a slew lands on a
// commanded angle. stop(), and a setTarget already at the horn, leave the
// joint idle where the cue left it, so idle alone must not end the chase.
class CueReturn {
public:
  bool smoothPosition() const { return smooth_; }

  // Next cue's shadow starts at the animation target. True when that pose is
  // already reached: an uninterrupted return, or a position write. A distant
  // setTarget clears it. Smoothing stays on either way.
  bool shadowFromTarget() const { return shadowFromTarget_; }

  void beginReturn(bool jointMoving) {
    smooth_ = jointMoving;
    idleHolds_ = false;
    shadowFromTarget_ = jointMoving;
  }

  // A failed PWM write releases the cue before angle_ is stored. True when
  // this write held the joint on entry and no longer does, so the caller
  // beginReturn() again from the angle it then records.
  static bool releasedInsideWrite(bool heldBefore, bool heldAfter) {
    return heldBefore && !heldAfter;
  }

  void end() {
    smooth_ = false;
    idleHolds_ = false;
    shadowFromTarget_ = false;
  }

  // jointMoving is after the new target is stored. A target already at the
  // horn is not an arrival: the joint is still where the cue left it.
  void onSetTarget(bool jointMoving) {
    if (!smooth_) {
      return;
    }
    idleHolds_ = !jointMoving;
    shadowFromTarget_ = false;
  }

  void onStop() {
    if (!smooth_) {
      return;
    }
    idleHolds_ = true;
    shadowFromTarget_ = false;
  }

  // The chase that follows may land; the next idle then ends smoothing.
  // A position write is instant for the animation, so the shadow is the target.
  void onPositionWrite() {
    if (!smooth_) {
      return;
    }
    idleHolds_ = false;
    shadowFromTarget_ = true;
  }

  void onIdle() {
    if (!idleHolds_) {
      smooth_ = false;
      shadowFromTarget_ = false;
    }
  }

private:
  bool smooth_ = false;
  // Idle is a freeze at the cue pose, not an arrival.
  bool idleHolds_ = false;
  bool shadowFromTarget_ = false;
};
