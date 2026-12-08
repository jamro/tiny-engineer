#include "serial/play.h"

#include <Arduino.h>
#include <optional>

#include "animation.h"
#include "animation/play_cues.h"
#include "api/busy.h"
#include "audio/audio.h"
#include "audio/i2s_lease.h"
#include "audio/wav_parser.h"
#include "extensions/mic/mic.h"
#include "pins.h"
#include "robot_tick.h"
#include "serial_log.h"
#include "sleep.h"

namespace {

// Matches HTTP play: ~70 ms of PCM before an eye redraw, so I2S does not underrun.
constexpr size_t kSamplesPerTick = 1536;

class SerialPlaySession : public WavStreamParser::Sink {
public:
  bool begin(const char* name, const char*& error) {
    if (active_) {
      error = "busy";
      return false;
    }
    // Same refusal as POST /play: do not take the busy lock when the speaker
    // driver failed to come back. Writes would be dropped and play_end would
    // still report success.
    if (i2sOwner() == I2sOwner::Failed) {
      error = "speaker failed";
      return false;
    }
    if (!apiBusyTryAcquire()) {
      error = "busy";
      return false;
    }
    heldBusy_ = true;

    if (name == nullptr) {
      name = "talking";
    }
    if (!parseAnimationName(name, animation_) ||
        (animation_ != AnimationId::None && !animationIsContinuous(animation_))) {
      error = "name must be talking, typing, reading, thinking, waiting or none";
      release_();
      return false;
    }

    stopAllWavPlayback();
    cues_.reset();
    parser_.emplace(SAMPLE_RATE, *this);
    streamId_ = nextStreamId_++;
    if (nextStreamId_ == 0) {
      nextStreamId_ = 1;
    }
    // One credit window: host waits for a credit grant before the next chunk.
    credits_ = static_cast<uint16_t>(kSerialPlayCreditChunk);
    started_ = false;
    sinceTick_ = 0;
    active_ = true;
    failed_ = false;
    serialLogPrintln("[play] serial start");
    return true;
  }

  bool feed(
    uint8_t streamId,
    const uint8_t* data,
    size_t length,
    uint16_t& creditsOut,
    const char*& error
  ) {
    if (!active_ || streamId != streamId_ || !parser_) {
      error = "no play session";
      return false;
    }
    if (length == 0 || length > credits_) {
      error = "over credits";
      creditsOut = 0;
      abort_();
      return false;
    }
    credits_ = 0;
    parser_->feed(data, length);
    if (playAbortRequested()) {
      error = "preempted";
      creditsOut = 0;
      abort_();
      micPoll();
      playClearAbort();
      return false;
    }
    if (cues_.failed()) {
      error = cues_.error();
      creditsOut = 0;
      abort_();
      return false;
    }
    if (parser_->failed()) {
      error = parser_->error() != nullptr ? parser_->error() : "wav parse failed";
      creditsOut = 0;
      abort_();
      return false;
    }
    // writeMonoToSpeaker blocks inside onPcm, so the chunk is drained before we grant again.
    credits_ = static_cast<uint16_t>(kSerialPlayCreditChunk);
    creditsOut = credits_;
    return true;
  }

  bool end(uint8_t streamId, uint32_t& playedMs, const char*& error) {
    if (!active_ || streamId != streamId_) {
      error = "no play session";
      return false;
    }
    if (parser_) {
      parser_->finish();
      if (cues_.failed()) {
        error = cues_.error();
        failed_ = true;
      } else if (parser_->failed()) {
        error = parser_->error();
        failed_ = true;
      } else {
        playedMs = static_cast<uint32_t>(parser_->samplesDelivered() * 1000ULL / SAMPLE_RATE);
      }
    }
    serialLogPrint("[play] serial end ms=");
    serialLogPrintln(playedMs);

    restoreAnimIfStarted_();
    release_();
    if (failed_) {
      return false;
    }
    return true;
  }

  uint8_t streamId() const { return streamId_; }
  uint16_t credits() const { return credits_; }
  bool active() const { return active_; }

  void onChunkBegin(uint32_t size) override { cues_.onChunkBegin(size); }
  void onChunkData(const uint8_t* bytes, size_t length) override { cues_.onChunkData(bytes, length); }
  void onChunkEnd() override { cues_.onChunkEnd(); }

  void onPcm(const int16_t* samples, size_t count) override {
    micPoll();
    if (playWriteDecision() == PlayWrite::Preempt) {
      return;
    }
    // A bad cue list rejects the clip: no sound, no motion.
    if (cues_.failed()) {
      return;
    }
    const uint32_t now = millis();
    if (!started_) {
      started_ = true;
      previous_ = getAnimation();
      setAnimationImmediately(animation_);
      cues_.start(now);
    }
    // samplesDelivered() already counts this batch.
    cues_.beforeBatch(samples, count, parser_->samplesDelivered(), SAMPLE_RATE, now);
    writeMonoToSpeaker(samples, count);
    noteActivity(now);
    // Same cushion as HTTP play: an eye redraw between every parser batch underruns I2S.
    sinceTick_ += count;
    if (sinceTick_ < kSamplesPerTick) {
      return;
    }
    sinceTick_ = 0;
    tickRobot();
  }

private:
  void restoreAnimIfStarted_() {
    if (!started_) {
      return;
    }
    cues_.end(millis());
    setAnimationImmediately(animationIsContinuous(previous_) ? previous_ : AnimationId::None);
    started_ = false;
  }

  // End session after a rejected DATA chunk: free busy so later play is not stuck at 503.
  void abort_() {
    restoreAnimIfStarted_();
    release_();
  }

  void release_() {
    parser_.reset();
    active_ = false;
    if (heldBusy_) {
      apiBusyRelease();
      heldBusy_ = false;
    }
  }

  std::optional<WavStreamParser> parser_;
  PlayCues cues_;
  AnimationId animation_ = AnimationId::Talking;
  AnimationId previous_ = AnimationId::None;
  uint8_t streamId_ = 0;
  uint16_t credits_ = 0;
  bool started_ = false;
  size_t sinceTick_ = 0;
  bool active_ = false;
  bool heldBusy_ = false;
  bool failed_ = false;
  const char* error_ = nullptr;
  uint8_t nextStreamId_ = 1;
};

SerialPlaySession g_play;

}  // namespace

bool serialPlayBegin(const char* animName, uint8_t& streamId, uint16_t& credits, const char*& error) {
  if (!g_play.begin(animName, error)) {
    return false;
  }
  streamId = g_play.streamId();
  credits = g_play.credits();
  return true;
}

bool serialPlayFeed(
  uint8_t streamId,
  const uint8_t* data,
  size_t length,
  uint16_t& creditsOut,
  const char*& error
) {
  return g_play.feed(streamId, data, length, creditsOut, error);
}

bool serialPlayEnd(uint8_t streamId, uint32_t& playedMs, const char*& error) {
  playedMs = 0;
  return g_play.end(streamId, playedMs, error);
}

bool serialPlayActive() {
  return g_play.active();
}
