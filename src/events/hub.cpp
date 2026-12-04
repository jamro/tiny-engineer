#include "events/hub.h"
#include "extensions/mic/mic.h"

#include "actions/dispatch.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <WebSocketsServer.h>
#include <cstring>

#include "animation.h"
#include "api/busy.h"
#include "audio/audio.h"
#include "audio/audio_motion.h"
#include "audio/i2s_lease.h"
#include "audio/play_socket.h"
#include "serial/link.h"
#include "serial_log.h"
#include "settings/settings.h"

namespace {

constexpr uint16_t kEventsPort = 81;
constexpr size_t kMaxClients = 6;
// One eye redraw takes longer than 512 samples (~23 ms at 22050 Hz). HTTP and
// serial /play write this much between ticks so the I2S DMA does not underrun.
constexpr size_t kPlaySliceSamples = 1536;
constexpr uint8_t kNoPlayOwner = 0xFF;
constexpr char kPlayBusy[] = "{\"ok\":false,\"error\":\"busy\"}";
// Longest /play status is the name-error JSON in play_socket.cpp. statusBuf_ is 48.
constexpr size_t kWsStatusMax = 128;
// "token=" plus a fully percent-encoded access token.
constexpr size_t kTokenQueryMax = 6 + SETTINGS_ACCESS_TOKEN_MAX_LEN * 3;

enum class WsRole : uint8_t {
  None = 0,
  Events = 1,
  Mic = 2,
  Play = 3,
};

class DevicePlaySink : public PlaySocketSink {
public:
  bool buttonHeld() override { return i2sOwner() == I2sOwner::Mic; }

  bool tryAcquire() override { return apiBusyTryAcquire(); }

  void release() override { apiBusyRelease(); }

  void lockReleased() override { micPoll(); }

  bool acceptName(const char* name, AnimationId& out) override {
    if (!parseAnimationName(name, out)) {
      return false;
    }
    return out == AnimationId::None || animationIsContinuous(out);
  }

  AnimationId currentPose() override { return getAnimation(); }

  void startPose(AnimationId id) override { setAnimationImmediately(id); }

  void restorePose(AnimationId previous) override {
    setAnimationImmediately(animationIsContinuous(previous) ? previous : AnimationId::None);
  }

  bool preempted() override {
    micPoll();
    return playWriteDecision() == PlayWrite::Preempt;
  }

  void motionBegin(uint32_t nowMs) override { audioMotionBegin(nowMs); }

  void motionFeed(const int16_t* samples, size_t count, uint32_t nowMs) override {
    audioMotionFeed(samples, count, nowMs);
  }

  void motionEnd(uint32_t nowMs) override { audioMotionEnd(nowMs); }

