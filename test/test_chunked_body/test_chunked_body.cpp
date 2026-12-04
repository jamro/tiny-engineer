#include <unity.h>

#include <string>

#include "http/chunked_body.h"

namespace {

struct Capture {
  std::string payload;
  ChunkedBodyReader reader;
};

void onPayload(const uint8_t* data, size_t length, void* user) {
  static_cast<Capture*>(user)->payload.append(reinterpret_cast<const char*>(data), length);
}

// Feeds |body| in slices of |slice| bytes. Returns the status of the last feed.
ChunkedStatus feedSlices(Capture& capture, const std::string& body, size_t slice) {
  ChunkedStatus status = ChunkedStatus::NeedMore;
  for (size_t offset = 0; offset < body.size();) {
    const size_t n = body.size() - offset < slice ? body.size() - offset : slice;
    const ChunkedFeedResult result = capture.reader.feed(
      reinterpret_cast<const uint8_t*>(body.data() + offset),
      n,
      onPayload,
      &capture
    );
    TEST_ASSERT_TRUE(result.consumed > 0 || result.status != ChunkedStatus::NeedMore);
    offset += result.consumed;
    status = result.status;
    if (status != ChunkedStatus::NeedMore) {
      break;
    }
  }
  return status;
}

}  // namespace

void test_two_chunks_split_on_odd_boundaries() {
  const std::string body = "5\r\nhello\r\n5\r\nworld\r\n0\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 1);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_EQUAL_STRING("helloworld", capture.payload.c_str());
}

void test_chunk_extension_is_ignored() {
  const std::string body = "5;name=a\r\nhello\r\n0\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 3);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_whitespace_before_chunk_extension_is_ignored() {
  const std::string body = "5 ;name=a\r\nhello\r\n0\t;ext\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 2);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailing_space_without_extension_is_a_bad_frame() {
  const std::string body = "5 \r\nhello\r\n0\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 1);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
}

void test_trailers_are_consumed() {
  const std::string body = "5\r\nhello\r\n0\r\nX-Foo: bar\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 4);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailer_without_colon_is_a_bad_frame() {
  const std::string body = "5\r\nhello\r\n0\r\nNoColon\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 3);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailer_name_with_space_is_a_bad_frame() {
  const std::string body = "5\r\nhello\r\n0\r\nBad Name: x\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 2);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailer_without_a_name_is_a_bad_frame() {
  const std::string body = "5\r\nhello\r\n0\r\n:bar\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 1);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailer_at_cap_is_consumed() {
  // 255 token bytes plus the colon is kTrailerCap counted bytes.
  std::string line(255, 'N');
  line.push_back(':');
  const std::string body = "5\r\nhello\r\n0\r\n" + line + "\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 64);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailer_name_past_cap_is_a_bad_frame() {
  const std::string body = "5\r\nhello\r\n0\r\n" + std::string(257, 'N');
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 64);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_trailer_value_past_cap_is_a_bad_frame() {
  // Name and colon fit; the value byte that reaches kTrailerCap + 1 is rejected.
  std::string line(255, 'N');
  line.push_back(':');
  line.push_back('x');
  const std::string body = "5\r\nhello\r\n0\r\n" + line + "\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 64);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_empty_trailer_value_is_consumed() {
  const std::string body = "5\r\nhello\r\n0\r\nName:\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 1);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_EQUAL_STRING("hello", capture.payload.c_str());
}

void test_non_hex_size_is_a_bad_frame() {
  const std::string body = "zz\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 1);

  TEST_ASSERT_EQUAL(ChunkedStatus::Error, status);
  TEST_ASSERT_TRUE(capture.payload.empty());
}

void test_terminating_chunk_ends_with_no_payload() {
  const std::string body = "0\r\n\r\n";
  Capture capture;
  const ChunkedStatus status = feedSlices(capture, body, 1);

  TEST_ASSERT_EQUAL(ChunkedStatus::Ended, status);
  TEST_ASSERT_TRUE(capture.payload.empty());
}

void test_chunked_without_length_streams() {
  TEST_ASSERT_EQUAL(PlayBodyKind::Chunked, classifyPlayBody(false, "chunked"));
  TEST_ASSERT_EQUAL(PlayBodyKind::Chunked, classifyPlayBody(false, "  ChUnKeD\t"));
}

void test_content_length_zero_does_not_stream() {
  TEST_ASSERT_EQUAL(PlayBodyKind::Raw, classifyPlayBody(true, nullptr));
}

void test_both_headers_do_not_stream() {
  TEST_ASSERT_EQUAL(PlayBodyKind::Raw, classifyPlayBody(true, "chunked"));
}

void test_gzip_without_length_does_not_stream() {
  TEST_ASSERT_EQUAL(PlayBodyKind::BadEncoding, classifyPlayBody(false, "gzip"));
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_two_chunks_split_on_odd_boundaries);
  RUN_TEST(test_chunk_extension_is_ignored);
  RUN_TEST(test_whitespace_before_chunk_extension_is_ignored);
  RUN_TEST(test_trailing_space_without_extension_is_a_bad_frame);
  RUN_TEST(test_trailers_are_consumed);
  RUN_TEST(test_trailer_without_colon_is_a_bad_frame);
  RUN_TEST(test_trailer_name_with_space_is_a_bad_frame);
  RUN_TEST(test_trailer_without_a_name_is_a_bad_frame);
  RUN_TEST(test_trailer_at_cap_is_consumed);
  RUN_TEST(test_trailer_name_past_cap_is_a_bad_frame);
  RUN_TEST(test_trailer_value_past_cap_is_a_bad_frame);
  RUN_TEST(test_empty_trailer_value_is_consumed);
  RUN_TEST(test_non_hex_size_is_a_bad_frame);
  RUN_TEST(test_terminating_chunk_ends_with_no_payload);
  RUN_TEST(test_chunked_without_length_streams);
  RUN_TEST(test_content_length_zero_does_not_stream);
  RUN_TEST(test_both_headers_do_not_stream);
  RUN_TEST(test_gzip_without_length_does_not_stream);
  return UNITY_END();
}
