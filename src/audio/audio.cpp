#include <Arduino.h>
#include <ESP_I2S.h>
#include <FS.h>
#include <LittleFS.h>
#include <math.h>

#include "animation.h"
#include "api/busy.h"
#include "audio/audio_cues.h"
#include "audio/wav_stream.h"
#include "extensions/push_button/sfx.h"
#include "audio/i2s_lease.h"
#include "pins.h"
#include "display/oled.h"
#include "settings/settings.h"
#include "audio/audio.h"
#include "serial_log.h"

I2SClass I2S;

bool speakerI2sBegin() {
  const SpeakerI2sBegin args = speakerI2sBeginArgs();
  I2S.setPins(args.bclk, args.lrc, args.din);
  return I2S.begin(
    I2S_MODE_STD,
    args.sampleRate,
    I2S_DATA_BIT_WIDTH_16BIT,
    I2S_SLOT_MODE_STEREO
  );
}

namespace {

bool audioStorageReady = false;

constexpr const char* kAudioPartition = "spiffs";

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

bool playWavBlocking(
  WavClip clip,
  const char* line2
) {
  const char* line1 = wavClipOledTitle(clip);

  showOledText(line1, line2);

  if (!wavStreamStart(clip)) {
    showOledText(line1, "Failed");
    return false;
  }

  while (wavStreamUpdate()) {
  }

  showOledText(line1, "OK");
  return true;
}

}  // namespace

bool initAudioStorage() {
  if (audioStorageReady) {
    return true;
  }

  audioStorageReady = LittleFS.begin(
    false,
    "/littlefs",
    10,
    kAudioPartition
  );

  if (!audioStorageReady) {
    serialLogPrintln("LittleFS mount failed (run: pio run -t uploadfs)");
    return false;
  }

  for (uint8_t i = 0; i < kWavClipCount; i++) {
    const WavClip clip = static_cast<WavClip>(i);
    const char* path = wavClipPath(clip);

    if (!LittleFS.exists(path)) {
      serialLogPrint(path);
      serialLogPrintln(" not on LittleFS");
      logAudioStorageContents();
    }
  }

  loadAudioCues();
  return true;
}

void writeMonoToSpeaker(const int16_t* samples, size_t count) {
  if (!i2sSpeakerWriteAllowed() || samples == nullptr || count == 0) {
    return;
  }
  constexpr size_t FRAMES = 256;

  int16_t buffer[FRAMES * 2];

  const uint8_t volume = settingsVolume();

  while (count > 0) {
    const size_t framesThisTime = count < FRAMES ? count : FRAMES;

    for (size_t i = 0; i < framesThisTime; i++) {
      int32_t scaled = (static_cast<int32_t>(samples[i]) * volume) / 100;

      if (scaled > 32767) {
        scaled = 32767;
      } else if (scaled < -32768) {
        scaled = -32768;
      }

      buffer[i * 2] = static_cast<int16_t>(scaled);
      buffer[i * 2 + 1] = static_cast<int16_t>(scaled);
    }

    I2S.write(
      reinterpret_cast<uint8_t*>(buffer),
      framesThisTime * 2 * sizeof(int16_t)
    );

    samples += framesThisTime;
    count -= framesThisTime;
  }
}

void playTone(
  float frequency,
  int durationMs
) {
  if (!i2sSpeakerWriteAllowed()) {
    return;
  }
  constexpr int FRAMES = 512;

  int16_t buffer[FRAMES * 2];

  float phase = 0.0f;

  const float phaseStep =
    2.0f * PI * frequency / SAMPLE_RATE;

  const float amplitude =
    32767.0f * settingsVolume() / 100.0f;

  const int totalFrames =
    SAMPLE_RATE * durationMs / 1000;

  int framesPlayed = 0;

  while (framesPlayed < totalFrames) {
    const int framesThisTime =
      min(
        FRAMES,
        totalFrames - framesPlayed
      );

    for (int i = 0; i < framesThisTime; i++) {
      const int16_t sample =
        (int16_t)(
          sin(phase) * amplitude
        );

      phase += phaseStep;

      if (phase >= 2.0f * PI) {
        phase -= 2.0f * PI;
      }

      buffer[i * 2] = sample;
      buffer[i * 2 + 1] = sample;
    }

    I2S.write(
      (uint8_t*)buffer,
      framesThisTime *
      2 *
      sizeof(int16_t)
    );

    framesPlayed += framesThisTime;
  }
}

