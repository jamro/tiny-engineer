#pragma once

#include <stdint.h>

#include "display/eyes.h"

void blinkBeginIdle(uint32_t now);
void blinkSetNextBlinkMs(uint32_t when);
void blinkSetOpenAmount(float amount);
float blinkOpenAmount();
void blinkResetCounters();
void blinkAdvance(uint32_t now);
bool blinkIsIdle();
void blinkScheduleSoon(uint32_t now, uint32_t loMs, uint32_t hiMs);
// Voice cue: one blink when the eyes are idle and have been open for a
// moment, so a cue during a blink starts its own blink after it. It survives
// the clip end and a mode change, and is dropped if it cannot start within
// about 1 s. More cues before it starts = one blink.
void blinkCueOnce(uint32_t now);
void blinkOnSleepOpenComplete(uint32_t now);
