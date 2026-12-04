#pragma once

#include <cstddef>
#include <cstdint>

// Extension-port I2S microphone. Off by default (settingsMic).

// Stop a hold, then float the PTT pin this extension currently owns.
void micReleasePttPin();

void micApplyFromSettings();
void micPoll();

// Sends one PCM chunk to connected /mic clients. No-op when the hub is down.
void micWsSend(const uint8_t* frame, size_t length);
