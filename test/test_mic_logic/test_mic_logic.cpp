#include <unity.h>

#include "extensions/mic/logic.h"

void test_press_and_release() {
  MicButtonLogic logic;
  logic.apply(true, true, 0);
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(false, 0));
  TEST_ASSERT_EQUAL(MicEdge::Down, logic.poll(false, kMicDebounceUs));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(true, kMicDebounceUs));
  TEST_ASSERT_EQUAL(MicEdge::Up, logic.poll(true, kMicDebounceUs * 2));
}

void test_bounce_is_one_edge() {
  MicButtonLogic logic;
  logic.apply(true, true, 0);
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(false, 0));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(true, 1000));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(false, 2000));
  TEST_ASSERT_EQUAL(MicEdge::Down, logic.poll(false, 2000 + kMicDebounceUs));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(false, 2000 + kMicDebounceUs * 2));
}

void test_enable_while_held_waits_for_a_new_press() {
  MicButtonLogic logic;
  logic.apply(true, false, 0);
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(false, kMicDebounceUs));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(true, kMicDebounceUs));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(true, kMicDebounceUs * 2));
  TEST_ASSERT_EQUAL(MicEdge::None, logic.poll(false, kMicDebounceUs * 2));
  TEST_ASSERT_EQUAL(MicEdge::Down, logic.poll(false, kMicDebounceUs * 3));
}

void test_chunk_size_and_short_tail() {
  MicChunker chunker;
  chunker.reset();
  int16_t samples[kMicChunkSamples + 10];
  for (size_t i = 0; i < sizeof(samples) / sizeof(samples[0]); i++) {
    samples[i] = static_cast<int16_t>(i);
  }

  MicChunk out[2];
  TEST_ASSERT_EQUAL_UINT(1, chunker.push(samples, kMicChunkSamples, out, 2));
  TEST_ASSERT_EQUAL_UINT16(0, out[0].seq);
  TEST_ASSERT_EQUAL_UINT16(kMicChunkSamples, out[0].count);

  TEST_ASSERT_EQUAL_UINT(0, chunker.push(samples + kMicChunkSamples, 10, out, 2));
  MicChunk tail;
  TEST_ASSERT_TRUE(chunker.finish(tail));
  TEST_ASSERT_EQUAL_UINT16(1, tail.seq);
  TEST_ASSERT_EQUAL_UINT16(10, tail.count);
  TEST_ASSERT_EQUAL_INT16(samples[kMicChunkSamples], tail.samples[0]);
}

void test_ring_drop_keeps_later_sequence() {
  MicChunkRing ring;
  for (uint16_t seq = 0; seq < kMicRingDepth; seq++) {
    MicChunk chunk;
    chunk.seq = seq;
    chunk.count = 1;
    TEST_ASSERT_FALSE(ring.push(chunk));
  }
  MicChunk extra;
  extra.seq = static_cast<uint16_t>(kMicRingDepth);
  extra.count = 1;
  TEST_ASSERT_TRUE(ring.push(extra));

  MicChunk first;
  TEST_ASSERT_TRUE(ring.pop(first));
  TEST_ASSERT_EQUAL_UINT16(1, first.seq);
  MicChunk last;
  while (ring.pop(last)) {
  }
  TEST_ASSERT_EQUAL_UINT16(kMicRingDepth, last.seq);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_press_and_release);
  RUN_TEST(test_bounce_is_one_edge);
  RUN_TEST(test_enable_while_held_waits_for_a_new_press);
  RUN_TEST(test_chunk_size_and_short_tail);
  RUN_TEST(test_ring_drop_keeps_later_sequence);
  return UNITY_END();
}
