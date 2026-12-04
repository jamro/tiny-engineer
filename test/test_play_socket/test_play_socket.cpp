#include <unity.h>

#include <cstring>
#include <vector>

#include "audio/play_socket.h"
#include "pins.h"

namespace {

struct FakeSink : PlaySocketSink {
  bool held = false;
  bool button = false;
  bool lockTaken = false;
  bool preempt = false;
  int acquires = 0;
  int releases = 0;
  int poseStarts = 0;
  int restores = 0;
  int motionBegins = 0;
  int motionFeeds = 0;
  int motionEnds = 0;
  AnimationId startedPose = AnimationId::None;
  AnimationId restoredPose = AnimationId::None;
  AnimationId current = AnimationId::Waiting;
  std::vector<int16_t> samples;

  bool buttonHeld() override { return button; }

  bool tryAcquire() override {
    if (held || lockTaken) {
      return false;
    }
    held = true;
    acquires++;
    return true;
  }

  void release() override {
    held = false;
    releases++;
  }

  void lockReleased() override {}

  bool acceptName(const char* name, AnimationId& out) override {
    if (std::strcmp(name, "talking") == 0) {
      out = AnimationId::Talking;
      return true;
    }
    if (std::strcmp(name, "typing") == 0) {
      out = AnimationId::Typing;
      return true;
    }
    if (std::strcmp(name, "reading") == 0) {
      out = AnimationId::Reading;
      return true;
    }
    if (std::strcmp(name, "thinking") == 0) {
      out = AnimationId::Thinking;
      return true;
    }
    if (std::strcmp(name, "waiting") == 0) {
      out = AnimationId::Waiting;
      return true;
    }
    if (std::strcmp(name, "none") == 0) {
      out = AnimationId::None;
      return true;
    }
    return false;
  }

  AnimationId currentPose() override { return current; }

  void startPose(AnimationId id) override {
    poseStarts++;
    startedPose = id;
  }

  void restorePose(AnimationId previous) override {
    restores++;
    restoredPose = previous;
  }

  bool preempted() override { return preempt; }

  void motionBegin(uint32_t) override { motionBegins++; }

  void motionFeed(const int16_t* pcm, size_t count, uint32_t) override {
    motionFeeds++;
    samples.insert(samples.end(), pcm, pcm + count);
  }

  void motionEnd(uint32_t) override { motionEnds++; }

  void writeSamples(const int16_t* pcm, size_t count) override {
    if (startedPose != AnimationId::Talking) {
      samples.insert(samples.end(), pcm, pcm + count);
    }
  }
};

void putSample(std::vector<uint8_t>& bytes, int16_t sample) {
  bytes.push_back(static_cast<uint8_t>(sample & 0xFF));
  bytes.push_back(static_cast<uint8_t>((static_cast<uint16_t>(sample) >> 8) & 0xFF));
}

}  // namespace

void test_default_name_plays_two_samples() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 0).status);
  uint8_t frame[4];
  frame[0] = 1;
  frame[1] = 0;
  frame[2] = 0xFF;
  frame[3] = 0xFF;
  TEST_ASSERT_NULL(session.binary(frame, 4, 10).status);
  TEST_ASSERT_EQUAL(0, sink.poseStarts);
  TEST_ASSERT_NULL(session.drain(512, 10).status);
  TEST_ASSERT_EQUAL(1, sink.poseStarts);
  TEST_ASSERT_EQUAL(AnimationId::Talking, sink.startedPose);
  TEST_ASSERT_EQUAL(1, sink.motionBegins);
  TEST_ASSERT_EQUAL_UINT(2, sink.samples.size());
  TEST_ASSERT_EQUAL_INT16(1, sink.samples[0]);
  TEST_ASSERT_EQUAL_INT16(-1, sink.samples[1]);
}

