#include "extensions/lcd1602/lcd1602.h"

#include <Arduino.h>
#include <cstring>

#include "extensions/lcd1602/hw.h"
#include "extensions/lcd1602/viewport.h"
#include "serial_log.h"
#include "settings/nvs.h"
#include "settings/settings.h"
#include "sleep.h"

namespace {

constexpr uint32_t kScrollStepMs = 375;
constexpr uint32_t kScrollWrapPauseMs = 750;
// Same target as the wake fade in sleep.cpp. Sleep persists 0 into last;
// boot does not replay that fade.
constexpr uint8_t kFollowSleepWakeBrightness = 100;
constexpr uint8_t kAlignLeft = 0;
constexpr uint8_t kAlignRight = 1;
constexpr uint8_t kAlignCenter = 2;

#pragma pack(push, 1)
struct Lcd1602LastBlobV1 {
  char line1[kLcd1602LineMax + 1];
  char line2[kLcd1602LineMax + 1];
  uint8_t align1;
  uint8_t align2;
  uint8_t brightness;
  uint8_t reserved;
};

struct Lcd1602LastBlob {
  char line1[kLcd1602LineMax + 1];
  char line2[kLcd1602LineMax + 1];
  uint8_t align1;
  uint8_t align2;
  uint8_t brightness;
  uint8_t r;
  uint8_t g;
  uint8_t b;
};
#pragma pack(pop)

static_assert(sizeof(Lcd1602LastBlobV1) == sizeof(Lcd1602LastBlob) - 2, "v1 blob size");

bool g_active = false;
bool g_hwOk = false;
Lcd1602TextState g_text{};
uint8_t g_brightness = SETTINGS_DEFAULT_LCD1602_BRIGHTNESS;
Lcd1602Color g_color{};
size_t g_scrollIndex[2] = {0, 0};
uint32_t g_nextScrollMs[2] = {0, 0};
bool g_atWrapPause[2] = {false, false};

bool g_fadeActive = false;
uint32_t g_fadeStartMs = 0;
uint32_t g_fadeDurationMs = 0;
uint8_t g_fadeFrom = 0;
uint8_t g_fadeTo = 0;

bool g_welcomeOverlay = false;
bool g_welcomePendingApply = false;
// Last-applied text at overlay start; keep queued g_text out of NVS until apply.
Lcd1602TextState g_welcomeStash{};

float easeInOut(float t) {
  return t * t * (3.0f - 2.0f * t);
}

void clearBrightnessFade() {
  g_fadeActive = false;
}

Lcd1602Align alignFromByte(uint8_t value) {
  switch (value) {
    case kAlignRight:
      return Lcd1602Align::Right;
    case kAlignCenter:
      return Lcd1602Align::Center;
    default:
      return Lcd1602Align::Left;
  }
}

uint8_t alignToByte(Lcd1602Align align) {
  switch (align) {
    case Lcd1602Align::Right:
      return kAlignRight;
    case Lcd1602Align::Center:
      return kAlignCenter;
    case Lcd1602Align::Left:
    default:
      return kAlignLeft;
  }
}

void fillWelcomeOverlayLine(uint8_t row, Lcd1602LineState& out) {
  out = Lcd1602LineState{};
  out.align = Lcd1602Align::Center;
  strlcpy(out.text, row == 0 ? "HELLO" : "HUMAN", sizeof(out.text));
}

void renderLine(uint8_t row) {
  if (!g_hwOk) {
    return;
  }

  char cols[kLcd1602Cols + 1];
  if (g_welcomeOverlay) {
    Lcd1602LineState overlay{};
    fillWelcomeOverlayLine(row, overlay);
    lcd1602FormatViewport(overlay, 0, cols);
  } else {
    const Lcd1602LineState& line = row == 0 ? g_text.line1 : g_text.line2;
    lcd1602FormatViewport(line, g_scrollIndex[row], cols);
  }
  lcd1602HwShowLine(row, cols);
}

void renderAll() {
  renderLine(0);
  renderLine(1);
}

void resetScroll(uint8_t row) {
  g_scrollIndex[row] = 0;
  g_atWrapPause[row] = false;
  g_nextScrollMs[row] = millis() + kScrollStepMs;
}

bool lineNeedsScroll(const Lcd1602LineState& line) {
  return strnlen(line.text, sizeof line.text) > kLcd1602Cols;
}

uint8_t scaleChannel(uint8_t channel, uint8_t brightness) {
  return static_cast<uint8_t>((static_cast<uint16_t>(channel) * brightness) / 100);
}

bool applyBacklightHw() {
  const Lcd1602LedKind kind = lcd1602HwLedKind();
  if (kind == Lcd1602LedKind::None) {
    return false;
  }
  if (kind == Lcd1602LedKind::Sn3193) {
    return lcd1602HwSetBrightness(g_brightness);
  }
  return lcd1602HwSetRgbPwm(
    scaleChannel(g_color.r, g_brightness),
    scaleChannel(g_color.g, g_brightness),
    scaleChannel(g_color.b, g_brightness)
  );
}

void persistLast() {
  // Mid-overlay brightness/color must not write queued text before apply.
  const Lcd1602TextState& text =
    (g_welcomeOverlay && g_welcomePendingApply) ? g_welcomeStash : g_text;

  Lcd1602LastBlob blob{};
  strlcpy(blob.line1, text.line1.text, sizeof(blob.line1));
  strlcpy(blob.line2, text.line2.text, sizeof(blob.line2));
  blob.align1 = alignToByte(text.line1.align);
  blob.align2 = alignToByte(text.line2.align);
  blob.brightness = g_brightness;
  blob.r = g_color.r;
  blob.g = g_color.g;
  blob.b = g_color.b;

  if (!g_settingsPrefs.begin(kNs, false)) {
    serialLogPrintln("LCD1602: last NVS open failed");
    return;
  }

  const bool ok =
    g_settingsPrefs.putBytes(kKeyLcd1602Last, &blob, sizeof(blob)) == sizeof(blob);
  g_settingsPrefs.end();

  if (!ok) {
    serialLogPrintln("LCD1602: last NVS write failed");
  }
}

bool loadLast(Lcd1602TextState& text, uint8_t& brightness, Lcd1602Color& color) {
  if (!g_settingsPrefs.begin(kNs, true)) {
    return false;
  }

  Lcd1602LastBlob blob{};
  const size_t got = g_settingsPrefs.isKey(kKeyLcd1602Last)
    ? g_settingsPrefs.getBytes(kKeyLcd1602Last, &blob, sizeof(blob))
    : 0;
  g_settingsPrefs.end();

  if (got != sizeof(Lcd1602LastBlob) && got != sizeof(Lcd1602LastBlobV1)) {
    return false;
  }

  blob.line1[sizeof(blob.line1) - 1] = '\0';
  blob.line2[sizeof(blob.line2) - 1] = '\0';
  strlcpy(text.line1.text, blob.line1, sizeof(text.line1.text));
  strlcpy(text.line2.text, blob.line2, sizeof(text.line2.text));
  text.line1.align = alignFromByte(blob.align1);
  text.line2.align = alignFromByte(blob.align2);
  brightness = blob.brightness > 100 ? SETTINGS_DEFAULT_LCD1602_BRIGHTNESS : blob.brightness;

  if (got == sizeof(Lcd1602LastBlob)) {
    color.r = blob.r;
    color.g = blob.g;
    color.b = blob.b;
  } else {
    color = Lcd1602Color{};
  }
  return true;
}

void applyBrightnessPolicy(bool fromLast, uint8_t lastBrightness, const Lcd1602Color& lastColor) {
  if (fromLast) {
    g_brightness = lastBrightness;
    g_color = lastColor;
  } else {
    g_color = Lcd1602Color{};
    g_brightness = SETTINGS_DEFAULT_LCD1602_BRIGHTNESS;
  }

  // Sleep fade persists brightness 0 into "last". Sleep state does not
  // survive restart, and boot does not replay the wake fade, so an awake
  // enable/boot must not stay dark. Follow-sleep off uses the default
  // level. Follow-sleep on uses the wake level. Leave 0 only while
  // entering or in sleep, so enabling mid-sleep does not flash the panel.
  if (g_brightness == 0) {
    if (!settingsLcd1602BacklightSleep()) {
      g_brightness = SETTINGS_DEFAULT_LCD1602_BRIGHTNESS;
    } else if (!sleepAllowsWakeup()) {
      g_brightness = kFollowSleepWakeBrightness;
    }
  }

  if (g_hwOk) {
    applyBacklightHw();
  }
}

void applyBootContent() {
  const char* mode = settingsLcd1602Boot();
  Lcd1602TextState next{};
  uint8_t lastBrightness = SETTINGS_DEFAULT_LCD1602_BRIGHTNESS;
  Lcd1602Color lastColor{};
  bool haveLast = false;

  if (strcmp(mode, "last") == 0) {
    haveLast = loadLast(next, lastBrightness, lastColor);
  } else if (strcmp(mode, "config") == 0) {
    strlcpy(next.line1.text, settingsLcd1602Line1(), sizeof(next.line1.text));
    strlcpy(next.line2.text, settingsLcd1602Line2(), sizeof(next.line2.text));
  }

  g_text = next;
  resetScroll(0);
  resetScroll(1);

  if (g_hwOk) {
    lcd1602HwClear();
    renderAll();
  }

  applyBrightnessPolicy(haveLast && strcmp(mode, "last") == 0, lastBrightness, lastColor);
}

// applyQueued: normal welcome end / flag-off — persist pending text after apply.
// false: extension disable — discard queue so NVS keeps last-applied only.
void endWelcomeHelloInternal(bool applyQueued) {
  if (!g_welcomeOverlay) {
    return;
  }

  g_welcomeOverlay = false;
  if (g_welcomePendingApply) {
    g_welcomePendingApply = false;
    if (applyQueued) {
      persistLast();
    } else {
      g_text = g_welcomeStash;
    }
  }

  resetScroll(0);
  resetScroll(1);
  renderAll();
}

}  // namespace

