#include <Arduino.h>

#include "animation.h"
#include "animation/attention.h"
#include "animation/constants.h"
#include "animation/util.h"
#include "audio/audio.h"
#include "hardware/servo_wrapper.h"
#include "servos.h"
#include "settings/settings.h"

using anim::easedLerp;
using anim::randChance;
using anim::randRangeMs;
using anim::stopAnimServos;

namespace {

constexpr float ATTENTION_PREP_SPEED_DEG_S = 140.0f;
constexpr float ATTENTION_WAIT_SPEED_DEG_S = 18.0f;
constexpr float ATTENTION_WAVE_SPEED_DEG_S = 55.0f;

enum class AttentionPhase {
  PrepPose,
  PlayAudio,
  AwaitInput,
};

AttentionPhase g_attentionPhase = AttentionPhase::PrepPose;
uint32_t g_attentionAudioStartMs = 0;
bool g_attentionAudioStarted = false;
uint32_t g_awaitInputStartedMs = 0;
uint32_t g_nextWaitMoveMs = 0;
uint32_t g_nextHandWaveMs = 0;
bool g_waitNodHigh = false;
bool g_waitNeckRight = false;
bool g_handWaveHigh = false;
uint8_t g_handWaveBurstLeft = 0;
// Rest pose for this run: saved face me, or stock ATTENTION_* when unset.
anim::FacePose g_face = {
  anim::ATTENTION_HEAD_READY,
  anim::ATTENTION_NECK_MID,
  anim::ATTENTION_BODY_MID
};

anim::FacePose attentionRest() {
  const ::FacePose& saved = settingsFacePose();
  if (!saved.set) {
    return {
      anim::ATTENTION_HEAD_READY,
      anim::ATTENTION_NECK_MID,
      anim::ATTENTION_BODY_MID
    };
  }
  return {saved.values[0], saved.values[1], saved.values[2]};
}

void commandPrepPose() {
  servoAt(SERVO_BODY).setNormTarget(
    servoSaturateNorm(g_face.body),
    ATTENTION_PREP_SPEED_DEG_S
  );
  servoAt(SERVO_NECK).setNormTarget(
    servoSaturateNorm(g_face.neck),
    ATTENTION_PREP_SPEED_DEG_S
  );
  servoAt(SERVO_HEAD).setNormTarget(
    servoSaturateNorm(g_face.head),
    ATTENTION_PREP_SPEED_DEG_S
  );
  servoAt(SERVO_HAND_LEFT).setNormTarget(
    anim::ATTENTION_HAND_LEFT_PARKED,
    ATTENTION_PREP_SPEED_DEG_S
  );
  servoAt(SERVO_HAND_RIGHT).setNormTarget(
    anim::ATTENTION_HAND_RIGHT_RAISED,
    ATTENTION_PREP_SPEED_DEG_S
  );
}

bool allAttentionServosStopped() {
  return !servoAt(SERVO_BODY).isMoving()
    && !servoAt(SERVO_NECK).isMoving()
    && !servoAt(SERVO_HEAD).isMoving()
    && !servoAt(SERVO_HAND_LEFT).isMoving()
    && !servoAt(SERVO_HAND_RIGHT).isMoving();
}

void scheduleNextWaitMove(uint32_t now) {
  g_nextWaitMoveMs = now + randRangeMs(1800, 3200);
}

void scheduleNextHandWave(uint32_t now) {
  g_nextHandWaveMs = now + randRangeMs(2400, 5200);
  g_handWaveBurstLeft = 0;
}

void commandWaitMove(uint32_t now) {
  if (now < g_nextWaitMoveMs) {
    return;
  }

  g_waitNodHigh = !g_waitNodHigh;

  if (randChance(45)) {
    g_waitNeckRight = !g_waitNeckRight;
  }

  const float headOffset = g_waitNodHigh
    ? anim::ATTENTION_WAIT_HEAD_NOD
    : -anim::ATTENTION_WAIT_HEAD_NOD;
  const float neckOffset = g_waitNeckRight
    ? anim::ATTENTION_WAIT_NECK_TILT
    : -anim::ATTENTION_WAIT_NECK_TILT;

  servoAt(SERVO_HEAD).setNormTarget(
    servoSaturateNorm(g_face.head + headOffset),
    ATTENTION_WAIT_SPEED_DEG_S
  );
  servoAt(SERVO_NECK).setNormTarget(
    servoSaturateNorm(g_face.neck + neckOffset),
    ATTENTION_WAIT_SPEED_DEG_S
  );

  scheduleNextWaitMove(now);
}

void commandHandWave(uint32_t now) {
  if (now < g_nextHandWaveMs) {
    return;
  }

  if (g_handWaveBurstLeft == 0) {
    // Skip some scheduled slots so waves feel irregular.
    if (!randChance(70)) {
      scheduleNextHandWave(now);
      return;
    }
    g_handWaveBurstLeft = (uint8_t)(randChance(40) ? 3 : 2);
    g_handWaveHigh = true;
  }

  const float handOffset = g_handWaveHigh
    ? anim::ATTENTION_WAIT_HAND_WAVE
    : -anim::ATTENTION_WAIT_HAND_WAVE * 0.45f;

  servoAt(SERVO_HAND_RIGHT).setNormTarget(
    anim::ATTENTION_HAND_RIGHT_RAISED + handOffset,
    ATTENTION_WAVE_SPEED_DEG_S
  );

  g_handWaveHigh = !g_handWaveHigh;
  g_handWaveBurstLeft--;

  if (g_handWaveBurstLeft == 0) {
    scheduleNextHandWave(now);
  } else {
    g_nextHandWaveMs = now + randRangeMs(220, 380);
  }
}

void applyAttentionAudioPose(uint32_t audioElapsed, uint32_t now) {
  float neckAngle = g_face.neck;
  float headAngle = g_face.head;
  float handAngle = anim::ATTENTION_HAND_RIGHT_RAISED;

  if (audioElapsed < ATTENTION_AUDIO_PST_END_MS) {
    neckAngle = g_face.neck;
    headAngle = g_face.head;
    handAngle = anim::ATTENTION_HAND_RIGHT_RAISED;
  } else if (audioElapsed < ATTENTION_AUDIO_HUMAN_END_MS) {
    neckAngle = easedLerp(
      g_face.neck,
      g_face.neck + anim::ATTENTION_HUMAN_NECK_GLANCE,
      g_attentionAudioStartMs + ATTENTION_AUDIO_PST_END_MS,
      ATTENTION_AUDIO_HUMAN_END_MS - ATTENTION_AUDIO_PST_END_MS,
      now
    );
    headAngle = easedLerp(
      g_face.head,
      g_face.head + anim::ATTENTION_HUMAN_HEAD_NOD,
      g_attentionAudioStartMs + ATTENTION_AUDIO_PST_END_MS,
      ATTENTION_AUDIO_HUMAN_END_MS - ATTENTION_AUDIO_PST_END_MS,
      now
    );
    handAngle = anim::ATTENTION_HAND_RIGHT_RAISED;
  } else if (audioElapsed < ATTENTION_AUDIO_END_MS) {
    neckAngle = easedLerp(
      g_face.neck + anim::ATTENTION_HUMAN_NECK_GLANCE,
      g_face.neck - anim::ATTENTION_LOOK_NECK_GLANCE,
      g_attentionAudioStartMs + ATTENTION_AUDIO_HUMAN_END_MS,
      ATTENTION_AUDIO_END_MS - ATTENTION_AUDIO_HUMAN_END_MS,
      now
    );
    headAngle = easedLerp(
      g_face.head + anim::ATTENTION_HUMAN_HEAD_NOD,
      g_face.head - anim::ATTENTION_LOOK_HEAD_NOD,
      g_attentionAudioStartMs + ATTENTION_AUDIO_HUMAN_END_MS,
      ATTENTION_AUDIO_END_MS - ATTENTION_AUDIO_HUMAN_END_MS,
      now
    );
    handAngle = easedLerp(
      anim::ATTENTION_HAND_RIGHT_RAISED,
      anim::ATTENTION_HAND_POINT,
      g_attentionAudioStartMs + ATTENTION_AUDIO_HUMAN_END_MS,
      ATTENTION_AUDIO_END_MS - ATTENTION_AUDIO_HUMAN_END_MS,
      now
    );
  } else {
    neckAngle = g_face.neck - anim::ATTENTION_LOOK_NECK_GLANCE;
    headAngle = g_face.head - anim::ATTENTION_LOOK_HEAD_NOD;
    handAngle = anim::ATTENTION_HAND_POINT;
  }

  servoAt(SERVO_NECK).setNormPosition(servoSaturateNorm(neckAngle));
  servoAt(SERVO_HEAD).setNormPosition(servoSaturateNorm(headAngle));
  servoAt(SERVO_HAND_RIGHT).setNormPosition(handAngle);
}

// Between I2S chunks. Same direct position writes as welcome: one sample per
// ~70 ms pump is a jump.
void refreshAttentionAudioPose() {
  const uint32_t now = millis();
  applyAttentionAudioPose(attentionAudioElapsed(now), now);
}

void enterAwaitInput(uint32_t now) {
  g_attentionPhase = AttentionPhase::AwaitInput;
  g_awaitInputStartedMs = now;
  g_waitNodHigh = false;
  g_waitNeckRight = false;
  g_handWaveHigh = false;
  g_handWaveBurstLeft = 0;
  scheduleNextWaitMove(now);
  scheduleNextHandWave(now);
  servoAt(SERVO_HAND_RIGHT).setNormTarget(
    anim::ATTENTION_HAND_RIGHT_RAISED,
    ATTENTION_WAVE_SPEED_DEG_S
  );
}

}  // namespace

