#pragma once

#include <cstddef>
#include <cstdint>

constexpr uint64_t kMicDebounceUs = 25ULL * 1000ULL;
constexpr size_t kMicChunkSamples = 441;

enum class MicEdge : uint8_t {
  None = 0,
  Down = 1,
  Up = 2,
};

// Active-low push-to-talk. Enable-while-held publishes nothing until a later press.
struct MicButtonLogic {
  bool enabled = false;
  bool stableLow = false;
  bool sawRelease = true;
  bool havePending = false;
  bool pendingLow = false;
  uint64_t changeUs = 0;

  void apply(bool on, bool levelHigh, uint64_t us);
  MicEdge poll(bool levelHigh, uint64_t us);
};

struct MicChunk {
  uint16_t seq = 0;
  uint16_t count = 0;
  int16_t samples[kMicChunkSamples] = {};
};

// Splits a hold into 441-sample chunks. Sequence starts at 0 after reset.
struct MicChunker {
  uint16_t nextSeq = 0;
  uint16_t fill = 0;
  int16_t partial[kMicChunkSamples] = {};

  void reset();
  // Writes full chunks into `out`. Returns how many were written (capped by maxOut).
  size_t push(const int16_t* samples, size_t count, MicChunk* out, size_t maxOut);
  // Emits the short tail, if any. Returns whether a chunk was written.
  bool finish(MicChunk& out);
};

constexpr size_t kMicRingDepth = 8;

struct MicChunkRing {
  MicChunk slots[kMicRingDepth] = {};
  size_t head = 0;
  size_t count = 0;

  // Drops the oldest chunk when full. Returns true when a chunk was dropped.
  bool push(const MicChunk& chunk);
  bool pop(MicChunk& out);
};