bool lcd1602Enabled() {
  return g_active;
}

bool lcd1602HardwareOk() {
  return g_hwOk;
}

void lcd1602FadeBrightnessTo(uint8_t targetPercent, uint32_t durationMs) {
  if (!g_active) {
    return;
  }

  if (targetPercent > 100) {
    targetPercent = 100;
  }

  if (durationMs == 0 || targetPercent == g_brightness) {
    clearBrightnessFade();
    g_brightness = targetPercent;
    // Backlight chip, not LCD — brightness can recover while g_hwOk is still false.
    if (lcd1602HwLedPresent()) {
      applyBacklightHw();
    }
    persistLast();
    return;
  }

  g_fadeFrom = g_brightness;
  g_fadeTo = targetPercent;
  g_fadeStartMs = millis();
  g_fadeDurationMs = durationMs;
  g_fadeActive = true;
}

bool lcd1602PatchNeedsApply(const SettingsPatch& patch) {
  if (patch.lcd1602.has_value() && *patch.lcd1602 != settingsLcd1602()) {
    return true;
  }

  if (patch.lcd1602BacklightSleep.has_value() &&
      *patch.lcd1602BacklightSleep != settingsLcd1602BacklightSleep()) {
    return true;
  }

  if (patch.lcd1602WelcomeHello.has_value() &&
      *patch.lcd1602WelcomeHello != settingsLcd1602WelcomeHello()) {
    return true;
  }

  if (patch.lcd1602Boot != nullptr &&
      strcmp(patch.lcd1602Boot, settingsLcd1602Boot()) != 0) {
    return true;
  }

  if (patch.lcd1602Line1 != nullptr &&
      strcmp(patch.lcd1602Line1, settingsLcd1602Line1()) != 0) {
    return true;
  }

  if (patch.lcd1602Line2 != nullptr &&
      strcmp(patch.lcd1602Line2, settingsLcd1602Line2()) != 0) {
    return true;
  }

  return false;
}