void test_unknown_name_and_owned_sound_write_nothing() {
  FakeSink sink;
  PlaySocketSession session(sink);
  const char* dance = "{\"name\":\"dance\"}";
  PlaySocketResult denied = session.text(dance, std::strlen(dance), 0);
  TEST_ASSERT_EQUAL_STRING(
      "{\"ok\":false,\"error\":\"name must be talking, typing, reading, thinking, waiting or none\"}",
      denied.status);
  TEST_ASSERT_EQUAL(0, sink.acquires);
  TEST_ASSERT_EQUAL(0, sink.poseStarts);

  const char* ring = "{\"name\":\"ring\"}";
  denied = session.text(ring, std::strlen(ring), 0);
  TEST_ASSERT_EQUAL_STRING(
      "{\"ok\":false,\"error\":\"name must be talking, typing, reading, thinking, waiting or none\"}",
      denied.status);
  TEST_ASSERT_EQUAL(0, sink.samples.size());
}

void test_binary_before_a_name_is_ignored() {
  FakeSink sink;
  PlaySocketSession session(sink);
  uint8_t frame[2] = {1, 0};
  TEST_ASSERT_NULL(session.binary(frame, 2, 0).status);
  TEST_ASSERT_NULL(session.drain(512, 0).status);
  TEST_ASSERT_EQUAL(0, sink.poseStarts);
  TEST_ASSERT_EQUAL(0, sink.samples.size());
  TEST_ASSERT_FALSE(session.active());
}

void test_odd_length_stops_and_releases() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 0).status);
  uint8_t odd[1] = {1};
  PlaySocketResult result = session.binary(odd, 1, 5);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":false,\"error\":\"bad audio\"}", result.status);
  TEST_ASSERT_FALSE(session.holding());
  TEST_ASSERT_EQUAL(1, sink.releases);
  TEST_ASSERT_EQUAL(0, sink.samples.size());
  TEST_ASSERT_EQUAL(0, sink.poseStarts);
}

void test_clean_end_reports_played_ms_and_restores() {
  FakeSink sink;
  PlaySocketSession session(sink);
  const char* name = "{\"name\":\"none\"}";
  TEST_ASSERT_NULL(session.text(name, std::strlen(name), 0).status);
  std::vector<uint8_t> frame;
  frame.reserve(2205 * 2);
  for (int i = 0; i < 2205; i++) {
    putSample(frame, 7);
  }
  TEST_ASSERT_NULL(session.binary(frame.data(), frame.size(), 10).status);
  TEST_ASSERT_NULL(session.drain(frame.size() / 2, 10).status);
  TEST_ASSERT_EQUAL(AnimationId::None, sink.startedPose);
  TEST_ASSERT_EQUAL(0, sink.motionFeeds);
  const char* end = "{\"end\":true}";
  PlaySocketResult result = session.text(end, std::strlen(end), 20);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":true,\"played_ms\":100}", result.status);
  TEST_ASSERT_FALSE(session.holding());
  TEST_ASSERT_EQUAL(1, sink.restores);
  TEST_ASSERT_EQUAL(AnimationId::Waiting, sink.restoredPose);
  TEST_ASSERT_EQUAL(0, sink.motionEnds);
}

void test_second_clip_on_the_same_session() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 0).status);
  uint8_t frame[2] = {2, 0};
  TEST_ASSERT_NULL(session.binary(frame, 2, 1).status);
  TEST_ASSERT_NULL(session.drain(512, 1).status);
  const char* end = "{\"end\":true}";
  TEST_ASSERT_NOT_NULL(session.text(end, std::strlen(end), 2).status);
  TEST_ASSERT_NULL(session.text("{}", 2, 3).status);
  TEST_ASSERT_EQUAL(2, sink.acquires);
  TEST_ASSERT_TRUE(session.holding());
  uint8_t again[2] = {3, 0};
  TEST_ASSERT_NULL(session.binary(again, 2, 4).status);
  TEST_ASSERT_NULL(session.drain(512, 4).status);
  TEST_ASSERT_EQUAL_INT16(3, sink.samples.back());
}

void test_busy_while_the_lock_is_held() {
  FakeSink sink;
  sink.lockTaken = true;
  PlaySocketSession session(sink);
  PlaySocketResult result = session.text("{}", 2, 0);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":false,\"error\":\"busy\"}", result.status);
  TEST_ASSERT_EQUAL(0, sink.acquires);
  TEST_ASSERT_FALSE(session.active());
}