  void writeSamples(const int16_t* samples, size_t count) override {
    writeMonoToSpeaker(samples, count);
  }
};

DevicePlaySink g_playSink;
PlaySocketSession g_play(g_playSink);
uint8_t g_playOwner = kNoPlayOwner;

WebSocketsServer g_ws(kEventsPort);
bool g_started = false;
WsRole g_role[kMaxClients] = {};

template <size_t N>
bool pathIs(const char* url, const char (&path)[N]) {
  if (url == nullptr) {
    return false;
  }
  constexpr size_t n = N - 1;
  if (strncmp(url, path, n) != 0) {
    return false;
  }
  return url[n] == '\0' || url[n] == '?' || url[n] == '#';
}

bool pathIsEvents(const char* url) {
  return pathIs(url, "/events");
}

bool pathIsMic(const char* url) {
  return pathIs(url, "/mic");
}

bool pathIsPlay(const char* url) {
  return pathIs(url, "/play");
}

int hexNibble(char c) {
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

// Percent-decode a token query value. '+' stays '+'. A bad % sequence or a
// decoded length past the token limit rejects the value.
bool percentDecodeToken(const char* value, size_t valueLen, char* out, size_t* outLen) {
  size_t n = 0;
  for (size_t i = 0; i < valueLen;) {
    unsigned char byte = 0;
    if (value[i] == '%') {
      if (i + 2 >= valueLen) {
        return false;
      }
      const int hi = hexNibble(value[i + 1]);
      const int lo = hexNibble(value[i + 2]);
      if (hi < 0 || lo < 0) {
        return false;
      }
      byte = static_cast<unsigned char>((hi << 4) | lo);
      i += 3;
    } else {
      byte = static_cast<unsigned char>(value[i]);
      i += 1;
    }
    if (n >= SETTINGS_ACCESS_TOKEN_MAX_LEN) {
      return false;
    }
    out[n] = static_cast<char>(byte);
    n += 1;
  }
  *outLen = n;
  return true;
}

bool tokenOk(const char* url) {
  if (!settingsAccessTokenSet()) {
    return true;
  }

  if (url == nullptr) {
    return false;
  }

  const char* query = strchr(url, '?');
  if (query == nullptr) {
    return false;
  }

  const char* token = settingsAccessToken();
  const size_t tokenLen = strnlen(token, SETTINGS_ACCESS_TOKEN_MAX_LEN + 1);

  for (const char* p = query + 1; *p != '\0';) {
    const char* amp = strchr(p, '&');
    const size_t partLen = amp != nullptr
      ? static_cast<size_t>(amp - p)
      : strnlen(p, kTokenQueryMax + 1);

    if (partLen > 6 && strncmp(p, "token=", 6) == 0) {
      // Longer than any valid percent-encoded token. Decoding a prefix could
      // match a shorter stored token, so reject the parameter.
      if (partLen > kTokenQueryMax) {
        return false;
      }
      const char* value = p + 6;
      const size_t valueLen = partLen - 6;
      char decoded[SETTINGS_ACCESS_TOKEN_MAX_LEN];
      size_t decodedLen = 0;
      if (!percentDecodeToken(value, valueLen, decoded, &decodedLen)) {
        return false;
      }
      if (decodedLen == tokenLen && memcmp(decoded, token, tokenLen) == 0) {
        return true;
      }
      return false;
    }

    if (amp == nullptr) {
      break;
    }
    p = amp + 1;
  }

  return false;
}

void sendPlayStatus(uint8_t num, const char* status) {
  if (status == nullptr || num >= kMaxClients) {
    return;
  }
  g_ws.sendTXT(num, status, strnlen(status, kWsStatusMax));
}

void notePlayResult(PlaySocketResult result) {
  if (g_playOwner != kNoPlayOwner) {
    sendPlayStatus(g_playOwner, result.status);
  }
  if (!g_play.holding()) {
    g_playOwner = kNoPlayOwner;
  }
}

void onPlayText(uint8_t num, uint8_t* payload, size_t length) {
  if (g_play.holding() && num != g_playOwner) {
    if (num < kMaxClients) {
      g_ws.sendTXT(num, kPlayBusy, sizeof kPlayBusy - 1);
    }
    return;
  }
  const bool wasHolding = g_play.holding();
  if (!wasHolding) {
    g_playOwner = num;
  }
  const PlaySocketResult result = g_play.text(
      reinterpret_cast<const char*>(payload), length, millis());
  if (!wasHolding && g_play.holding()) {
    stopAllWavPlayback();
  }
  notePlayResult(result);
}

void onPlayBinary(uint8_t num, uint8_t* payload, size_t length) {
  if (!g_play.active() || num != g_playOwner) {
    return;
  }
  notePlayResult(g_play.binary(payload, length, millis()));
}

void closePlayOwner(uint8_t num) {
  if (num != g_playOwner) {
    return;
  }
  g_play.close(millis());
  g_playOwner = kNoPlayOwner;
}

void drainPlay() {
  if (!g_play.active()) {
    return;
  }
  const uint32_t now = millis();
  notePlayResult(g_play.drain(kPlaySliceSamples, now));
  if (g_play.active()) {
    notePlayResult(g_play.poll(now));
  }
}

void onWsEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED: {
      const char* url = reinterpret_cast<const char*>(payload);
      WsRole role = WsRole::None;
      if (pathIsEvents(url)) {
        role = WsRole::Events;
      } else if (pathIsMic(url)) {
        role = WsRole::Mic;
      } else if (pathIsPlay(url)) {
        role = WsRole::Play;
      }
      if (role == WsRole::None || !tokenOk(url) || num >= kMaxClients) {
        g_ws.disconnect(num);
        return;
      }
      g_role[num] = role;
      break;
    }
    case WStype_DISCONNECTED:
      if (num < kMaxClients) {
        closePlayOwner(num);
        g_role[num] = WsRole::None;
      }
      break;
    case WStype_TEXT:
      if (num < kMaxClients && g_role[num] == WsRole::Play) {
        onPlayText(num, payload, length);
      }
      break;
    case WStype_BIN:
      if (num < kMaxClients && g_role[num] == WsRole::Play) {
        onPlayBinary(num, payload, length);
      }
      break;
    default:
      break;
  }
}

void playSocketStop() {
  g_play.close(millis());
  g_playOwner = kNoPlayOwner;
}

void playSocketDrain() {
  drainPlay();
}

}  // namespace

void eventsHubBegin() {
  if (g_started) {
    return;
  }

  g_ws.begin();
  g_ws.onEvent(onWsEvent);
  g_started = true;
  serialLogPrintln("Events: ws://*:81/events");
}

void eventsHubEnd() {
  if (!g_started) {
    return;
  }

  playSocketStop();
  g_ws.close();
  g_started = false;
  for (WsRole& role : g_role) {
    role = WsRole::None;
  }
  serialLogPrintln("Events: stopped");
}

void eventsHubPoll() {
  if (!g_started) {
    return;
  }

  g_ws.loop();
  playSocketDrain();
}

void eventsHubDisconnectAll() {
  if (!g_started) {
    return;
  }

  playSocketStop();
  g_ws.disconnect();
  for (WsRole& role : g_role) {
    role = WsRole::None;
  }
}

void publishEvent(const char* type, const char* source) {
  if (type == nullptr || source == nullptr) {
    return;
  }

  JsonDocument doc;
  doc["v"] = 1;
  doc["type"] = type;
  doc["source"] = source;
  doc["ms"] = millis();

  char json[192];
  const size_t len = serializeJson(doc, json, sizeof(json));
  if (len == 0 || len >= sizeof(json)) {
    return;
  }

  if (g_started) {
    for (uint8_t i = 0; i < kMaxClients; i++) {
      if (g_role[i] == WsRole::Events) {
        g_ws.sendTXT(i, json, len);
      }
    }
  }

  serialLinkEmitEvent(json, len);
  actionsDispatch(type);
}

void publishBinary(const uint8_t* data, size_t length) {
  micWsSend(data, length);
}

void micWsSend(const uint8_t* frame, size_t length) {
  if (!g_started || frame == nullptr || length == 0) {
    return;
  }
  for (uint8_t i = 0; i < kMaxClients; i++) {
    if (g_role[i] == WsRole::Mic) {
      g_ws.sendBIN(i, frame, length);
    }
  }
}
