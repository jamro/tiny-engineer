#include <Arduino.h>

#include <optional>

#include "animation.h"
#include "animation/play_cues.h"
#include "api/busy.h"
#include "audio/audio.h"
#include "audio/i2s_lease.h"
#include "audio/wav_parser.h"
#include "extensions/mic/mic.h"
#include "extensions/push_button/push_button.h"
#include "http/access.h"
#include "http/chunked_body.h"
#include "http/handlers.h"
#include "http/response.h"
#include "pins.h"
#include "robot_tick.h"
#include "settings/settings.h"
#include "serial_log.h"
#include "sleep.h"

namespace {

constexpr size_t kPlayPrefixLen = sizeof("/play/") - 1;
constexpr uint32_t kChunkedIdleMs = 30000;
constexpr size_t kChunkReadMax = 512;
// One eye redraw can take longer than a 256-sample batch (~12 ms). wavStreamUpdate
// writes ~70 ms before yielding so the I2S DMA does not underrun into silence.
constexpr size_t kSamplesPerTick = 1536;

// One POST /play request. loop() is blocked while the body streams, so the
// session runs tickRobot() between speaker writes.
class PlaySession : public WavStreamParser::Sink {
public:
  void begin(WebServer& server) {
    parser_.reset();
    started_ = false;
    sinceTick_ = 0;
    heldBusy_ = false;
    preempted_ = false;
    silent_ = false;
    stopClient_ = false;
    refusal_ = Refusal::check(server, Access::Configured);

    if (refusal_) {
      return;
    }

    // Failed means speakerI2sBegin lost the controller. Taking the busy lock
    // would still return 200: writes are dropped while the owner stays Failed.
    if (i2sOwner() == I2sOwner::Failed) {
      refusal_ = Refusal{503, "speaker failed"};
      return;
    }

    if (!apiBusyTryAcquire()) {
      refusal_ = Refusal{503, "busy"};
      return;
    }
    heldBusy_ = true;

    // "/play" or "/play/<name>"; pathArg() would assert on the route without a name.
    const String uri = server.uri();
    const char* name = uri.length() > kPlayPrefixLen ? uri.c_str() + kPlayPrefixLen : "talking";

    // Continuous animations and none play no sound of their own, so they cannot talk over the clip.
    if (!parseAnimationName(name, animation_) ||
        (animation_ != AnimationId::None && !animationIsContinuous(animation_))) {
      refusal_ = Refusal{400, "name must be talking, typing, reading, thinking, waiting or none"};
      releaseBusy_();
      return;
    }

    stopAllWavPlayback();
    // Shared with serial play: reset only once this session holds the busy lock.
    cues_.reset();
    parser_.emplace(SAMPLE_RATE, *this);
    serialLogPrintln("[play] start");
  }

  void feed(const uint8_t* bytes, size_t length) {
    if (parser_) {
      parser_->feed(bytes, length);
    }
  }

  void end() {
    if (preempted_ || playAbortRequested()) {
      endPreempted_();
      return;
    }

    if (!parser_) {
      releaseBusy_();
      return;
    }

    // A stall or a bad body already set refusal_. finish() would flush a
    // partial batch through onPcm and start the animation before the 400.
    if (!refusal_) {
      parser_->finish();
      // The last batch is delivered inside finish(). A press there sets
      // preempted_ after the check above, and must still answer 409.
      if (preempted_ || playAbortRequested()) {
        endPreempted_();
        return;
      }
      serialLogPrint("[play] end ms=");
      serialLogPrintln(playedMs());
    }

    if (started_) {
      cues_.end(millis());
      setAnimationImmediately(animationIsContinuous(previous_) ? previous_ : AnimationId::None);
    }
    releaseBusy_();
  }

  bool refused() const {
    return refusal_.has_value();
  }

  bool stopClient() const {
    return stopClient_;
  }

  void setStopClient(bool stop) {
    stopClient_ = stop;
  }

  void failBody(int code, const char* message) {
    if (!refusal_) {
      refusal_ = Refusal{code, message};
    }
  }

  void markDisconnected() {
    if (!preempted_ && !playAbortRequested()) {
      silent_ = true;
    }
  }

  void readChunked(NetworkClient& client);

  void respond(WebServer& server) {
    if (silent_) {
      return;
    }

    if (refusal_) {
      refusal_->send(server);
      return;
    }

    if (cues_.failed()) {
      sendError(server, 400, cues_.error());
      return;
    }

    if (!parser_ || parser_->failed()) {
      if (parser_) {
        sendError(server, 415, parser_->error());
      }
      return;
    }

    JsonDocument body;
    body["ok"] = true;
    body["played_ms"] = playedMs();
    sendJson(server, 200, body);
  }

  void onChunkBegin(uint32_t size) override { cues_.onChunkBegin(size); }
  void onChunkData(const uint8_t* bytes, size_t length) override { cues_.onChunkData(bytes, length); }
  void onChunkEnd() override { cues_.onChunkEnd(); }