void playSilence(int durationMs) {
  if (!i2sSpeakerWriteAllowed()) {
    return;
  }
  constexpr int FRAMES = 512;

  int16_t buffer[FRAMES * 2] = {0};

  const int totalFrames =
    SAMPLE_RATE * durationMs / 1000;

  int framesPlayed = 0;

  while (framesPlayed < totalFrames) {
    const int framesThisTime =
      min(
        FRAMES,
        totalFrames - framesPlayed
      );

    I2S.write(
      (uint8_t*)buffer,
      framesThisTime *
      2 *
      sizeof(int16_t)
    );

    framesPlayed += framesThisTime;
  }
}

void stopAllWavPlayback() {
  wavStreamStop();
}

bool tryStartButtonEventSound(const char* sound) {
  const ButtonSfxClip sfx = parseButtonSfx(sound);
  const bool animOwnsActive =
    wavStreamIsActive() && animationDrivesWavStream(getAnimation());
  if (!shouldStartButtonSfx(sfx, apiBusyHeld(), animOwnsActive)) {
    return false;
  }

  const WavClip clip = sfx == ButtonSfxClip::Bell ? WavClip::Bell : WavClip::Click;
  return wavStreamStart(clip);
}

void stopBellPlayback() {
  wavStreamStop();
}

void stopWelcomePlayback() {
  wavStreamStop();
}

void stopAttentionPlayback() {
  wavStreamStop();
}

void stopErrorPlayback() {
  wavStreamStop();
}

void stopAbortPlayback() {
  wavStreamStop();
}

void stopDeadPlayback() {
  wavStreamStop();
}

bool startBellPlayback() {
  return wavStreamStart(WavClip::Bell);
}

bool startWelcomePlayback() {
  return wavStreamStart(WavClip::Welcome);
}

bool startAttentionPlayback() {
  return wavStreamStart(WavClip::Attention);
}

bool startErrorPlayback() {
  return wavStreamStart(WavClip::Error);
}

bool startAbortPlayback() {
  return wavStreamStart(WavClip::Abort);
}

bool startDeadPlayback() {
  return wavStreamStart(WavClip::Dead);
}

bool updateBellPlayback() {
  return wavStreamUpdate();
}

bool updateWelcomePlayback(void (*afterChunk)()) {
  return wavStreamUpdate(afterChunk);
}

bool updateAttentionPlayback(void (*afterChunk)()) {
  return wavStreamUpdate(afterChunk);
}

bool updateErrorPlayback() {
  return wavStreamUpdate();
}

bool updateAbortPlayback() {
  return wavStreamUpdate();
}

bool updateDeadPlayback() {
  return wavStreamUpdate();
}

bool playBell() {
  return playWavBlocking(WavClip::Bell, "Playing...");
}

bool playWelcome() {
  return playWavBlocking(WavClip::Welcome, "Playing...");
}

bool playAttention() {
  return playWavBlocking(WavClip::Attention, "Playing...");
}

bool playError() {
  return playWavBlocking(WavClip::Error, "Playing...");
}

bool playAbort() {
  return playWavBlocking(WavClip::Abort, "Playing...");
}

bool playDead() {
  return playWavBlocking(WavClip::Dead, "Playing...");
}

void runSoundTest() {
  serialLogPrintln();
  serialLogPrintln("==========================");
  serialLogPrintln("SOUND TEST");
  serialLogPrintln("==========================");

  showOledText(
    "SOUND TEST",
    "500 Hz"
  );

  playTone(500, 120);
  playSilence(50);

  showOledText(
    "SOUND TEST",
    "700 Hz"
  );

  playTone(700, 120);
  playSilence(50);

  showOledText(
    "SOUND TEST",
    "1000 Hz"
  );

  playTone(1000, 220);
  playSilence(100);

  showOledText(
    "SOUND TEST",
    "OK"
  );

  serialLogPrintln("Sound OK");

  delay(500);
}