void startAttention() {
  stopAllWavPlayback();
  stopAnimServos();

  g_face = attentionRest();
  g_attentionPhase = AttentionPhase::PrepPose;
  g_attentionAudioStartMs = 0;
  g_attentionAudioStarted = false;
  g_awaitInputStartedMs = 0;
  g_nextWaitMoveMs = 0;
  g_nextHandWaveMs = 0;
  g_waitNodHigh = false;
  g_waitNeckRight = false;
  g_handWaveHigh = false;
  g_handWaveBurstLeft = 0;

  commandPrepPose();
}

bool attentionAudioStarted() {
  return g_attentionAudioStarted;
}

uint32_t attentionAudioElapsed(uint32_t now) {
  if (!g_attentionAudioStarted) {
    return 0;
  }

  return now - g_attentionAudioStartMs;
}

void updateAttention(uint32_t now) {
  switch (g_attentionPhase) {
    case AttentionPhase::PrepPose:
      updateAllServos();
      if (allAttentionServosStopped()) {
        if (startAttentionPlayback()) {
          g_attentionAudioStarted = true;
          g_attentionAudioStartMs = now;
          g_attentionPhase = AttentionPhase::PlayAudio;
        } else {
          enterAwaitInput(now);
        }
      }
      break;

    case AttentionPhase::PlayAudio: {
      const bool playing = updateAttentionPlayback(refreshAttentionAudioPose);
      const uint32_t playedNow = millis();
      applyAttentionAudioPose(attentionAudioElapsed(playedNow), playedNow);
      updateAllServos();
      if (!playing) {
        enterAwaitInput(playedNow);
      }
      break;
    }

    case AttentionPhase::AwaitInput:
      if ((now - g_awaitInputStartedMs) >= anim::NON_CONTINUOUS_HOLD_MS) {
        finishAnimation(now);
        break;
      }
      updateAllServos();
      if (!servoAt(SERVO_HEAD).isMoving() && !servoAt(SERVO_NECK).isMoving()) {
        commandWaitMove(now);
      }
      if (!servoAt(SERVO_HAND_RIGHT).isMoving()) {
        commandHandWave(now);
      }
      break;
  }
}
