#include <unity.h>

#include <cstring>
#include <string>
#include <vector>

#include "audio/stream_cues.h"
#include "audio/wav_parser.h"

namespace {

constexpr uint32_t kRate = 44100;

struct CollectingSink : WavStreamParser::Sink {
  std::vector<int16_t> samples;
  std::vector<uint8_t> cue;
  int cueBegins = 0;
  int cueEnds = 0;
  uint32_t cueDeclared = 0;
  // Samples already delivered when the cue chunk ended (-1 = never).
  long samplesAtCueEnd = -1;

  void onPcm(const int16_t* data, size_t count) override {
    samples.insert(samples.end(), data, data + count);
  }

  void onChunkBegin(uint32_t size) override {
    cueBegins++;
    cueDeclared = size;
  }

  void onChunkData(const uint8_t* bytes, size_t length) override {
    cue.insert(cue.end(), bytes, bytes + length);
  }

  void onChunkEnd() override {
    cueEnds++;
    samplesAtCueEnd = static_cast<long>(samples.size());
  }
};

// Feeds cue chunks to a real cue parser, the way PlayCues does.
struct CueParsingSink : WavStreamParser::Sink {
  StreamCueParser cues;
  size_t samples = 0;

  void onPcm(const int16_t*, size_t count) override { samples += count; }
  void onChunkBegin(uint32_t size) override { cues.restart(size); }
  void onChunkData(const uint8_t* bytes, size_t length) override { cues.feed(bytes, length); }
  void onChunkEnd() override { cues.finish(); }
};

void appendLe16(std::vector<uint8_t>& out, uint16_t value) {
  out.push_back(value & 0xFF);
  out.push_back(value >> 8);
}

void appendLe32(std::vector<uint8_t>& out, uint32_t value) {
  for (int shift = 0; shift < 32; shift += 8) {
    out.push_back((value >> shift) & 0xFF);
  }
}

void appendChunk(std::vector<uint8_t>& out, const char* id, const std::vector<uint8_t>& body, uint32_t declaredSize) {
  out.insert(out.end(), id, id + 4);
  appendLe32(out, declaredSize);
  out.insert(out.end(), body.begin(), body.end());
  if (body.size() % 2 != 0) {
    out.push_back(0);
  }
}

std::vector<uint8_t> fmtBody(uint16_t channels, uint32_t rate) {
  std::vector<uint8_t> body;
  appendLe16(body, 1);
  appendLe16(body, channels);
  appendLe32(body, rate);
  appendLe32(body, rate * channels * 2);
  appendLe16(body, channels * 2);
  appendLe16(body, 16);
  return body;
}

std::vector<uint8_t> pcmBytes(const std::vector<int16_t>& samples) {
  std::vector<uint8_t> body;
  for (int16_t sample : samples) {
    appendLe16(body, static_cast<uint16_t>(sample));
  }
  return body;
}

std::vector<uint8_t> wav(
  const std::vector<int16_t>& samples,
  uint32_t rate = kRate,
  uint16_t channels = 1,
  bool streamingDataSize = false
) {
  std::vector<uint8_t> out = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
  appendChunk(out, "fmt ", fmtBody(channels, rate), 16);
  const std::vector<uint8_t> pcm = pcmBytes(samples);
  appendChunk(out, "data", pcm, streamingDataSize ? 0 : pcm.size());
  return out;
}

void feedInSlices(WavStreamParser& parser, const std::vector<uint8_t>& bytes, size_t slice) {
  for (size_t offset = 0; offset < bytes.size(); offset += slice) {
    const size_t length = bytes.size() - offset < slice ? bytes.size() - offset : slice;
    parser.feed(bytes.data() + offset, length);
  }
  parser.finish();
}

std::vector<int16_t> ramp(size_t count) {
  std::vector<int16_t> samples;
  for (size_t i = 0; i < count; i++) {
    samples.push_back(static_cast<int16_t>(i * 37 - 20000));
  }
  return samples;
}

}  // namespace

void test_delivers_samples_regardless_of_slicing() {
  const std::vector<int16_t> samples = ramp(1000);
  const std::vector<uint8_t> bytes = wav(samples);

  for (size_t slice : {1u, 3u, 7u, 1436u}) {
    CollectingSink sink;
    WavStreamParser parser(kRate, sink);
    feedInSlices(parser, bytes, slice);

    TEST_ASSERT_FALSE(parser.failed());
    TEST_ASSERT_EQUAL_UINT32(samples.size(), parser.samplesDelivered());
    TEST_ASSERT_EQUAL_INT16_ARRAY(samples.data(), sink.samples.data(), samples.size());
  }
}

