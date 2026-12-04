#include "extensions/mic/mic.h"

#include <Arduino.h>
#include <cstring>
#include <driver/i2s_std.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>

#include "api/busy.h"
#include "audio/audio.h"
#include "audio/i2s_lease.h"
#include "events/hub.h"
#include "extensions/mic/logic.h"
#include "extensions/pin_claims.h"
#include "extensions/pin_claims_settings.h"
#include "pins.h"
#include "serial/link.h"
#include "serial_log.h"
#include "settings/settings.h"
#include "settings/values.h"

namespace {

MicButtonLogic g_logic;
MicChunker g_chunker;
MicChunkRing g_ring;
portMUX_TYPE g_ringMux = portMUX_INITIALIZER_UNLOCKED;

i2s_chan_handle_t g_rx = nullptr;
TaskHandle_t g_task = nullptr;
volatile bool g_capture = false;
volatile bool g_rxIdle = true;
int g_buttonPin = -1;
int g_dataPin = -1;
bool g_holding = false;
// Last failed speaker restore. micPoll retries from here so a disabled mic
// cannot leave the busy lock with no button edge left to call stopCapture.
uint32_t g_restoreAttemptMs = 0;

constexpr uint32_t kSpeakerRestoreRetryMs = 1000;

void publishEdge(MicEdge edge) {
  if (edge == MicEdge::Down) {
    publishEvent("mic.down", "mic");
  } else if (edge == MicEdge::Up) {
    publishEvent("mic.up", "mic");
  }
}

bool ringPush(const MicChunk& chunk) {
  portENTER_CRITICAL(&g_ringMux);
  const bool dropped = g_ring.push(chunk);
  portEXIT_CRITICAL(&g_ringMux);
  return dropped;
}

bool ringPop(MicChunk& chunk) {
  portENTER_CRITICAL(&g_ringMux);
  const bool ok = g_ring.pop(chunk);
  portEXIT_CRITICAL(&g_ringMux);
  return ok;
}

void enqueue(const MicChunk& chunk) {
  ringPush(chunk);
}

// True only after the speaker driver is back. A failed begin leaves the lease
// Failed so later playback does not pass the speaker-write guard.
bool restoreSpeaker() {
  if (!speakerI2sBegin()) {
    i2sMarkFailed();
    serialLogPrintln("mic: speaker restore failed");
    return false;
  }
  i2sReturnToSpeaker();
  return true;
}

void installRx(gpio_num_t dataPin) {
  i2s_chan_config_t channel = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  channel.dma_desc_num = 6;
  channel.dma_frame_num = 240;
  if (i2s_new_channel(&channel, nullptr, &g_rx) != ESP_OK) {
    g_rx = nullptr;
    return;
  }

  i2s_std_config_t standard = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(SAMPLE_RATE),
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO),
    .gpio_cfg = {
      .mclk = I2S_GPIO_UNUSED,
      .bclk = static_cast<gpio_num_t>(I2S_BCLK),
      .ws = static_cast<gpio_num_t>(I2S_LRC),
      .dout = I2S_GPIO_UNUSED,
      .din = dataPin,
      .invert_flags = {
        .mclk_inv = false,
        .bclk_inv = false,
        .ws_inv = false,
      },
    },
  };
  standard.slot_cfg.slot_bit_width = I2S_SLOT_BIT_WIDTH_32BIT;

  if (i2s_channel_init_std_mode(g_rx, &standard) != ESP_OK || i2s_channel_enable(g_rx) != ESP_OK) {
    i2s_del_channel(g_rx);
    g_rx = nullptr;
  }
}

void uninstallRx() {
  if (g_rx == nullptr) {
    return;
  }
  i2s_channel_disable(g_rx);
  i2s_del_channel(g_rx);
  g_rx = nullptr;
}

void rxTask(void* /*arg*/) {
  // One MicChunk is ~900 bytes. These used to live on the task stack and
  // tripped the stack guard as soon as the task started (mic enabled in NVS).
  static int16_t raw[256];
  static int16_t mono[128];
  static MicChunk chunks[2];
  static MicChunk tail;

  while (true) {
    if (!g_capture || g_rx == nullptr) {
      g_rxIdle = true;
      ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
      continue;
    }

    g_rxIdle = false;
    size_t bytes = 0;
    const esp_err_t err = i2s_channel_read(g_rx, raw, sizeof(raw), &bytes, pdMS_TO_TICKS(20));
    if (!g_capture) {
      if (g_chunker.finish(tail)) {
        enqueue(tail);
      }
      g_rxIdle = true;
      continue;
    }
    if (err != ESP_OK || bytes < sizeof(int16_t) * 2) {
      continue;
    }

    const size_t frames = bytes / sizeof(int16_t);
    size_t count = 0;
    for (size_t i = 0; i + 1 < frames && count < 128; i += 2) {
      // Philips stereo, 16-bit data in a 32-bit slot: left sample is the high bits.
      mono[count++] = raw[i];
    }
    // One read is at most 128 samples, so it can complete at most one 441-sample chunk.
    const size_t n = g_chunker.push(mono, count, chunks, 2);
    for (size_t i = 0; i < n; i++) {
      enqueue(chunks[i]);
    }
  }
}

constexpr size_t kMicDrainPerPoll = 2;

bool ensureTask() {
  if (g_task != nullptr) {
    return true;
  }
  if (xTaskCreate(rxTask, "mic-rx", 6144, nullptr, 4, &g_task) != pdPASS) {
    g_task = nullptr;
    return false;
  }
  return g_task != nullptr;
}

void drain(size_t limit);

