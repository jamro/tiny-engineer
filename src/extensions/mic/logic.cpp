#include "extensions/mic/logic.h"

#include <cstring>

void MicButtonLogic::apply(bool on, bool levelHigh, uint64_t us) {
  enabled = on;
  stableLow = on && !levelHigh;
  sawRelease = !on || levelHigh;
  havePending = false;
  pendingLow = false;
  changeUs = us;
}

MicEdge MicButtonLogic::poll(bool levelHigh, uint64_t us) {
  if (!enabled) {
    return MicEdge::None;
  }

  const bool low = !levelHigh;
  if (!havePending || pendingLow != low) {
    havePending = true;
    pendingLow = low;
    changeUs = us;
    return MicEdge::None;
  }

  if (us - changeUs < kMicDebounceUs) {
    return MicEdge::None;
  }

  havePending = false;
  if (pendingLow == stableLow) {
    return MicEdge::None;
  }

  stableLow = pendingLow;
  if (!stableLow) {
    const bool quiet = !sawRelease;
    sawRelease = true;
    if (quiet) {
      return MicEdge::None;
    }
    return MicEdge::Up;
  }

  if (!sawRelease) {
    return MicEdge::None;
  }
  return MicEdge::Down;
}

void MicChunker::reset() {
  nextSeq = 0;
  fill = 0;
}

size_t MicChunker::push(const int16_t* samples, size_t count, MicChunk* out, size_t maxOut) {
  size_t written = 0;
  size_t offset = 0;

  while (offset < count) {
    const size_t room = kMicChunkSamples - fill;
    const size_t take = count - offset < room ? count - offset : room;
    memcpy(partial + fill, samples + offset, take * sizeof(int16_t));
    fill = static_cast<uint16_t>(fill + take);
    offset += take;

    if (fill < kMicChunkSamples) {
      break;
    }

    if (written < maxOut && out != nullptr) {
      MicChunk& chunk = out[written];
      chunk.seq = nextSeq;
      chunk.count = kMicChunkSamples;
      memcpy(chunk.samples, partial, sizeof(partial));
      written += 1;
    }
    nextSeq = static_cast<uint16_t>(nextSeq + 1);
    fill = 0;
  }

  return written;
}

bool MicChunker::finish(MicChunk& out) {
  if (fill == 0) {
    return false;
  }

  out.seq = nextSeq;
  out.count = fill;
  memcpy(out.samples, partial, fill * sizeof(int16_t));
  nextSeq = static_cast<uint16_t>(nextSeq + 1);
  fill = 0;
  return true;
}

bool MicChunkRing::push(const MicChunk& chunk) {
  bool dropped = false;
  if (count == kMicRingDepth) {
    head = (head + 1) % kMicRingDepth;
    count -= 1;
    dropped = true;
  }
  const size_t index = (head + count) % kMicRingDepth;
  slots[index] = chunk;
  count += 1;
  return dropped;
}

bool MicChunkRing::pop(MicChunk& out) {
  if (count == 0) {
    return false;
  }
  out = slots[head];
  head = (head + 1) % kMicRingDepth;
  count -= 1;
  return true;
}
