#pragma once

#include <cstdint>

// Extension-port push button. Off by default (settingsPushButton).
// Pin comes from settingsPushButtonPin (default GP20).

void pushButtonApply(bool enabled, uint8_t pin);

// Detach the interrupt and float the pin this extension currently owns.
void pushButtonReleasePin();

// Pin currently claimed, or -1 when the extension is idle.
int pushButtonOwnedPin();

// Applies settings with pin-claim conflict check: contested pins stay idle + log.
void pushButtonApplyFromSettings();

void pushButtonPoll();
