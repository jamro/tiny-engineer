#include <unity.h>

#include "extensions/ext_pin_plan.h"

void test_mic_only_save_leaves_the_held_button() {
  const ExtensionPinLive live{20, -1, -1};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 20, true, 6, 7, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::Mic), static_cast<int>(plan));
}

void test_same_claims_apply_nothing() {
  const ExtensionPinLive live{20, 6, 7};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 20, true, 6, 7, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::None), static_cast<int>(plan));
}

void test_button_pin_change_leaves_the_mic() {
  const ExtensionPinLive live{20, 6, 7};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 21, true, 6, 7, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::Button), static_cast<int>(plan));
}

void test_data_pin_change_leaves_the_button() {
  const ExtensionPinLive live{20, 6, 7};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 20, true, 21, 7, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::Mic), static_cast<int>(plan));
}

void test_pin_swap_releases_both_before_claim() {
  const ExtensionPinLive live{20, 6, 7};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 7, true, 6, 20, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::Both), static_cast<int>(plan));
}

void test_mic_moving_onto_the_button_idles_both() {
  const ExtensionPinLive live{20, 6, 7};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 20, true, 6, 20, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::Both), static_cast<int>(plan));
}

void test_disabled_button_pin_edit_stays_idle() {
  const ExtensionPinLive live{-1, 6, 7};
  const ExtensionPinApply plan = extensionPinApplyPlan(false, 21, true, 6, 7, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::None), static_cast<int>(plan));
}

void test_boot_claims_both_from_idle() {
  const ExtensionPinLive live{};
  const ExtensionPinApply plan = extensionPinApplyPlan(true, 20, true, 6, 7, live);
  TEST_ASSERT_EQUAL(static_cast<int>(ExtensionPinApply::Both), static_cast<int>(plan));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_mic_only_save_leaves_the_held_button);
  RUN_TEST(test_same_claims_apply_nothing);
  RUN_TEST(test_button_pin_change_leaves_the_mic);
  RUN_TEST(test_data_pin_change_leaves_the_button);
  RUN_TEST(test_pin_swap_releases_both_before_claim);
  RUN_TEST(test_mic_moving_onto_the_button_idles_both);
  RUN_TEST(test_disabled_button_pin_edit_stays_idle);
  RUN_TEST(test_boot_claims_both_from_idle);
  return UNITY_END();
}
