#pragma once

#include "extensions/ext_pin_plan.h"
#include "extensions/mic/mic.h"
#include "extensions/push_button/push_button.h"
#include "settings/settings.h"

// Re-claim extension pins from the saved settings.
// A swap releases both owners before either claims, so one side cannot float
// a pin the other just pulled up. An unchanged claim is left alone: reapplying
// the push button clears its queue and treats the pin as released.
inline void extensionPinsApplyFromSettings() {
  const ExtensionPinLive live{
    pushButtonOwnedPin(),
    micOwnedDataPin(),
    micOwnedPttPin(),
  };
  switch (extensionPinApplyPlan(
    settingsPushButton(),
    settingsPushButtonPin(),
    settingsMic(),
    settingsMicDataPin(),
    settingsMicPttPin(),
    live
  )) {
    case ExtensionPinApply::None:
      return;
    case ExtensionPinApply::Both:
      pushButtonReleasePin();
      micReleasePttPin();
      pushButtonApplyFromSettings();
      micApplyFromSettings();
      return;
    case ExtensionPinApply::Button:
      pushButtonReleasePin();
      pushButtonApplyFromSettings();
      return;
    case ExtensionPinApply::Mic:
      micApplyFromSettings();
      return;
  }
}