void lcd1602ApplyFromSettings(const SettingsPatch* changed) {
  if (!settingsLcd1602()) {
    // Clear before endWelcome so restore/render cannot issue I2C while disabling.
    // Discard queued overlay text (do not persist) — never applied to the panel.
    g_hwOk = false;
    endWelcomeHelloInternal(false);
    g_active = false;
    clearBrightnessFade();
    lcd1602HwResetLed();
    serialLogPrintln("LCD1602 extension off");
    return;
  }

  if (g_welcomeOverlay && !settingsLcd1602WelcomeHello()) {
    endWelcomeHelloInternal(true);
  }

  const bool wasActive = g_active;
  // Enable / boot / lines / cold apply only — not welcome-hello or backlight-sleep.
  const bool contentRelated = changed == nullptr || !wasActive ||
    changed->lcd1602.has_value() || changed->lcd1602Boot != nullptr ||
    changed->lcd1602Line1 != nullptr || changed->lcd1602Line2 != nullptr;
  const bool backlightSleepRelated =
    changed != nullptr && changed->lcd1602BacklightSleep.has_value();

  g_active = true;

  if (!contentRelated) {
    // Keep runtime / queued text. Stop in-flight sleep/wake fade when
    // follow-sleep turns off so poll cannot finish it to 0 (wake then skips).
    if (backlightSleepRelated && !settingsLcd1602BacklightSleep()) {
      clearBrightnessFade();
      if (g_brightness == 0) {
        g_brightness = SETTINGS_DEFAULT_LCD1602_BRIGHTNESS;
        if (g_hwOk) {
          applyBacklightHw();
        }
      }
    }
    return;
  }

  g_hwOk = lcd1602HwInit();

  if (!g_hwOk) {
    serialLogPrintln("LCD1602 not found at 0x3E");
  } else {
    serialLogPrintln("LCD1602 initialized");
  }

  // Drop any in-flight sleep/wake fade so boot policy is not overwritten.
  clearBrightnessFade();
  applyBootContent();
  if (g_welcomeOverlay) {
    renderAll();
  }
}

