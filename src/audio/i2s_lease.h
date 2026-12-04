#pragma once

#include <cstdint>

// Who may use the single I2S controller. Pure state — no driver calls.

enum class I2sOwner : uint8_t {
  Speaker = 0,
  Mic = 1,
  // speakerI2sBegin failed while handing the controller back. Writes stay blocked.
  Failed = 2,
};

// Arguments of the stock speaker I2S.begin. Tests lock these so a mic
// restore cannot drift from the boot configuration.
struct SpeakerI2sBegin {
  int bclk;
  int lrc;
  int din;
  int sampleRate;
  int dataBits;
  int slots;
};

SpeakerI2sBegin speakerI2sBeginArgs();

I2sOwner i2sOwner();
bool i2sSpeakerWriteAllowed();
void i2sTakeForMic();
void i2sReturnToSpeaker();
void i2sMarkFailed();

void playRequestAbort();
bool playAbortRequested();
void playClearAbort();

enum class PlayWrite : uint8_t {
  Write = 0,
  Preempt = 1,
};

// Preempt wins over a speaker write for this chunk.
PlayWrite playWriteDecision();
