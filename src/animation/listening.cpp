#include <Arduino.h>

#include "animation.h"
#include "animation/constants.h"
#include "animation/listening.h"
#include "animation/util.h"
#include "hardware/servo_wrapper.h"
#include "servos.h"

using anim::randChance;
using anim::randRangeMs;
using anim::stopAnimServos;

namespace {

constexpr float LISTEN_ARRIVE_SPEED_DEG_S = 40.0f;
constexpr float LISTEN_NOD_UP_SPEED_DEG_S = 32.0f;
constexpr float LISTEN_NOD_BACK_SPEED_DEG_S = 18.0f;
constexpr float LISTEN_COCK_SPEED_DEG_S = 14.0f;

bool g_poseFrozen = false;
bool g_arriving = false;
bool g_cockRight = false;
bool g_nodding = false;
uint32_t g_nextNodMs = 0;
uint32_t g_nextCockMs = 0;
anim::FacePose g_face = {
  anim::TALKING_HEAD_MID,
  anim::TALKING_NECK_MID,
  anim::TALKING_BODY_MID
};

bool arriving() {
  if (g_arriving && !servoAt(SERVO_HEAD).isMoving() && !servoAt(SERVO_NECK).isMoving() &&
      !servoAt(SERVO_BODY).isMoving()) {
    g_arriving = false;
  }

  return g_arriving;
}

float cockOffset() {
  return g_cockRight ? anim::LISTEN_NECK_COCK : -anim::LISTEN_NECK_COCK;
}

void aimAtUser(float speedDegS) {
  servoAt(SERVO_HEAD).setNormTarget(servoSaturateNorm(g_face.head), speedDegS);
  servoAt(SERVO_NECK).setNormTarget(servoSaturateNorm(g_face.neck), speedDegS);
  servoAt(SERVO_BODY).setNormTarget(servoSaturateNorm(g_face.body), speedDegS);
}

void commandNod() {
  g_nodding = !g_nodding;
  const float target = g_nodding
    ? servoSaturateNorm(g_face.head + anim::LISTEN_HEAD_NOD)
    : g_face.head;
  const float speed = g_nodding ? LISTEN_NOD_UP_SPEED_DEG_S : LISTEN_NOD_BACK_SPEED_DEG_S;
  servoAt(SERVO_HEAD).setNormTarget(target, speed);
}

void commandCock() {
  g_cockRight = !g_cockRight;
  servoAt(SERVO_NECK).setNormTarget(
    servoSaturateNorm(g_face.neck + cockOffset()),
    LISTEN_COCK_SPEED_DEG_S
  );
}

void scheduleGestures(uint32_t now) {
  g_nextNodMs = now + randRangeMs(1600, 2800);
  g_nextCockMs = now + randRangeMs(4200, 8000);
}

}  // namespace

void startListening(uint32_t now) {
  stopAnimServos();
  anim::parkHands(anim::TRANSITION_HAND_SPEED_DEG_S);
  g_poseFrozen = false;
  g_arriving = true;
  g_nodding = false;
  g_cockRight = randChance(50);
  g_face = anim::facePose();
  scheduleGestures(now);
  aimAtUser(LISTEN_ARRIVE_SPEED_DEG_S);
}

void updateListening(uint32_t now) {
  updateAllServos();

  if (hasPendingAnimation()) {
    if (!g_poseFrozen) {
      g_poseFrozen = true;
      anim::parkForTransition();
    }
    return;
  }

  if (g_poseFrozen) {
    g_poseFrozen = false;
    g_arriving = true;
    g_nodding = false;
    scheduleGestures(now);
    aimAtUser(LISTEN_ARRIVE_SPEED_DEG_S);
  }

  if (arriving()) {
    return;
  }

  const bool neckStill = !servoAt(SERVO_NECK).isMoving();
  const bool headStill = !servoAt(SERVO_HEAD).isMoving();

  // One gesture at a time so a nod and a cock do not start on the same beat.
  if (!g_nodding && neckStill && now >= g_nextCockMs) {
    commandCock();
    g_nextCockMs = now + randRangeMs(4500, 9000);
  } else if (headStill && neckStill && now >= g_nextNodMs) {
    commandNod();
    g_nextNodMs = now + (g_nodding ? randRangeMs(220, 420) : randRangeMs(2400, 5200));
  }
}