void lcd1602Poll() {
  if (!g_active) {
    return;
  }

  const uint32_t now = millis();

  // Fade on backlight readiness, not LCD (g_hwOk). Brightness may recover first.
  if (g_fadeActive && lcd1602HwLedPresent()) {
    const uint32_t elapsed = now - g_fadeStartMs;
    if (elapsed >= g_fadeDurationMs) {
      g_brightness = g_fadeTo;
      clearBrightnessFade();
      applyBacklightHw();
      persistLast();
    } else {
      const float t = easeInOut(
        static_cast<float>(elapsed) / static_cast<float>(g_fadeDurationMs)
      );
      const float from = static_cast<float>(g_fadeFrom);
      const float to = static_cast<float>(g_fadeTo);
      g_brightness = static_cast<uint8_t>(from + (to - from) * t + 0.5f);
      applyBacklightHw();
    }
  }

  if (!g_hwOk || g_welcomeOverlay) {
    return;
  }

  for (uint8_t row = 0; row < 2; row++) {
    const Lcd1602LineState& line = row == 0 ? g_text.line1 : g_text.line2;
    if (!lineNeedsScroll(line)) {
      continue;
    }

    if (static_cast<int32_t>(now - g_nextScrollMs[row]) < 0) {
      continue;
    }

    const size_t len = strnlen(line.text, sizeof line.text);
    const size_t cycle = lcd1602ScrollCycleLen(len);
    g_scrollIndex[row] = (g_scrollIndex[row] + 1) % cycle;
    if (g_scrollIndex[row] == 0) {
      g_atWrapPause[row] = true;
      g_nextScrollMs[row] = now + kScrollWrapPauseMs;
    } else {
      g_atWrapPause[row] = false;
      g_nextScrollMs[row] = now + kScrollStepMs;
    }
    renderLine(row);
  }
}

