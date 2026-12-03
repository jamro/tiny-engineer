#include "http/chunked_body.h"

#include <string.h>

namespace {

int hexValue(char c) {
  if (c >= '0' && c <= '9') {
    return c - '0';
  }
  if (c >= 'a' && c <= 'f') {
    return c - 'a' + 10;
  }
  if (c >= 'A' && c <= 'F') {
    return c - 'A' + 10;
  }
  return -1;
}

char lowerAscii(char c) {
  if (c >= 'A' && c <= 'Z') {
    return static_cast<char>(c - 'A' + 'a');
  }
  return c;
}

}  // namespace

PlayBodyKind classifyPlayBody(bool hasContentLength, const char* transferEncoding) {
  if (hasContentLength || transferEncoding == nullptr) {
    return PlayBodyKind::Raw;
  }

  const char* start = transferEncoding;
  while (*start == ' ' || *start == '\t') {
    start++;
  }
  const char* end = start + strlen(start);
  while (end > start && (end[-1] == ' ' || end[-1] == '\t')) {
    end--;
  }

  static constexpr char kChunked[] = "chunked";
  constexpr size_t kChunkedLen = sizeof(kChunked) - 1;
  if (static_cast<size_t>(end - start) != kChunkedLen) {
    return PlayBodyKind::BadEncoding;
  }
  for (size_t i = 0; i < kChunkedLen; i++) {
    if (lowerAscii(start[i]) != kChunked[i]) {
      return PlayBodyKind::BadEncoding;
    }
  }
  return PlayBodyKind::Chunked;
}

ChunkedFeedResult ChunkedBodyReader::feed(
  const uint8_t* data,
  size_t length,
  PayloadFn onPayload,
  void* user
) {
  if (failed_) {
    return {ChunkedStatus::Error, 0};
  }
  if (finished_) {
    return {ChunkedStatus::Ended, 0};
  }

  size_t offset = 0;
  while (offset < length && !failed_ && !finished_) {
    switch (state_) {
      case State::Size:
        takeSize(data[offset]);
        offset++;
        break;

      case State::Payload: {
        size_t n = length - offset;
        if (n > remaining_) {
          n = remaining_;
        }
        if (n > 0 && onPayload != nullptr) {
          onPayload(data + offset, n, user);
        }
        remaining_ -= n;
        offset += n;
        if (remaining_ == 0) {
          state_ = State::PayloadCrlf;
          sawCr_ = false;
        }
        break;
      }

      case State::PayloadCrlf:
        takePayloadCrlf(data[offset]);
        offset++;
        break;

      case State::Trailer:
        takeTrailer(data[offset]);
        offset++;
        break;
    }
  }

  if (failed_) {
    return {ChunkedStatus::Error, offset};
  }
  if (finished_) {
    return {ChunkedStatus::Ended, offset};
  }
  return {ChunkedStatus::NeedMore, offset};
}

size_t ChunkedBodyReader::payloadRemaining() const {
  return state_ == State::Payload ? remaining_ : 0;
}

bool ChunkedBodyReader::takeSize(uint8_t byte) {
  if (sawCr_) {
    if (byte != '\n' || !parseSize()) {
      fail();
      return false;
    }
    sawCr_ = false;
    sizeFill_ = 0;
    if (remaining_ == 0) {
      state_ = State::Trailer;
      trailerLen_ = 0;
    } else {
      state_ = State::Payload;
    }
    return true;
  }

  if (byte == '\r') {
    sawCr_ = true;
    return true;
  }
  if (byte == '\n' || sizeFill_ >= kSizeCap) {
    fail();
    return false;
  }
  sizeLine_[sizeFill_++] = static_cast<char>(byte);
  return true;
}

bool ChunkedBodyReader::takePayloadCrlf(uint8_t byte) {
  if (!sawCr_) {
    if (byte != '\r') {
      fail();
      return false;
    }
    sawCr_ = true;
    return true;
  }
  if (byte != '\n') {
    fail();
    return false;
  }
  sawCr_ = false;
  state_ = State::Size;
  return true;
}

bool ChunkedBodyReader::takeTrailer(uint8_t byte) {
  if (!sawCr_) {
    if (byte == '\r') {
      sawCr_ = true;
      return true;
    }
    trailerLen_++;
    return true;
  }
  if (byte != '\n') {
    fail();
    return false;
  }
  sawCr_ = false;
  if (trailerLen_ == 0) {
    finished_ = true;
    return true;
  }
  trailerLen_ = 0;
  return true;
}

bool ChunkedBodyReader::parseSize() {
  if (sizeFill_ == 0 || hexValue(sizeLine_[0]) < 0) {
    return false;
  }

  size_t value = 0;
  size_t i = 0;
  for (; i < sizeFill_; i++) {
    const int digit = hexValue(sizeLine_[i]);
    if (digit < 0) {
      break;
    }
    if (value > (static_cast<size_t>(-1) >> 4)) {
      return false;
    }
    value = (value << 4) + static_cast<size_t>(digit);
  }
  if (i < sizeFill_ && sizeLine_[i] != ';') {
    return false;
  }
  remaining_ = value;
  return true;
}

void ChunkedBodyReader::fail() {
  failed_ = true;
}
