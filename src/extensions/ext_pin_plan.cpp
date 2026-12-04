#include "extensions/ext_pin_plan.h"

#include "extensions/pin_claims.h"

ExtensionPinApply extensionPinApplyPlan(
  bool buttonEnabled,
  uint8_t buttonPin,
  bool micEnabled,
  uint8_t micDataPin,
  uint8_t micPttPin,
  ExtensionPinLive live
) {
  ExtPinClaim claims[kExtPinClaimMaxProviders];
  size_t n = 0;
  if (n < kExtPinClaimMaxProviders && pinClaimPushButton(buttonEnabled, buttonPin, claims[n])) {
    n++;
  }
  if (n < kExtPinClaimMaxProviders && pinClaimMic(micEnabled, micDataPin, micPttPin, claims[n])) {
    n++;
  }

  const bool buttonContested =
    buttonEnabled && pinClaimsPinIsContested(claims, n, buttonPin);
  const bool micContested = micEnabled &&
    (pinClaimsPinIsContested(claims, n, micDataPin) || pinClaimsPinIsContested(claims, n, micPttPin));

  const int wantButton = buttonContested || !buttonEnabled ? -1 : static_cast<int>(buttonPin);
  const int wantData = micContested || !micEnabled ? -1 : static_cast<int>(micDataPin);
  const int wantPtt = micContested || !micEnabled ? -1 : static_cast<int>(micPttPin);

  const bool buttonChanged = live.buttonPin != wantButton;
  const bool micChanged = live.micDataPin != wantData || live.micPttPin != wantPtt;

  if (buttonChanged && micChanged) {
    return ExtensionPinApply::Both;
  }
  if (buttonChanged) {
    return ExtensionPinApply::Button;
  }
  if (micChanged) {
    return ExtensionPinApply::Mic;
  }
  return ExtensionPinApply::None;
}
