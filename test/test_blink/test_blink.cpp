#include <unity.h>

#include <stdint.h>

#include "display/eyes.h"
#include "display/eyes/core/constants.h"

// blink.cpp stays out of the native source filter: every native test would
// otherwise need these stubs. This file is the only translation unit.

namespace {

constexpr int kMaxRolls = 8;

bool g_rolls[kMaxRolls];
int g_rollCount = 0;
int g_rollIndex = 0;
int g_chanceCalls = 0;
uint32_t g_fixedMs = 0;

void setRolls(bool first, bool second, bool third) {
  g_rolls[0] = first;
  g_rolls[1] = second;
  g_rolls[2] = third;
  g_rollCount = 3;
  g_rollIndex = 0;
  g_chanceCalls = 0;
}

void clearRolls() {
  g_rollCount = 0;
  g_rollIndex = 0;
  g_chanceCalls = 0;
}

}  // namespace

namespace anim {

bool randChance(uint32_t percent) {
  (void)percent;
  g_chanceCalls++;
  if (g_rollIndex < g_rollCount) {
    return g_rolls[g_rollIndex++];
  }
  return true;
}

uint32_t randRangeMs(uint32_t lo, uint32_t hi) {
  (void)hi;
  if (g_fixedMs != 0) {
    return g_fixedMs;
  }
  return lo;
}

float easeInOutCubic(float t) {
  return t;
}

}  // namespace anim

namespace eyes {

EyeMode currentEyeMode() {
  return EyeMode::Idle;
}

void requestForceRedraw() {}

}  // namespace eyes

#include "display/eyes/core/util.cpp"
#include "display/eyes/core/blink.cpp"

namespace {

bool isClosed() {
  return blinkOpenAmount() <= eyes::BLINK_CLOSED_AMOUNT + 0.001f;
}

struct Drive {
  int closes;
  uint32_t idleAfterCloseMs;
};

Drive drive(uint32_t from, uint32_t to) {
  Drive result = {0, 0};
  bool heldClosed = false;
  for (uint32_t t = from; t <= to; t++) {
    blinkAdvance(t);
    if (isClosed() && !heldClosed) {
      result.closes++;
    }
    heldClosed = isClosed();
    if (result.closes > 0 && result.idleAfterCloseMs == 0 && blinkIsIdle()) {
      result.idleAfterCloseMs = t;
    }
  }
  return result;
}

// Public API only. A far next-blink must stay in int32 range: UINT32_MAX
// makes (now - next) look due. The cue advance drops a leftover cue.
void resetBlink() {
  g_fixedMs = 0;
  clearRolls();
  blinkResetCounters();
  blinkSetOpenAmount(1.0f);
  blinkBeginIdle(0);
  blinkSetNextBlinkMs(60000);
  blinkCueOnce(0);
  blinkAdvance(1001);
}

void test_double_blink_stops_at_two() {
  resetBlink();
  g_fixedMs = 0;
  setRolls(true, true, true);

  blinkSetNextBlinkMs(2000);
  const Drive run = drive(2000, 2000 + 1500);

  TEST_ASSERT_EQUAL_INT(2, run.closes);
  TEST_ASSERT_EQUAL_INT(1, g_chanceCalls);
  TEST_ASSERT_TRUE(blinkIsIdle());
}

void test_cue_follows_double_blink() {
  resetBlink();
  g_fixedMs = 0;
  setRolls(true, true, true);

  blinkSetNextBlinkMs(2000);
  blinkAdvance(2000);
  blinkCueOnce(2000);
  const Drive run = drive(2001, 2000 + 1500);

  TEST_ASSERT_EQUAL_INT(3, run.closes);
  TEST_ASSERT_EQUAL_INT(1, g_chanceCalls);
  TEST_ASSERT_TRUE(blinkIsIdle());
}

void test_cue_dropped_after_timeout() {
  resetBlink();
  g_fixedMs = 400;
  setRolls(false, true, true);

  blinkSetNextBlinkMs(2000);
  blinkAdvance(2000);
  blinkCueOnce(2000);

  int closes = 0;
  bool heldClosed = false;
  uint32_t idleAt = 0;
  for (uint32_t t = 2001; t <= 2000 + 2000; t++) {
    blinkAdvance(t);
    if (isClosed() && !heldClosed) {
      closes++;
    }
    heldClosed = isClosed();
    if (closes >= 1 && blinkIsIdle()) {
      idleAt = t;
      break;
    }
  }

  TEST_ASSERT_EQUAL_INT(1, closes);
  TEST_ASSERT_TRUE(idleAt != 0);
  // Next automatic blink is idleAt + 400. Probe the open-eye window first.
  blinkAdvance(idleAt + 1);
  blinkAdvance(idleAt + 150);
  TEST_ASSERT_TRUE(blinkIsIdle());
  TEST_ASSERT_EQUAL_INT(1, g_chanceCalls);
}

void test_cue_waits_until_eyes_open() {
  resetBlink();
  g_fixedMs = 0;
  clearRolls();
  blinkBeginIdle(0);
  blinkSetNextBlinkMs(60000);
  blinkCueOnce(0);

  blinkAdvance(149);
  TEST_ASSERT_TRUE(blinkIsIdle());

  blinkAdvance(150);
  TEST_ASSERT_FALSE(blinkIsIdle());

  const Drive run = drive(151, 600);
  TEST_ASSERT_EQUAL_INT(1, run.closes);
  TEST_ASSERT_EQUAL_INT(0, g_chanceCalls);
  TEST_ASSERT_TRUE(blinkIsIdle());
}

}  // namespace

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_double_blink_stops_at_two);
  RUN_TEST(test_cue_follows_double_blink);
  RUN_TEST(test_cue_dropped_after_timeout);
  RUN_TEST(test_cue_waits_until_eyes_open);
  return UNITY_END();
}
