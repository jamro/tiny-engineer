#include <Arduino.h>
#include <math.h>

#include "animation.h"
#include "animation/constants.h"
#include "animation/util.h"
#include "animation/welcome.h"
#include "audio/audio.h"
#include "hardware/servo_wrapper.h"
#include "servos.h"

using anim::easedLerp;
using anim::stopAnimServos;

namespace {

constexpr uint32_t RAISE_MS = 430;

uint32_t g_welcomeStartMs = 0;
uint32_t g_welcomeAudioStartMs = 0;
bool g_welcomeAudioStarted = false;

bool handRaiseComplete(uint32_t elapsed) {
  return elapsed >= RAISE_MS;
}

void parkWelcomeIdlePose() {
  anim::parkForTransition();
  servoAt(SERVO_HEAD).setNormTarget(
    anim::WELCOME_HEAD_MID,
    anim::TRANSITION_TORSO_SPEED_DEG_S
  );
}

void applyRaisePose(uint32_t now) {
  const float handAngle = easedLerp(
    anim::WELCOME_HAND_REST,
    anim::WELCOME_HAND_RAISED,
    g_welcomeStartMs,
    RAISE_MS,
    now
  );
  const float headAngle = easedLerp(
    anim::WELCOME_HEAD_MID,
    anim::WELCOME_HEAD_UP,
    g_welcomeStartMs,
    RAISE_MS,
    now
  );

  servoAt(SERVO_HAND_RIGHT).setNormPosition(handAngle);
  servoAt(SERVO_HEAD).setNormPosition(headAngle);
}

void applyAudioPose(uint32_t audioElapsed, uint32_t now) {
  float handAngle = anim::WELCOME_HAND_RAISED;
  float headAngle = anim::WELCOME_HEAD_UP;

  // Same full-range travel as the raise. The clip's tail is shorter, so the
  // drop continues after the audio ends.
  if (audioElapsed < WELCOME_AUDIO_QUESTION_END_MS) {
    handAngle = anim::WELCOME_HAND_RAISED;
  } else if (WELCOME_AUDIO_END_MS <= WELCOME_AUDIO_QUESTION_END_MS &&
             audioElapsed >= WELCOME_AUDIO_END_MS) {
    handAngle = anim::WELCOME_HAND_REST;
  } else {
    handAngle = easedLerp(
      anim::WELCOME_HAND_RAISED,
      anim::WELCOME_HAND_REST,
      g_welcomeAudioStartMs + WELCOME_AUDIO_QUESTION_END_MS,
      RAISE_MS,
      now
    );
  }

  if (audioElapsed < WELCOME_AUDIO_QUESTION_END_MS) {
    headAngle = anim::WELCOME_HEAD_UP;
  } else if (audioElapsed < WELCOME_AUDIO_END_MS) {
    headAngle = easedLerp(
      anim::WELCOME_HEAD_UP,
      anim::WELCOME_HEAD_MID,
      g_welcomeAudioStartMs + WELCOME_AUDIO_QUESTION_END_MS,
      WELCOME_AUDIO_END_MS - WELCOME_AUDIO_QUESTION_END_MS,
      now
    );
  } else {
    headAngle = anim::WELCOME_HEAD_MID;
  }

  if (audioElapsed >= WELCOME_AUDIO_PAUSE_END_MS &&
      audioElapsed < WELCOME_AUDIO_QUESTION_END_MS) {
    const float questionElapsed =
      (float)(audioElapsed - WELCOME_AUDIO_PAUSE_END_MS);
    const float questionDuration =
      (float)(WELCOME_AUDIO_QUESTION_END_MS - WELCOME_AUDIO_PAUSE_END_MS);
    const float wiggle =
      sinf(
        questionElapsed / questionDuration * 2.0f * PI * 2.0f
      ) * anim::WELCOME_HAND_WIGGLE;
    handAngle = anim::WELCOME_HAND_RAISED + wiggle;

    const float nod =
      sinf(
        questionElapsed / questionDuration * 2.0f * PI
      ) * anim::WELCOME_HEAD_NOD;
    headAngle = anim::WELCOME_HEAD_UP + nod;
  }

  servoAt(SERVO_HAND_RIGHT).setNormPosition(handAngle);
  servoAt(SERVO_HEAD).setNormPosition(headAngle);
}

// Between I2S chunks, so the drop is sampled on the same curve as the raise
// instead of one jump per ~70 ms pump.
void refreshWelcomeAudioPose() {
  const uint32_t now = millis();
  applyAudioPose(welcomeAudioElapsed(now), now);
}

void updateWelcomeParkServos() {
  servoAt(SERVO_BODY).update();
  servoAt(SERVO_NECK).update();
  servoAt(SERVO_HAND_LEFT).update();
  servoAt(SERVO_HEAD).update();
}

void tryStartWelcomeAudio(uint32_t now, uint32_t elapsed) {
  if (g_welcomeAudioStarted) {
    return;
  }

  if (handRaiseComplete(elapsed)) {
    if (startWelcomePlayback()) {
      g_welcomeAudioStarted = true;
      g_welcomeAudioStartMs = now;
    }
  }
}

}  // namespace

bool welcomeAudioStarted() {
  return g_welcomeAudioStarted;
}

uint32_t welcomeAudioElapsed(uint32_t now) {
  if (!g_welcomeAudioStarted) {
    return 0;
  }

  return now - g_welcomeAudioStartMs;
}

void startWelcome(uint32_t now) {
  stopAllWavPlayback();
  stopAnimServos();
  parkWelcomeIdlePose();

  // The tick that applies a pending welcome already captured `now` before
  // this call. A fresh millis() would sit ahead of that tick and the unsigned
  // subtract below would look like the raise had already finished.
  g_welcomeStartMs = now;
  g_welcomeAudioStartMs = 0;
  g_welcomeAudioStarted = false;
}

void updateWelcome(uint32_t now) {
  const uint32_t elapsed = now < g_welcomeStartMs ? 0 : now - g_welcomeStartMs;

  if (!g_welcomeAudioStarted) {
    applyRaisePose(now);
    updateWelcomeParkServos();
    tryStartWelcomeAudio(now, elapsed);
  } else {
    updateWelcomePlayback(refreshWelcomeAudioPose);
    const uint32_t playedNow = millis();
    applyAudioPose(welcomeAudioElapsed(playedNow), playedNow);
  }

  if (g_welcomeAudioStarted) {
    const uint32_t playedNow = millis();
    const uint32_t audioElapsed = welcomeAudioElapsed(playedNow);
    const bool audioDone = audioElapsed >= WELCOME_AUDIO_END_MS;
    // No lower window in the cue: finish with the clip. Otherwise wait out
    // the same travel time as the raise.
    const bool handDown =
      WELCOME_AUDIO_END_MS <= WELCOME_AUDIO_QUESTION_END_MS ||
      audioElapsed >= WELCOME_AUDIO_QUESTION_END_MS + RAISE_MS;
    if (audioDone && handDown) {
      finishAnimation(playedNow);
    }
  } else if (elapsed >= RAISE_MS + WELCOME_AUDIO_END_MS) {
    finishAnimation(now);
  }
}