const Lcd1602TextState& lcd1602TextState() {
  return g_text;
}

uint8_t lcd1602Brightness() {
  return g_brightness;
}

Lcd1602Color lcd1602Color() {
  return g_color;
}

bool lcd1602SetText(const Lcd1602LineState* line1, const Lcd1602LineState* line2) {
  if (!g_active) {
    return false;
  }

  // Presence every update: g_hwOk alone would report success after unplug
  // (HW writes ignore I2C status).
  if (!lcd1602HwPresent()) {
    g_hwOk = false;
    return false;
  }

  if (!g_hwOk) {
    g_hwOk = lcd1602HwInit();
    if (!g_hwOk) {
      return false;
    }
    // Init programs LED modes but not PWM; restore retained backlight.
    applyBacklightHw();
  }

  if (line1 != nullptr) {
    g_text.line1 = *line1;
    resetScroll(0);
  }

  if (line2 != nullptr) {
    g_text.line2 = *line2;
    resetScroll(1);
  }

  if (g_welcomeOverlay) {
    g_welcomePendingApply = true;
    return true;
  }

  renderAll();
  persistLast();
  return true;
}

void lcd1602BeginWelcomeHello() {
  if (!g_active || !settingsLcd1602WelcomeHello()) {
    return;
  }

  if (g_welcomeOverlay) {
    return;
  }

  g_welcomeOverlay = true;
  g_welcomePendingApply = false;
  g_welcomeStash = g_text;
  renderAll();
}

void lcd1602EndWelcomeHello() {
  endWelcomeHelloInternal(true);
}

bool lcd1602ClearText() {
  Lcd1602LineState empty{};
  return lcd1602SetText(&empty, &empty);
}

bool lcd1602SetBrightness(uint8_t percent) {
  if (!g_active) {
    return false;
  }

  if (percent > 100) {
    return false;
  }

  clearBrightnessFade();
  const uint8_t previous = g_brightness;
  g_brightness = percent;
  if (!applyBacklightHw()) {
    g_brightness = previous;
    return false;
  }

  persistLast();
  return true;
}

bool lcd1602SetColor(uint8_t r, uint8_t g, uint8_t b) {
  if (!g_active) {
    return false;
  }

  if (lcd1602HwLedKind() != Lcd1602LedKind::Pca9633) {
    return false;
  }

  // Do not cancel an in-flight sleep/wake fade; reapply base color at current brightness.
  const Lcd1602Color previous = g_color;
  g_color.r = r;
  g_color.g = g;
  g_color.b = b;
  if (!applyBacklightHw()) {
    g_color = previous;
    return false;
  }

  persistLast();
  return true;
}

Lcd1602Align lcd1602ParseAlign(const char* align, bool* ok) {
  if (ok != nullptr) {
    *ok = true;
  }

  if (align == nullptr || align[0] == '\0' || strcmp(align, "left") == 0) {
    return Lcd1602Align::Left;
  }

  if (strcmp(align, "right") == 0) {
    return Lcd1602Align::Right;
  }

  if (strcmp(align, "center") == 0) {
    return Lcd1602Align::Center;
  }

  if (ok != nullptr) {
    *ok = false;
  }
  return Lcd1602Align::Left;
}

const char* lcd1602AlignName(Lcd1602Align align) {
  switch (align) {
    case Lcd1602Align::Right:
      return "right";
    case Lcd1602Align::Center:
      return "center";
    case Lcd1602Align::Left:
    default:
      return "left";
  }
}
