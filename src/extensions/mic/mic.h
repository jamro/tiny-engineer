#pragma once

#include <cstddef>
#include <cstdint>

// Extension-port I2S microphone. Off by default (settingsMic).

void micApplyFromSettings();
void micPoll();

// Sends one PCM chunk to connected /mic clients. No-op when the hub is down.
void micWsSend(const uint8_t* frame, size_t length);