void test_busy_while_the_button_is_held() {
  FakeSink sink;
  sink.button = true;
  PlaySocketSession session(sink);
  PlaySocketResult result = session.text("{}", 2, 0);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":false,\"error\":\"busy\"}", result.status);
  TEST_ASSERT_EQUAL(0, sink.acquires);
  TEST_ASSERT_EQUAL(0, sink.samples.size());
}

void test_preempt_stops_before_the_next_slice() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 0).status);
  uint8_t frame[4] = {1, 0, 2, 0};
  TEST_ASSERT_NULL(session.binary(frame, 4, 1).status);
  TEST_ASSERT_NULL(session.drain(1, 1).status);
  TEST_ASSERT_EQUAL_UINT(1, sink.samples.size());
  sink.preempt = true;
  PlaySocketResult result = session.drain(1, 2);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":false,\"error\":\"preempted\"}", result.status);
  TEST_ASSERT_EQUAL_UINT(1, sink.samples.size());
  TEST_ASSERT_FALSE(session.holding());
  TEST_ASSERT_EQUAL(1, sink.restores);
  TEST_ASSERT_EQUAL(1, sink.motionEnds);
}

void test_end_on_an_empty_queue_reports_preempt_when_abort_is_pending() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 0).status);
  uint8_t frame[2] = {1, 0};
  TEST_ASSERT_NULL(session.binary(frame, 2, 1).status);
  TEST_ASSERT_NULL(session.drain(512, 1).status);
  TEST_ASSERT_EQUAL_UINT(1, sink.samples.size());
  sink.preempt = true;
  const char* end = "{\"end\":true}";
  PlaySocketResult result = session.text(end, std::strlen(end), 2);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":false,\"error\":\"preempted\"}", result.status);
  TEST_ASSERT_FALSE(session.holding());
  TEST_ASSERT_FALSE(session.active());
  TEST_ASSERT_EQUAL(1, sink.restores);
  TEST_ASSERT_EQUAL(1, sink.motionEnds);
}

void test_stall_without_sleeping() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 1000).status);
  TEST_ASSERT_NULL(session.poll(1000 + kPlaySocketStallMs - 1).status);
  TEST_ASSERT_TRUE(session.holding());
  PlaySocketResult result = session.poll(1000 + kPlaySocketStallMs);
  TEST_ASSERT_EQUAL_STRING("{\"ok\":false,\"error\":\"stream stalled\"}", result.status);
  TEST_ASSERT_FALSE(session.holding());
  TEST_ASSERT_EQUAL(0, sink.poseStarts);
}

void test_drop_releases_without_a_status() {
  FakeSink sink;
  PlaySocketSession session(sink);
  TEST_ASSERT_NULL(session.text("{}", 2, 0).status);
  uint8_t frame[2] = {1, 0};
  TEST_ASSERT_NULL(session.binary(frame, 2, 1).status);
  TEST_ASSERT_NULL(session.drain(512, 1).status);
  TEST_ASSERT_NULL(session.close(2).status);
  TEST_ASSERT_FALSE(session.holding());
  TEST_ASSERT_FALSE(session.active());
  TEST_ASSERT_EQUAL(1, sink.restores);
  uint8_t later[2] = {9, 0};
  TEST_ASSERT_NULL(session.binary(later, 2, 3).status);
  TEST_ASSERT_NULL(session.drain(512, 3).status);
  TEST_ASSERT_EQUAL_INT16(1, sink.samples.back());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_default_name_plays_two_samples);
  RUN_TEST(test_unknown_name_and_owned_sound_write_nothing);
  RUN_TEST(test_binary_before_a_name_is_ignored);
  RUN_TEST(test_odd_length_stops_and_releases);
  RUN_TEST(test_clean_end_reports_played_ms_and_restores);
  RUN_TEST(test_second_clip_on_the_same_session);
  RUN_TEST(test_busy_while_the_lock_is_held);
  RUN_TEST(test_busy_while_the_button_is_held);
  RUN_TEST(test_preempt_stops_before_the_next_slice);
  RUN_TEST(test_end_on_an_empty_queue_reports_preempt_when_abort_is_pending);
  RUN_TEST(test_stall_without_sleeping);
  RUN_TEST(test_drop_releases_without_a_status);
  return UNITY_END();
}
