#include "display/eyes/modes/listening.h"

#include "animation/util.h"
#include "display/eyes.h"
#include "display/eyes/core/constants.h"
#include "display/eyes/core/util.h"

namespace {

constexpr int16_t LISTEN_EYE_HEIGHT = 15;

int16_t g_glanceX = 0;
uint32_t g_nextGlanceMs = 0;

}  // namespace

void startListeningEyes(uint32_t now) {
  g_glanceX = 0;
  g_nextGlanceMs = now + anim::randRangeMs(2800, 6000);
}

void updateListeningEyes(uint32_t now) {
  if (now >= g_nextGlanceMs) {
    // Mostly locked on the user. A short glance comes straight back.
    const bool away = g_glanceX == 0 && anim::randChance(35);
    g_glanceX = away ? static_cast<int16_t>(anim::randChance(50) ? 2 : -2) : 0;
    g_nextGlanceMs = now + (away ? anim::randRangeMs(180, 400) : anim::randRangeMs(2800, 6000));
  }

  Eye& left = mutableLeftEye();
  Eye& right = mutableRightEye();

  left = eyes::eyeWithHeight(
    static_cast<int16_t>(eyes::DEFAULT_LEFT.x + g_glanceX),
    eyes::DEFAULT_LEFT.width,
    LISTEN_EYE_HEIGHT
  );
  right = eyes::eyeWithHeight(
    static_cast<int16_t>(eyes::DEFAULT_RIGHT.x + g_glanceX),
    eyes::DEFAULT_RIGHT.width,
    LISTEN_EYE_HEIGHT
  );
}
