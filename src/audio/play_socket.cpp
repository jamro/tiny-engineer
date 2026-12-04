#include "audio/play_socket.h"

#include <stdio.h>
#include <string.h>

#include "pins.h"

namespace {

constexpr const char* kBusy = "{\"ok\":false,\"error\":\"busy\"}";
constexpr const char* kPreempted = "{\"ok\":false,\"error\":\"preempted\"}";
constexpr const char* kBadAudio = "{\"ok\":false,\"error\":\"bad audio\"}";
constexpr const char* kStalled = "{\"ok\":false,\"error\":\"stream stalled\"}";
constexpr const char* kNameError =
    "{\"ok\":false,\"error\":\"name must be talking, typing, reading, thinking, waiting or none\"}";

constexpr size_t kSliceSamples = 256;

bool isSpace(char c) {
  return c == ' ' || c == '\t' || c == '\n' || c == '\r';
}

void skipSpace(const char* data, size_t length, size_t& i) {
  while (i < length && isSpace(data[i])) {
    i++;
  }
}

bool parseString(const char* data, size_t length, size_t& i, char* out, size_t outLen) {
  if (i >= length || data[i] != '"') {
    return false;
  }
  i++;
  size_t n = 0;
  while (i < length && data[i] != '"') {
    if (data[i] == '\\' || n + 1 >= outLen) {
      return false;
    }
    out[n++] = data[i++];
  }
  if (i >= length || data[i] != '"') {
    return false;
  }
  i++;
  out[n] = '\0';
  return true;
}

bool skipString(const char* data, size_t length, size_t& i) {
  if (i >= length || data[i] != '"') {
    return false;
  }
  i++;
  while (i < length && data[i] != '"') {
    if (data[i] == '\\') {
      return false;
    }
    i++;
  }
  if (i >= length || data[i] != '"') {
    return false;
  }
  i++;
  return true;
}

bool skipValue(const char* data, size_t length, size_t& i) {
  if (i >= length) {
    return false;
  }
  if (data[i] == '"') {
    return skipString(data, length, i);
  }
  if (i + 4 <= length && strncmp(data + i, "true", 4) == 0) {
    i += 4;
    return true;
  }
  if (i + 5 <= length && strncmp(data + i, "false", 5) == 0) {
    i += 5;
    return true;
  }
  if (i + 4 <= length && strncmp(data + i, "null", 4) == 0) {
    i += 4;
    return true;
  }
  if (data[i] == '-' || (data[i] >= '0' && data[i] <= '9')) {
    if (data[i] == '-') {
      i++;
    }
    if (i >= length || data[i] < '0' || data[i] > '9') {
      return false;
    }
    while (i < length && data[i] >= '0' && data[i] <= '9') {
      i++;
    }
    return true;
  }
  return false;
}

// A small object: {"name":"..."} and/or {"end":true}. Anything else fails.
bool parseText(const char* data, size_t length, bool& isEnd, bool& hasName, char* name, size_t nameLen) {
  size_t i = 0;
  skipSpace(data, length, i);
  if (i >= length || data[i] != '{') {
    return false;
  }
  i++;
  isEnd = false;
  hasName = false;
  name[0] = '\0';
  bool any = false;

  while (true) {
    skipSpace(data, length, i);
    if (i < length && data[i] == '}') {
      i++;
      skipSpace(data, length, i);
      return i == length;
    }
    if (any) {
      if (i >= length || data[i] != ',') {
        return false;
      }
      i++;
      skipSpace(data, length, i);
    }
    any = true;

    char key[8];
    if (!parseString(data, length, i, key, sizeof(key))) {
      return false;
    }
    skipSpace(data, length, i);
    if (i >= length || data[i] != ':') {
      return false;
    }
    i++;
    skipSpace(data, length, i);

    if (strcmp(key, "end") == 0) {
      if (i + 4 <= length && strncmp(data + i, "true", 4) == 0) {
        i += 4;
        isEnd = true;
      } else if (!skipValue(data, length, i)) {
        return false;
      }
    } else if (strcmp(key, "name") == 0) {
      if (i < length && data[i] == '"') {
        if (!parseString(data, length, i, name, nameLen)) {
          return false;
        }
        hasName = true;
      } else if (!skipValue(data, length, i)) {
        return false;
      }
    } else if (!skipValue(data, length, i)) {
      return false;
    }
  }
}

}  // namespace

PlaySocketSession::PlaySocketSession(PlaySocketSink& sink) : sink_(sink) {}

PlaySocketResult PlaySocketSession::none() {
  return PlaySocketResult{nullptr};
}

PlaySocketResult PlaySocketSession::status(const char* json) {
  return PlaySocketResult{json};
}

PlaySocketResult PlaySocketSession::playedStatus() {
  const uint32_t ms = static_cast<uint32_t>(samplesPlayed_ * 1000ULL / SAMPLE_RATE);
  snprintf(statusBuf_, sizeof(statusBuf_), "{\"ok\":true,\"played_ms\":%u}", ms);
  return status(statusBuf_);
}