  void onPcm(const int16_t* samples, size_t count) override {
    if (preempted_) {
      // The upload still feeds PCM until Content-Length ends. Drain capture
      // here so a release is seen and the ring is not overwritten.
      micPoll();
      return;
    }
    micPoll();
    if (playWriteDecision() == PlayWrite::Preempt) {
      preempted_ = true;
      releaseBusy_();
      micPoll();
      return;
    }

    // A bad cue list rejects the clip: no sound, no motion.
    if (cues_.failed()) {
      return;
    }

    const uint32_t now = millis();

    if (!started_) {
      // The format is known good by now, so the robot only moves for clips it can play.
      started_ = true;
      previous_ = getAnimation();
      setAnimationImmediately(animation_);
      cues_.start(now);
    }

    // samplesDelivered() already counts this batch.
    cues_.beforeBatch(samples, count, parser_->samplesDelivered(), SAMPLE_RATE, now);

    writeMonoToSpeaker(samples, count);
    noteActivity(now);
    pushButtonPoll();
    sinceTick_ += count;
    if (sinceTick_ < kSamplesPerTick) {
      return;
    }
    sinceTick_ = 0;
    tickRobot();
  }

private:
  std::optional<WavStreamParser> parser_;
  PlayCues cues_;
  AnimationId animation_ = AnimationId::Talking;
  AnimationId previous_ = AnimationId::None;
  bool started_ = false;
  size_t sinceTick_ = 0;
  bool heldBusy_ = false;
  bool preempted_ = false;
  bool silent_ = false;
  bool stopClient_ = false;
  std::optional<Refusal> refusal_;

  void releaseBusy_() {
    if (heldBusy_) {
      apiBusyRelease();
      heldBusy_ = false;
    }
  }

  void endPreempted_() {
    if (started_) {
      cues_.end(millis());
      setAnimationImmediately(animationIsContinuous(previous_) ? previous_ : AnimationId::None);
    }
    parser_.reset();
    refusal_ = Refusal{409, "preempted"};
    releaseBusy_();
    micPoll();
    playClearAbort();
  }

  uint32_t playedMs() const {
    return static_cast<uint32_t>(parser_->samplesDelivered() * 1000ULL / SAMPLE_RATE);
  }
};

void onChunkPayload(const uint8_t* data, size_t length, void* user) {
  static_cast<PlaySession*>(user)->feed(data, length);
}

void PlaySession::readChunked(NetworkClient& client) {
  // recv on this core is non-blocking, so the idle gap is measured here.
  // setTimeout keeps a later readBytes on this same client from using the 5 s default.
  stopClient_ = true;
  client.setTimeout(kChunkedIdleMs);
  ChunkedBodyReader reader;
  uint8_t buf[kChunkReadMax];
  uint32_t idleStart = millis();

  while (!preempted_ && !playAbortRequested() && !(parser_ && parser_->failed()) && !cues_.failed()) {
    const size_t room = reader.payloadRemaining();
    const int avail = client.available();
    if (avail <= 0) {
      micPoll();
      pushButtonPoll();
      tickRobot();
      if (preempted_ || playAbortRequested()) {
        break;
      }
      if (!client.connected()) {
        markDisconnected();
        break;
      }
      if (millis() - idleStart >= kChunkedIdleMs) {
        failBody(400, "stream stalled");
        break;
      }
      delay(1);
      continue;
    }

    // Size lines and trailers never reach onPcm. Poll every read so a press
    // during a skipped metadata chunk is not stuck until that chunk ends.
    micPoll();
    pushButtonPoll();
    if (room == 0) {
      tickRobot();
      if (preempted_ || playAbortRequested()) {
        break;
      }
    }

    size_t want = static_cast<size_t>(avail);
    if (room > 0) {
      if (want > room) {
        want = room;
      }
    } else {
      want = 1;
    }
    if (want > kChunkReadMax) {
      want = kChunkReadMax;
    }

    const int n = client.read(buf, want);
    if (n <= 0) {
      if (!client.connected()) {
        markDisconnected();
      } else {
        failBody(400, "stream stalled");
      }
      break;
    }
    idleStart = millis();

    const ChunkedFeedResult result = reader.feed(buf, static_cast<size_t>(n), onChunkPayload, this);
    if (result.status == ChunkedStatus::Error) {
      failBody(400, "bad chunked body");
      break;
    }
    if (result.status == ChunkedStatus::Ended) {
      stopClient_ = false;
      break;
    }
  }
}

PlaySession g_session;

}  // namespace

void handlePlayBody(WebServer& server) {
  HTTPRaw& raw = server.raw();

  switch (raw.status) {
    case RAW_START: {
      g_session.begin(server);
      // Keep the String alive: header() returns a temporary.
      String encoding;
      const char* encodingText = nullptr;
      if (server.hasHeader("Transfer-Encoding")) {
        encoding = server.header("Transfer-Encoding");
        encodingText = encoding.c_str();
      }
      switch (classifyPlayBody(server.hasHeader("Content-Length"), encodingText)) {
        case PlayBodyKind::Raw:
          break;
        case PlayBodyKind::BadEncoding:
          g_session.failBody(400, "bad chunked body");
          g_session.setStopClient(true);
          break;
        case PlayBodyKind::Chunked:
          // The library reads only Content-Length bytes, which is 0 here.
          // The body is still on the socket, so this handler drains it.
          if (g_session.refused()) {
            g_session.setStopClient(true);
          } else {
            g_session.readChunked(server.client());
          }
          break;
      }
      break;
    }
    case RAW_WRITE:
      g_session.feed(raw.buf, raw.currentSize);
      break;
    case RAW_END:
    case RAW_ABORTED:
      g_session.end();
      break;
  }

  pushButtonPoll();
}

void handlePlayDone(WebServer& server) {
  g_session.respond(server);
  if (g_session.stopClient()) {
    server.client().stop();
  }
}
