#include <unity.h>

#include "audio/i2s_lease.h"
#include "pins.h"

void test_speaker_begin_matches_boot() {
  const SpeakerI2sBegin args = speakerI2sBeginArgs();
  TEST_ASSERT_EQUAL_INT(I2S_BCLK, args.bclk);
  TEST_ASSERT_EQUAL_INT(I2S_LRC, args.lrc);
  TEST_ASSERT_EQUAL_INT(I2S_DIN, args.din);
  TEST_ASSERT_EQUAL_INT(22050, args.sampleRate);
  TEST_ASSERT_EQUAL_INT(SAMPLE_RATE, args.sampleRate);
  TEST_ASSERT_EQUAL_INT(16, args.dataBits);
  TEST_ASSERT_EQUAL_INT(2, args.slots);
}

void test_mic_lease_blocks_speaker_writes() {
  i2sReturnToSpeaker();
  playClearAbort();
  TEST_ASSERT_TRUE(i2sSpeakerWriteAllowed());
  TEST_ASSERT_EQUAL(PlayWrite::Write, playWriteDecision());

  i2sTakeForMic();
  TEST_ASSERT_EQUAL(I2sOwner::Mic, i2sOwner());
  TEST_ASSERT_FALSE(i2sSpeakerWriteAllowed());

  i2sReturnToSpeaker();
  TEST_ASSERT_EQUAL(I2sOwner::Speaker, i2sOwner());
  TEST_ASSERT_TRUE(i2sSpeakerWriteAllowed());
}

void test_failed_restore_blocks_speaker_writes() {
  i2sMarkFailed();
  TEST_ASSERT_EQUAL(I2sOwner::Failed, i2sOwner());
  TEST_ASSERT_FALSE(i2sSpeakerWriteAllowed());

  i2sReturnToSpeaker();
  TEST_ASSERT_EQUAL(I2sOwner::Speaker, i2sOwner());
  TEST_ASSERT_TRUE(i2sSpeakerWriteAllowed());
}

void test_play_abort_preempts_the_chunk() {
  playClearAbort();
  TEST_ASSERT_FALSE(playAbortRequested());
  playRequestAbort();
  TEST_ASSERT_TRUE(playAbortRequested());
  TEST_ASSERT_EQUAL(PlayWrite::Preempt, playWriteDecision());
  playClearAbort();
  TEST_ASSERT_EQUAL(PlayWrite::Write, playWriteDecision());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_speaker_begin_matches_boot);
  RUN_TEST(test_mic_lease_blocks_speaker_writes);
  RUN_TEST(test_failed_restore_blocks_speaker_writes);
  RUN_TEST(test_play_abort_preempts_the_chunk);
  return UNITY_END();
}
