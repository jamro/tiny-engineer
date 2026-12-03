#pragma once

#include <stddef.h>
#include <stdint.h>

#include "animation.h"

// One WebSocket /play clip. No sockets and no speaker driver: the sink
// records or performs the side effects. eventsHubPoll drains a short slice.

constexpr uint32_t kPlaySocketStallMs = 30000;
constexpr size_t kPlaySocketQueueSamples = 8192;

struct PlaySocketResult {
  // Valid until the next call on this session. Null when there is nothing to send.
  const char* status;
};

// Side effects of one clip. The native test uses a fake. The hub uses the device.
class PlaySocketSink {
public:
  virtual ~PlaySocketSink() = default;

  virtual bool buttonHeld() = 0;
  virtual bool tryAcquire() = 0;
  virtual void release() = 0;
  // Called after release() so capture can start once the lock is free.
  virtual void lockReleased() = 0;
  virtual bool acceptName(const char* name, AnimationId& out) = 0;
  virtual AnimationId currentPose() = 0;
  virtual void startPose(AnimationId id) = 0;
  virtual void restorePose(AnimationId previous) = 0;
  virtual bool preempted() = 0;
  virtual void motionBegin(uint32_t nowMs) = 0;
  virtual void motionFeed(const int16_t* samples, size_t count, uint32_t nowMs) = 0;
  virtual void motionEnd(uint32_t nowMs) = 0;
  virtual void writeSamples(const int16_t* samples, size_t count) = 0;
};

class PlaySocketSession {
public:
  explicit PlaySocketSession(PlaySocketSink& sink);

  PlaySocketResult text(const char* data, size_t length, uint32_t nowMs);
  PlaySocketResult binary(const uint8_t* data, size_t length, uint32_t nowMs);
  PlaySocketResult close(uint32_t nowMs);
  PlaySocketResult poll(uint32_t nowMs);
  // Plays up to maxSamples already queued. May finish the clip.
  PlaySocketResult drain(size_t maxSamples, uint32_t nowMs);

  bool active() const { return active_; }
  bool holding() const { return held_; }

private:
  PlaySocketSink& sink_;
  AnimationId animation_ = AnimationId::Talking;
  AnimationId previous_ = AnimationId::None;
  bool active_ = false;
  bool held_ = false;
  bool started_ = false;
  bool ending_ = false;
  uint32_t lastFrameMs_ = 0;
  uint32_t samplesPlayed_ = 0;
  size_t qHead_ = 0;
  size_t qCount_ = 0;
  int16_t queue_[kPlaySocketQueueSamples] = {};
  char statusBuf_[48] = {};

  PlaySocketResult none();
  PlaySocketResult status(const char* json);
  PlaySocketResult playedStatus();
  void finish(uint32_t nowMs);
  bool enqueue(const uint8_t* data, size_t samples);
  void clearQueue();
};
