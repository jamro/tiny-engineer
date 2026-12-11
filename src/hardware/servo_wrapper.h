#pragma once

#include <stdint.h>

#include "hardware/cue_return.h"
#include "pins.h"
#include "servos.h"

class ServoWrapper {
public:
  explicit ServoWrapper(int index);

  float angle() const;
  bool moveTo(float target);
  bool moveToElectrical(float target, float speedDegS);
  void snapTo(float angle);

  void setTarget(
    float target,
    float speedDegS = SERVO_MAX_SPEED_DEG_S
  );
  void setPosition(float angle);
  // Sets the firmware's angle without writing the chip; boot writes every
  // channel afterwards.
  void restorePosition(float angle);
  void setNormTarget(
    float n,
    float speedDegS = SERVO_MAX_SPEED_DEG_S
  );
  void setNormPosition(float n);
  void stop();
  void update();
  // For animations: while a cue holds the joint, this is the motion the
  // animation asked for (the shadow), so its steps keep their own timing.
  bool isMoving() const;
  void ensureServoOutput();
  void releaseServoOutput();
  // Voice cue hold (src/animation/cue_player.cpp). The cue moves this joint to
  // `normTarget` in about `easeMs`, then keeps it there for `holdMs` after it
  // arrives (0 = until cueRelease()). While held, animation calls to
  // setTarget / setNormTarget / setPosition / setNormPosition / snapTo do not
  // move the joint: the last target is kept and the joint goes back to it on
  // release (stop() makes that target the shadow angle, as for a free joint).
  // Until a slew lands on a commanded angle, position writes chase at
  // kCueReturnSpeedDegS instead of jumping. setTarget() replaces the return
  // target and speed, and stop() freezes the horn, but neither lets the next
  // position write jump. A slew that arrives ends that chase. A setTarget
  // already at the horn does not: the joint is still where the cue left it.
  // moveTo / moveToElectrical / servoMoveAllSmoothTo / servoMoveAllToElectrical
  // end the hold (and the return) on the joints they move first: a manual move
  // wins. They run from test and setup routes, and POST /test/servo can arrive
  // during serial play. A later cue in the clip can move the joint again.
  void cueMove(float normTarget, uint32_t easeMs, uint32_t holdMs, uint32_t nowMs);
  void cueRelease();
  bool cueHeld() const { return cueHeld_; }
  // Held, or a position write must still chase after the hold.
  bool cueBusy() const { return cueHeld_ || cueReturn_.smoothPosition(); }
  // Rewrites this channel from the firmware's state after a driver restart.
  // False when the write failed or did not read back.
  bool resyncOutput();

  friend void servoMoveAllSmoothTo(
    const float targets[SERVO_COUNT],
    float speedDegS
  );
  friend void servoMoveAllToElectrical(
    const float targets[SERVO_COUNT],
    float speedDegS
  );

private:
  int index_;
  float angle_;
  float target_;
  float speedDegS_;
  uint32_t lastUpdateMs_;
  uint16_t lastPulse_;
  bool released_;

  bool cueHeld_ = false;
  bool cueArrived_ = false;
  bool cueUntilRelease_ = false;
  CueReturn cueReturn_;
  // A direct move takes the joint: no hold, no return, no shadow target.
  void cueDrop_() {
    cueHeld_ = false;
    cueReturn_.end();
  }
  uint32_t cueHoldMs_ = 0;
  uint32_t cueUntilMs_ = 0;
  // The animation's target to go back to after the hold.
  float shadowTarget_ = 0.0f;
  float shadowSpeedDegS_ = 0.0f;
  // Where the joint would be without the hold. It moves to shadowTarget_ at
  // shadowSpeedDegS_, so isMoving() gives the animation its normal timing.
  float shadowAngle_ = 0.0f;
  uint32_t shadowUpdateMs_ = 0;

  // The physical joint, not the shadow: the slew and the cue use this.
  bool jointMoving_() const;
  void updateShadow_(uint32_t nowMs);
  void cueCheckRelease(uint32_t nowMs);
  void writeAngle(float angle, bool log, bool electrical);
};

ServoWrapper& servoAt(int index);
// Joint speed after a hold while the animation writes positions directly.
constexpr float kCueReturnSpeedDegS = 60.0f;

// Ends every joint's cue hold (clip end).
void servoReleaseAllCues();
// Ends every hold and refuses new ones until servoAllowCues() (park, driver fault).
void servoCancelCues();
// Called when a clip starts.
void servoAllowCues();
// True after servoCancelCues() until the next clip starts.
bool servoCuesBlocked();
// Steps held and returning joints and ends holds whose time is up. Some
// animations update only the joints they drive, so the robot tick calls this
// too (a network gap stops the audio clock, not the holds).
void servoUpdateCueJoints();
void initServoOutputPin();
void disableServoOutputs();
void enableServoOutputs();
void initServoPwmDriver();
struct ServoPwmDriverState {
  bool answered;
  uint8_t mode1;
  uint8_t mode2;
  uint8_t prescale;
};

// Reads the PCA9685's setup registers. True when it answers, is awake with
// auto-increment on, and holds the servo output mode and prescale.
bool servoPwmDriverState(ServoPwmDriverState& state);
// Bringing the outputs back, in steps a caller can spread over several loop
// passes: setUpServoPwmDriver() if the setup was lost, writeServoChannelsOff(),
// at least kServoOutputSettleMs, then enableServoOutputsWithChannels(). Each
// returns false, with the outputs off, when a write failed or did not read
// back.
constexpr uint32_t kServoOutputSettleMs = 25;  // more than one 20 ms period
// Wakes the PCA9685 and writes its output mode and frequency, outputs off.
// True when the setup reads back.
bool setUpServoPwmDriver();
// Turns every servo channel fully off, outputs off.
bool writeServoChannelsOff();
// Turns the outputs on, then writes every channel from the firmware's state;
// keeps the current pose.
bool enableServoOutputsWithChannels();
void servoMoveAllSmoothTo(
  const float targets[SERVO_COUNT],
  float speedDegS = SERVO_BOOT_SPEED_DEG_S
);
void servoMoveAllToElectrical(
  const float targets[SERVO_COUNT],
  float speedDegS = SERVO_CALIB_SPEED_DEG_S
);
void updateAllServos();
bool anyServoMoving();
void ensureAllServoOutputs();
void releaseAllServoOutputs();

// Persist last commanded angles; true when saved or already up to date.
bool flushServoPoseToNvs();
void pollServoPoseSave();
void setServoParkHoldUntilReboot(bool hold);
bool servoOutputsHoldActive();

float clampElectricalAngle(float angle);
float clampServoAngle(int index, float angle);
float servoRuntimeMid(int index);
float servoNormToDeg(int index, float n);
float servoDegToNorm(int index, float deg);
