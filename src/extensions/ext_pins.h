#pragma once

#include "extensions/mic/mic.h"
#include "extensions/push_button/push_button.h"

// Release both owners before either claims a pin. A swap would otherwise
// pull the new pin up, then float it when the other extension drops its old pin.
inline void extensionPinsApplyFromSettings() {
  pushButtonReleasePin();
  micReleasePttPin();
  pushButtonApplyFromSettings();
  micApplyFromSettings();
}
