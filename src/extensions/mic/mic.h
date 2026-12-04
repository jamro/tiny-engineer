#pragma once

#include <cstddef>
#include <cstdint>

// Extension-port I2S microphone. Off by default (settingsMic).

// Stop a hold, then float the PTT pin this extension currently owns.
void micReleasePttPin();

// Pins claimed by the last successful apply, or -1 when the mic is idle.
int micOwnedDataPin();
int micOwnedPttPin();

void micApplyFromSettings();
void micPoll();

// Sends one PCM chunk to connected /mic clients. No-op when the hub is down.
void micWsSend(const uint8_t* frame, size_t length);