bool startCapture() {
  if (g_holding) {
    return true;
  }
  if (apiBusyHeld()) {
    return false;
  }
  if (!ensureTask()) {
    serialLogPrintln("mic: capture task failed");
    return false;
  }

  stopAllWavPlayback();
  I2S.end();
  pinMode(I2S_DIN, OUTPUT);
  digitalWrite(I2S_DIN, LOW);
  installRx(static_cast<gpio_num_t>(settingsMicDataPin()));
  if (g_rx == nullptr) {
    restoreSpeaker();
    serialLogPrintln("mic: I2S RX failed");
    return false;
  }

  g_chunker.reset();
  portENTER_CRITICAL(&g_ringMux);
  g_ring.head = 0;
  g_ring.count = 0;
  portEXIT_CRITICAL(&g_ringMux);

  i2sTakeForMic();
  apiBusyTryAcquire();
  g_holding = true;
  g_capture = true;
  g_rxIdle = false;
  xTaskNotifyGive(g_task);
  publishEdge(MicEdge::Down);
  return true;
}

void stopCapture() {
  if (!g_holding) {
    return;
  }
  g_capture = false;
  const uint32_t start = millis();
  while (!g_rxIdle && millis() - start < 40) {
    delay(1);
  }
  uninstallRx();
  // rx is stopped, so the ring cannot refill. Send the tail before mic.up.
  drain(kMicRingDepth);
  if (!restoreSpeaker()) {
    // Hold and busy stay until begin succeeds. micPoll retries; a later
    // button edge is not required.
    g_restoreAttemptMs = millis();
    return;
  }
  g_holding = false;
  if (apiBusyHeld()) {
    apiBusyRelease();
  }
  publishEdge(MicEdge::Up);
}

void sendChunk(const MicChunk& chunk) {
  uint8_t frame[2 + kMicChunkSamples * 2];
  frame[0] = static_cast<uint8_t>(chunk.seq & 0xFF);
  frame[1] = static_cast<uint8_t>((chunk.seq >> 8) & 0xFF);
  const size_t pcmBytes = static_cast<size_t>(chunk.count) * sizeof(int16_t);
  memcpy(frame + 2, chunk.samples, pcmBytes);
  const size_t length = 2 + pcmBytes;
  micWsSend(frame, length);
  serialLinkTryEmitMicPcm(frame, length);
}

void drain(size_t limit) {
  MicChunk chunk;
  size_t n = 0;
  while (n < limit && ringPop(chunk)) {
    sendChunk(chunk);
    n++;
  }
}

void onEdge(MicEdge edge) {
  if (edge == MicEdge::Down) {
    stopAllWavPlayback();
    playRequestAbort();
    if (!apiBusyHeld()) {
      playClearAbort();
      startCapture();
    }
    return;
  }
  if (edge == MicEdge::Up) {
    stopCapture();
  }
}

}  // namespace

void micReleasePttPin() {
  stopCapture();
  if (g_buttonPin >= 0) {
    pinMode(g_buttonPin, INPUT);
  }
  g_buttonPin = -1;
  g_dataPin = -1;
}

int micOwnedDataPin() {
  return g_dataPin;
}

int micOwnedPttPin() {
  return g_buttonPin;
}

void micApplyFromSettings() {
  ExtPinClaim claims[kExtPinClaimMaxProviders];
  const size_t n = pinClaimsCollect(g_settings, claims, kExtPinClaimMaxProviders);
  const bool enabled = settingsMic();
  const uint8_t dataPin = settingsMicDataPin();
  const uint8_t pttPin = settingsMicPttPin();
  const bool contested = enabled &&
    (pinClaimsPinIsContested(claims, n, dataPin) || pinClaimsPinIsContested(claims, n, pttPin));

  micReleasePttPin();

  if (!enabled || contested) {
    if (contested) {
      char conflict[96];
      pinClaimsConflict(claims, n, conflict, sizeof(conflict));
      char line[128];
      snprintf(line, sizeof(line), "Extensions: %s — leaving mic idle", conflict);
      serialLogPrintln(line);
    }
    const bool levelHigh = true;
    g_logic.apply(false, levelHigh, static_cast<uint64_t>(esp_timer_get_time()));
    return;
  }

  g_buttonPin = pttPin;
  pinMode(g_buttonPin, INPUT_PULLUP);
  const bool levelHigh = digitalRead(g_buttonPin) == HIGH;
  g_logic.apply(true, levelHigh, static_cast<uint64_t>(esp_timer_get_time()));
  if (!ensureTask()) {
    serialLogPrintln("mic: capture task failed");
    pinMode(g_buttonPin, INPUT);
    g_buttonPin = -1;
    g_dataPin = -1;
    g_logic.apply(false, true, static_cast<uint64_t>(esp_timer_get_time()));
    return;
  }
  g_dataPin = dataPin;
}

void micPoll() {
  // Retry whenever begin left the speaker Failed. startCapture can fail
  // before g_holding is set and never takes the busy lock, so only the
  // held path may release that lock.
  if (i2sOwner() == I2sOwner::Failed &&
      millis() - g_restoreAttemptMs >= kSpeakerRestoreRetryMs) {
    if (g_holding) {
      stopCapture();
    } else {
      g_restoreAttemptMs = millis();
      restoreSpeaker();
    }
  }

  if (g_logic.enabled && g_buttonPin >= 0) {
    const bool levelHigh = digitalRead(g_buttonPin) == HIGH;
    const MicEdge edge = g_logic.poll(levelHigh, static_cast<uint64_t>(esp_timer_get_time()));
    if (edge != MicEdge::None) {
      onEdge(edge);
    }
  }

  if (!g_holding && playAbortRequested() && !apiBusyHeld()) {
    if (g_logic.enabled && g_logic.stableLow) {
      playClearAbort();
      startCapture();
    } else {
      playClearAbort();
    }
  }

  drain(kMicDrainPerPoll);
}
