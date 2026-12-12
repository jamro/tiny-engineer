#include <unity.h>

#include "hardware/cue_return.h"

// Wakeup (stopAnimServos, then snapSleepPose) is not covered. It runs only
// from Sleeping or Closing, and reaching sleep already ends a live cue
// return: clip end and the none/sleep park. The stop-then-position cases
// below are the wrapper behavior that path would hit if it ever overlapped.

void test_far_set_target_stays_smooth_until_slew_lands() {
  CueReturn cue;
  cue.beginReturn(true);
  TEST_ASSERT_TRUE(cue.shadowFromTarget());
  cue.onSetTarget(true);

  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
  cue.onPositionWrite();
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_TRUE(cue.shadowFromTarget());

  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_set_target_already_here_stays_smooth_across_idle() {
  CueReturn cue;
  cue.beginReturn(true);
  cue.onSetTarget(false);
  TEST_ASSERT_FALSE(cue.shadowFromTarget());

  cue.onIdle();
  cue.onIdle();
  cue.onIdle();
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());

  cue.onPositionWrite();
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_TRUE(cue.shadowFromTarget());
  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_stop_stays_smooth_across_idle_until_chase_lands() {
  CueReturn cue;
  cue.beginReturn(true);
  cue.onStop();
  TEST_ASSERT_FALSE(cue.shadowFromTarget());

  cue.onIdle();
  cue.onIdle();
  cue.onIdle();
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());

  cue.onPositionWrite();
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_TRUE(cue.shadowFromTarget());
  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_plain_return_idle_ends_smooth() {
  CueReturn cue;
  cue.beginReturn(true);
  TEST_ASSERT_TRUE(cue.shadowFromTarget());
  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_release_already_there_does_not_smooth() {
  CueReturn cue;
  cue.beginReturn(false);
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_end_clears_return_and_interrupted_stop() {
  CueReturn returning;
  returning.beginReturn(true);
  returning.end();
  TEST_ASSERT_FALSE(returning.smoothPosition());
  TEST_ASSERT_FALSE(returning.shadowFromTarget());

  CueReturn stopped;
  stopped.beginReturn(true);
  stopped.onStop();
  stopped.end();
  TEST_ASSERT_FALSE(stopped.smoothPosition());
  TEST_ASSERT_FALSE(stopped.shadowFromTarget());
}

void test_without_return_set_target_and_stop_stay_direct() {
  CueReturn cue;
  cue.onSetTarget(true);
  cue.onStop();
  cue.onPositionWrite();
  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_stop_then_far_set_target_lands_on_idle() {
  CueReturn cue;
  cue.beginReturn(true);
  cue.onStop();
  cue.onSetTarget(true);

  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
  cue.onIdle();
  TEST_ASSERT_FALSE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());
}

void test_far_set_target_drops_shadow_until_position_write() {
  CueReturn cue;
  cue.beginReturn(true);
  TEST_ASSERT_TRUE(cue.shadowFromTarget());

  cue.onSetTarget(true);
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_FALSE(cue.shadowFromTarget());

  cue.onPositionWrite();
  TEST_ASSERT_TRUE(cue.smoothPosition());
  TEST_ASSERT_TRUE(cue.shadowFromTarget());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_far_set_target_stays_smooth_until_slew_lands);
  RUN_TEST(test_set_target_already_here_stays_smooth_across_idle);
  RUN_TEST(test_stop_stays_smooth_across_idle_until_chase_lands);
  RUN_TEST(test_plain_return_idle_ends_smooth);
  RUN_TEST(test_release_already_there_does_not_smooth);
  RUN_TEST(test_end_clears_return_and_interrupted_stop);
  RUN_TEST(test_without_return_set_target_and_stop_stay_direct);
  RUN_TEST(test_stop_then_far_set_target_lands_on_idle);
  RUN_TEST(test_far_set_target_drops_shadow_until_position_write);
  return UNITY_END();
}
