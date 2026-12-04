#include "audio/i2s_lease.h"

#include "pins.h"

namespace {

I2sOwner g_owner = I2sOwner::Speaker;
bool g_playAbort = false;

}  // namespace

SpeakerI2sBegin speakerI2sBeginArgs() {
  return SpeakerI2sBegin{
    I2S_BCLK,
    I2S_LRC,
    I2S_DIN,
    SAMPLE_RATE,
    16,
    2,
  };
}

I2sOwner i2sOwner() {
  return g_owner;
}

bool i2sSpeakerWriteAllowed() {
  return g_owner == I2sOwner::Speaker;
}

void i2sTakeForMic() {
  g_owner = I2sOwner::Mic;
}

void i2sReturnToSpeaker() {
  g_owner = I2sOwner::Speaker;
}

void i2sMarkFailed() {
  g_owner = I2sOwner::Failed;
}

void playRequestAbort() {
  g_playAbort = true;
}

bool playAbortRequested() {
  return g_playAbort;
}

void playClearAbort() {
  g_playAbort = false;
}

PlayWrite playWriteDecision() {
  return g_playAbort ? PlayWrite::Preempt : PlayWrite::Write;
}
