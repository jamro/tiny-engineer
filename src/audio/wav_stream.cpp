#include "audio/wav_stream.h"

#include <Arduino.h>
#include <ESP_I2S.h>
#include <FS.h>
#include <LittleFS.h>

#include "audio/audio.h"
#include "audio/i2s_lease.h"
#include "audio/wav_header.h"
#include "pins.h"
#include "settings/settings.h"
#include "serial_log.h"

namespace {

constexpr int kAudioFrames = 512;

struct WavClipDef {
  const char* path;
  const char* label;
  const char* oledTitle;
};

constexpr WavClipDef kClips[kWavClipCount] = {
  {"/bell.wav", "Bell", "BELL"},
  {"/welcome.wav", "Welcome", "WELCOME"},
  {"/attention.wav", "Attention", "ATTENTION"},
  {"/error.wav", "Error", "ERROR"},
  {"/abort.wav", "Abort", "ABORT"},
  {"/dead.wav", "Dead", "DEAD"},
  {"/click.wav", "Click", "CLICK"},
};

File g_file;
bool g_playing = false;
WavClip g_active = WavClip::Bell;

void logAudioStorageContents() {
  File root = LittleFS.open("/");

  if (!root || !root.isDirectory()) {
    serialLogPrintln("LittleFS root unavailable");
    return;
  }

  serialLogPrintln("LittleFS files:");

  File entry = root.openNextFile();

  while (entry) {
    serialLogPrint("  ");
    serialLogPrintln(entry.name());
    entry.close();
    entry = root.openNextFile();
  }

  root.close();
}

struct WavFileReader {
  File& file;

  bool read(uint8_t* dest, size_t len) {
    return file.read(dest, len) == len;
  }

  bool skip(uint32_t len) {
    return file.seek(file.position() + len);
  }
};

bool pumpWavChunk(File& file) {
  int16_t samples[kAudioFrames];

  const size_t bytesRead =
    file.read(
      reinterpret_cast<uint8_t*>(samples),
      sizeof(samples)
    );

  if (bytesRead < 2) {
    return false;
  }

  writeMonoToSpeaker(samples, bytesRead / 2);

  return file.available() > 0;
}

const WavClipDef& clipDef(WavClip clip) {
  return kClips[static_cast<uint8_t>(clip)];
}

}  // namespace

const char* wavClipPath(WavClip clip) {
  return clipDef(clip).path;
}

const char* wavClipOledTitle(WavClip clip) {
  return clipDef(clip).oledTitle;
}

bool wavStreamStart(WavClip clip) {
  if (!i2sSpeakerWriteAllowed()) {
    return false;
  }

  wavStreamStop();

  const WavClipDef& def = clipDef(clip);

  if (!initAudioStorage()) {
    serialLogPrint(def.label);
    serialLogPrintln(" failed: filesystem");
    return false;
  }

  g_file = LittleFS.open(def.path, "r");

  if (!g_file) {
    logAudioStorageContents();
    serialLogPrint(def.label);
    serialLogPrint(" failed: ");
    serialLogPrint(def.path);
    serialLogPrintln(" missing");
    return false;
  }

  WavFileReader reader{g_file};
  const WavHeaderResult header = readWavHeader(reader, SAMPLE_RATE);

  if (header != WavHeaderResult::Ok) {
    g_file.close();
    serialLogPrint(def.label);
    serialLogPrint(" failed: invalid WAV (");
    serialLogPrint(wavHeaderResultText(header));
    serialLogPrintln(")");
    return false;
  }

  g_active = clip;
  g_playing = true;
  serialLogPrint("Playing ");
  serialLogPrintln(def.path);
  return true;
}

bool wavStreamUpdate(void (*afterChunk)()) {
  if (!g_playing) {
    return false;
  }

  const WavClipDef& def = clipDef(g_active);

  // Top up a few chunks per tick. One OLED redraw (heavy eye styles) can take
  // longer than one 512-sample slice (~23 ms at 22050 Hz); without this the
  // I2S DMA underruns, speech sounds slow/gappy, and cue timers cut the clip.
  constexpr int kChunksPerUpdate = 3;

  for (int i = 0; i < kChunksPerUpdate; i++) {
    if (!pumpWavChunk(g_file)) {
      if (g_file) {
        g_file.close();
      }
      g_playing = false;
      serialLogPrint(def.label);
      serialLogPrintln(" OK");
      return false;
    }
    if (afterChunk != nullptr) {
      afterChunk();
    }
  }

  return true;
}

void wavStreamStop() {
  if (g_file) {
    g_file.close();
  }

  g_playing = false;
}

bool wavStreamIsPlaying(WavClip clip) {
  return g_playing && g_active == clip;
}

bool wavStreamIsActive() {
  return g_playing;
}
