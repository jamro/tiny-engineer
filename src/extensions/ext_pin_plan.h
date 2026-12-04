#pragma once

#include <cstdint>

// Which extensions must release and claim again after a settings save.
enum class ExtensionPinApply : uint8_t {
  None = 0,
  Button = 1,
  Mic = 2,
  Both = 3,
};

// Pins currently claimed. -1 means that extension is idle.
struct ExtensionPinLive {
  int buttonPin = -1;
  int micDataPin = -1;
  int micPttPin = -1;
};

// Effective claim: the configured pin when the extension is on and the pin is
// free, otherwise idle. Both only when both claims change, so a swap can
// release before either side takes the other's old pin.
ExtensionPinApply extensionPinApplyPlan(
  bool buttonEnabled,
  uint8_t buttonPin,
  bool micEnabled,
  uint8_t micDataPin,
  uint8_t micPttPin,
  ExtensionPinLive live
);