void test_skips_unknown_chunks_including_padding() {
  const std::vector<int16_t> samples = ramp(10);
  std::vector<uint8_t> bytes = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
  appendChunk(bytes, "LIST", {1, 2, 3}, 3);
  appendChunk(bytes, "fmt ", fmtBody(1, kRate), 16);
  appendChunk(bytes, "junk", {9, 9, 9, 9, 9}, 5);
  const std::vector<uint8_t> pcm = pcmBytes(samples);
  appendChunk(bytes, "data", pcm, pcm.size());

  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, bytes, 2);

  TEST_ASSERT_FALSE(parser.failed());
  TEST_ASSERT_EQUAL_INT16_ARRAY(samples.data(), sink.samples.data(), samples.size());
}

void test_ignores_chunks_after_data() {
  const std::vector<int16_t> samples = ramp(8);
  std::vector<uint8_t> bytes = wav(samples);
  appendChunk(bytes, "LIST", {1, 2, 3, 4}, 4);

  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, bytes, 5);

  TEST_ASSERT_FALSE(parser.failed());
  TEST_ASSERT_EQUAL_size_t(samples.size(), sink.samples.size());
}

void test_streaming_data_size_plays_until_body_ends() {
  const std::vector<int16_t> samples = ramp(300);

  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, wav(samples, kRate, 1, true), 64);

  TEST_ASSERT_FALSE(parser.failed());
  TEST_ASSERT_EQUAL_size_t(samples.size(), sink.samples.size());
}

void test_rejects_other_sample_rate() {
  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, wav(ramp(10), 22050), 1436);

  TEST_ASSERT_TRUE(parser.failed());
  TEST_ASSERT_EQUAL_STRING("expected 16-bit mono PCM at 44100 Hz", parser.error());
  TEST_ASSERT_TRUE(sink.samples.empty());
}

void test_rejects_stereo() {
  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, wav(ramp(10), kRate, 2), 1436);

  TEST_ASSERT_TRUE(parser.failed());
  TEST_ASSERT_TRUE(sink.samples.empty());
}

void test_rejects_non_wav() {
  const char* text = "{\"name\":\"ring\"}";
  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  parser.feed(reinterpret_cast<const uint8_t*>(text), strlen(text));
  parser.finish();

  TEST_ASSERT_EQUAL_STRING("not a WAV file", parser.error());
}

void test_body_shorter_than_header_is_not_wav() {
  const uint8_t bytes[] = {'h', 'e', 'l', 'l', 'o'};
  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  parser.feed(bytes, sizeof(bytes));
  parser.finish();

  TEST_ASSERT_EQUAL_STRING("not a WAV file", parser.error());
}

void test_body_without_data_chunk_fails() {
  std::vector<uint8_t> bytes = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
  appendChunk(bytes, "fmt ", fmtBody(1, kRate), 16);

  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, bytes, 1436);

  TEST_ASSERT_EQUAL_STRING("no audio data", parser.error());
}

void test_forwards_cue_chunk_before_data() {
  const std::vector<int16_t> samples = ramp(50);
  const std::string text = "0=blink\n100=look left";  // odd length: padding byte
  const std::vector<uint8_t> cue(text.begin(), text.end());

  for (size_t slice : {1u, 3u, 64u}) {
    std::vector<uint8_t> bytes = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
    appendChunk(bytes, "fmt ", fmtBody(1, kRate), 16);
    appendChunk(bytes, "tecu", cue, cue.size());
    const std::vector<uint8_t> pcm = pcmBytes(samples);
    appendChunk(bytes, "data", pcm, pcm.size());

    CollectingSink sink;
    WavStreamParser parser(kRate, sink);
    feedInSlices(parser, bytes, slice);

    TEST_ASSERT_FALSE(parser.failed());
    TEST_ASSERT_EQUAL(1, sink.cueBegins);
    TEST_ASSERT_EQUAL(1, sink.cueEnds);
    TEST_ASSERT_EQUAL_UINT32(cue.size(), sink.cueDeclared);
    TEST_ASSERT_EQUAL_size_t(cue.size(), sink.cue.size());
    TEST_ASSERT_EQUAL_UINT8_ARRAY(cue.data(), sink.cue.data(), cue.size());
    TEST_ASSERT_EQUAL(0, sink.samplesAtCueEnd);
    TEST_ASSERT_EQUAL_INT16_ARRAY(samples.data(), sink.samples.data(), samples.size());
  }
}

void test_cue_chunk_after_data_is_not_forwarded() {
  const std::vector<int16_t> samples = ramp(8);
  std::vector<uint8_t> bytes = wav(samples);
  appendChunk(bytes, "tecu", {'0', '=', 'b'}, 3);

  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, bytes, 5);

  TEST_ASSERT_FALSE(parser.failed());
  TEST_ASSERT_EQUAL(0, sink.cueBegins);
  TEST_ASSERT_EQUAL_size_t(samples.size(), sink.samples.size());
}

