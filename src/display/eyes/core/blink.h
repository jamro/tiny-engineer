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
// Voice cue: one blink (never a double) when the eyes are next idle, so a cue
// during a blink starts its own blink after it. More cues before then = one blink.
void blinkCueOnce();
// Drops a cue blink that has not started (clip end).
void blinkCueCancel();
void blinkOnSleepOpenComplete(uint32_t now);