void PlaySocketSession::clearQueue() {
  qHead_ = 0;
  qCount_ = 0;
}

void PlaySocketSession::finish(uint32_t nowMs) {
  if (started_) {
    if (animation_ == AnimationId::Talking) {
      sink_.motionEnd(nowMs);
    }
    sink_.restorePose(previous_);
    started_ = false;
  }
  active_ = false;
  ending_ = false;
  clearQueue();
  if (held_) {
    sink_.release();
    held_ = false;
    sink_.lockReleased();
  }
}

bool PlaySocketSession::enqueue(const uint8_t* data, size_t samples) {
  if (qCount_ + samples > kPlaySocketQueueSamples) {
    return false;
  }
  for (size_t n = 0; n < samples; n++) {
    const size_t i = n * 2;
    const int16_t sample = static_cast<int16_t>(
        static_cast<uint16_t>(data[i]) | (static_cast<uint16_t>(data[i + 1]) << 8));
    const size_t at = (qHead_ + qCount_) % kPlaySocketQueueSamples;
    queue_[at] = sample;
    qCount_++;
  }
  return true;
}

PlaySocketResult PlaySocketSession::text(const char* data, size_t length, uint32_t nowMs) {
  bool isEnd = false;
  bool hasName = false;
  char name[16];
  const bool parsed = data != nullptr && parseText(data, length, isEnd, hasName, name, sizeof(name));

  if (active_) {
    if (!parsed || !isEnd) {
      return none();
    }
    ending_ = true;
    lastFrameMs_ = nowMs;
    if (qCount_ == 0) {
      // drain() never sees this clip. An abort already requested must not
      // become a successful end; finish() clears that flag.
      if (sink_.preempted()) {
        finish(nowMs);
        return status(kPreempted);
      }
      const PlaySocketResult result = playedStatus();
      finish(nowMs);
      return result;
    }
    return none();
  }

  if (!parsed || isEnd) {
    if (!parsed) {
      return status(kNameError);
    }
    return none();
  }

  const char* poseName = hasName ? name : "talking";
  AnimationId pose = AnimationId::Talking;
  if (!sink_.acceptName(poseName, pose)) {
    return status(kNameError);
  }
  if (sink_.buttonHeld() || !sink_.tryAcquire()) {
    return status(kBusy);
  }

  held_ = true;
  active_ = true;
  ending_ = false;
  started_ = false;
  animation_ = pose;
  samplesPlayed_ = 0;
  lastFrameMs_ = nowMs;
  clearQueue();
  return none();
}

PlaySocketResult PlaySocketSession::binary(const uint8_t* data, size_t length, uint32_t nowMs) {
  if (!active_ || ending_) {
    return none();
  }
  if (data == nullptr || (length % 2) != 0) {
    finish(nowMs);
    return status(kBadAudio);
  }
  if (!enqueue(data, length / 2)) {
    finish(nowMs);
    return status(kBadAudio);
  }
  lastFrameMs_ = nowMs;
  return none();
}

PlaySocketResult PlaySocketSession::close(uint32_t nowMs) {
  if (active_ || held_) {
    finish(nowMs);
  }
  return none();
}

PlaySocketResult PlaySocketSession::poll(uint32_t nowMs) {
  if (!active_ || ending_) {
    return none();
  }
  if ((nowMs - lastFrameMs_) < kPlaySocketStallMs) {
    return none();
  }
  finish(nowMs);
  return status(kStalled);
}

PlaySocketResult PlaySocketSession::drain(size_t maxSamples, uint32_t nowMs) {
  size_t played = 0;
  while (active_ && played < maxSamples && qCount_ > 0) {
    if (sink_.preempted()) {
      finish(nowMs);
      return status(kPreempted);
    }

    int16_t slice[kSliceSamples];
    size_t n = qCount_;
    if (n > kSliceSamples) {
      n = kSliceSamples;
    }
    if (n > maxSamples - played) {
      n = maxSamples - played;
    }
    for (size_t i = 0; i < n; i++) {
      slice[i] = queue_[qHead_];
      qHead_ = (qHead_ + 1) % kPlaySocketQueueSamples;
      qCount_--;
    }

    if (!started_) {
      previous_ = sink_.currentPose();
      sink_.startPose(animation_);
      if (animation_ == AnimationId::Talking) {
        sink_.motionBegin(nowMs);
      }
      started_ = true;
    }
    if (animation_ == AnimationId::Talking) {
      sink_.motionFeed(slice, n, nowMs);
    }
    sink_.writeSamples(slice, n);
    samplesPlayed_ += static_cast<uint32_t>(n);
    played += n;
  }

  if (active_ && sink_.preempted()) {
    finish(nowMs);
    return status(kPreempted);
  }
  if (active_ && ending_ && qCount_ == 0) {
    const PlaySocketResult result = playedStatus();
    finish(nowMs);
    return result;
  }
  return none();
}