void test_no_cue_chunk_calls_no_cue_hooks() {
  CollectingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, wav(ramp(20)), 7);

  TEST_ASSERT_FALSE(parser.failed());
  TEST_ASSERT_EQUAL(0, sink.cueBegins);
  TEST_ASSERT_EQUAL(0, sink.cueEnds);
}

void test_cue_chunk_ends_with_its_last_byte() {
  // No data chunk: the body ends on the cue chunk's last byte (even size).
  const std::string text = "0=nope";
  const std::vector<uint8_t> cue(text.begin(), text.end());
  std::vector<uint8_t> bytes = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
  appendChunk(bytes, "fmt ", fmtBody(1, kRate), 16);
  appendChunk(bytes, "tecu", cue, cue.size());

  for (size_t slice : {size_t{1}, size_t{4}, bytes.size()}) {
    CueParsingSink sink;
    WavStreamParser parser(kRate, sink);
    for (size_t offset = 0; offset < bytes.size(); offset += slice) {
      const size_t length = bytes.size() - offset < slice ? bytes.size() - offset : slice;
      parser.feed(bytes.data() + offset, length);
    }

    TEST_ASSERT_TRUE(sink.cues.failed());
    TEST_ASSERT_EQUAL_STRING("bad cue line 1: unknown action", sink.cues.error());
  }
}

void test_later_cue_chunk_keeps_first_error() {
  const std::string bad = "0=dance\n";
  const std::string good = "0=blink\n";
  std::vector<uint8_t> bytes = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
  appendChunk(bytes, "fmt ", fmtBody(1, kRate), 16);
  appendChunk(bytes, "tecu", std::vector<uint8_t>(bad.begin(), bad.end()), bad.size());
  appendChunk(bytes, "tecu", std::vector<uint8_t>(good.begin(), good.end()), good.size());
  const std::vector<uint8_t> pcm = pcmBytes(ramp(8));
  appendChunk(bytes, "data", pcm, pcm.size());

  // Both chunks in one feed, and in separate feeds.
  for (size_t slice : {bytes.size(), size_t{3}}) {
    CueParsingSink sink;
    WavStreamParser parser(kRate, sink);
    feedInSlices(parser, bytes, slice);

    TEST_ASSERT_TRUE(sink.cues.failed());
    TEST_ASSERT_EQUAL_STRING("bad cue line 1: unknown action", sink.cues.error());
  }
}

void test_later_cue_chunk_replaces_good_list() {
  const std::string first = "0=blink\n";
  const std::string second = "100=look left\n200=blink\n";
  std::vector<uint8_t> bytes = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
  appendChunk(bytes, "fmt ", fmtBody(1, kRate), 16);
  appendChunk(bytes, "tecu", std::vector<uint8_t>(first.begin(), first.end()), first.size());
  appendChunk(bytes, "tecu", std::vector<uint8_t>(second.begin(), second.end()), second.size());
  const std::vector<uint8_t> pcm = pcmBytes(ramp(8));
  appendChunk(bytes, "data", pcm, pcm.size());

  CueParsingSink sink;
  WavStreamParser parser(kRate, sink);
  feedInSlices(parser, bytes, bytes.size());

  TEST_ASSERT_FALSE(sink.cues.failed());
  TEST_ASSERT_EQUAL_size_t(2, sink.cues.count());
  TEST_ASSERT_EQUAL_UINT32(100, sink.cues.at(0).ms);
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_delivers_samples_regardless_of_slicing);
  RUN_TEST(test_skips_unknown_chunks_including_padding);
  RUN_TEST(test_ignores_chunks_after_data);
  RUN_TEST(test_streaming_data_size_plays_until_body_ends);
  RUN_TEST(test_rejects_other_sample_rate);
  RUN_TEST(test_rejects_stereo);
  RUN_TEST(test_rejects_non_wav);
  RUN_TEST(test_body_shorter_than_header_is_not_wav);
  RUN_TEST(test_body_without_data_chunk_fails);
  RUN_TEST(test_forwards_cue_chunk_before_data);
  RUN_TEST(test_cue_chunk_after_data_is_not_forwarded);
  RUN_TEST(test_no_cue_chunk_calls_no_cue_hooks);
  RUN_TEST(test_cue_chunk_ends_with_its_last_byte);
  RUN_TEST(test_later_cue_chunk_keeps_first_error);
  RUN_TEST(test_later_cue_chunk_replaces_good_list);
  return UNITY_END();
}
