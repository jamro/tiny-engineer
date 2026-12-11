#pragma once

// Position writes after a voice-cue return. They chase until a slew lands on a
// commanded angle. stop(), and a setTarget already at the horn, leave the
// joint idle where the cue left it, so idle alone must not end the chase.
class CueReturn {
public:
  bool smoothPosition() const { return smooth_; }

  void beginReturn(bool jointMoving) {
    smooth_ = jointMoving;
    idleHolds_ = false;
  }

  void end() {
    smooth_ = false;
    idleHolds_ = false;
  }

  // jointMoving is after the new target is stored. A target already at the
  // horn is not an arrival: the joint is still where the cue left it.
  void onSetTarget(bool jointMoving) {
    if (!smooth_) {
      return;
    }
    idleHolds_ = !jointMoving;
  }

  void onStop() {
    if (!smooth_) {
      return;
    }
    idleHolds_ = true;
  }

  // The chase that follows may land; the next idle then ends smoothing.
  void onPositionWrite() {
    if (!smooth_) {
      return;
    }
    idleHolds_ = false;
  }

  void onIdle() {
    if (!idleHolds_) {
      smooth_ = false;
    }
  }

private:
  bool smooth_ = false;
  // Idle is a freeze at the cue pose, not an arrival.
  bool idleHolds_ = false;
};
