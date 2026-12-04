#pragma once

#include <stddef.h>
#include <stdint.h>

// How POST /play should read its body. Content-Length present always wins,
// including when the value is 0. A missing length with no Transfer-Encoding
// stays the library's empty raw read.
enum class PlayBodyKind {
  Raw,
  Chunked,
  BadEncoding,
};

PlayBodyKind classifyPlayBody(bool hasContentLength, const char* transferEncoding);

enum class ChunkedStatus {
  NeedMore,
  Ended,
  Error,
};

struct ChunkedFeedResult {
  ChunkedStatus status;
  size_t consumed;
};

// Incremental HTTP/1.1 chunked-body decoder. Payload is emitted as slices;
// the chunk size is not buffered. A size of 0 ends the body after trailers.
class ChunkedBodyReader {
public:
  using PayloadFn = void (*)(const uint8_t* data, size_t length, void* user);

  ChunkedFeedResult feed(const uint8_t* data, size_t length, PayloadFn onPayload, void* user);

  // Bytes still owed by the current chunk. 0 while a size line, CRLF, or trailer is in progress.
  size_t payloadRemaining() const;

private:
  enum class State {
    Size,
    Payload,
    PayloadCrlf,
    Trailer,
  };

  static constexpr size_t kSizeCap = 64;
  // Bounds a trailer field name and its ignored value. The size line already
  // has a cap; an uncapped trailer keeps the single-threaded HTTP loop busy.
  static constexpr size_t kTrailerCap = 256;

  State state_ = State::Size;
  char sizeLine_[kSizeCap] = {};
  size_t sizeFill_ = 0;
  size_t remaining_ = 0;
  size_t trailerLen_ = 0;
  bool trailerSawColon_ = false;
  bool sawCr_ = false;
  bool failed_ = false;
  bool finished_ = false;

  bool takeSize(uint8_t byte);
  bool takePayloadCrlf(uint8_t byte);
  bool takeTrailer(uint8_t byte);
  bool parseSize();
  void fail();
};
