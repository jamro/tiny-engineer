#pragma once

#include <stdint.h>

enum class WavClip : uint8_t {
  Bell,
  Welcome,
  Attention,
  Error,
  Abort,
  Dead,
  Click,
};

constexpr uint8_t kWavClipCount = 7;

const char* wavClipPath(WavClip clip);
const char* wavClipOledTitle(WavClip clip);

bool wavStreamStart(WavClip clip);
// afterChunk runs after each chunk that reached the speaker, before the next
// chunk. A servo write belongs there. An eye redraw or another
// wavStreamUpdate does not: the pump exists so a slow redraw does not underrun.
bool wavStreamUpdate(void (*afterChunk)() = nullptr);
void wavStreamStop();
bool wavStreamIsPlaying(WavClip clip);
bool wavStreamIsActive();
