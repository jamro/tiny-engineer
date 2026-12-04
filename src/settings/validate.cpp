#include "settings/settings.h"

#include <cmath>
#include <cstring>

#include "display/eyes/styles/eye_style.h"

bool settingsValidateSleepTimeout(uint32_t sleepTimeoutMin) {
  return sleepTimeoutMin >= SETTINGS_SLEEP_TIMEOUT_MIN_MIN &&
         sleepTimeoutMin <= SETTINGS_SLEEP_TIMEOUT_MAX_MIN;
}

bool settingsValidateHostname(const char* hostname) {
  if (hostname == nullptr) {
    return false;
  }

  const size_t len = strnlen(hostname, SETTINGS_HOSTNAME_MAX_LEN + 1);

  if (len < 1 || len > SETTINGS_HOSTNAME_MAX_LEN) {
    return false;
  }

  if (hostname[0] == '-' || hostname[len - 1] == '-') {
    return false;
  }

  for (size_t i = 0; i < len; i++) {
    const char c = hostname[i];
    const bool ok =
      (c >= 'a' && c <= 'z') ||
      (c >= 'A' && c <= 'Z') ||
      (c >= '0' && c <= '9') ||
      c == '-';

    if (!ok) {
      return false;
    }
  }

  return true;
}

bool settingsValidateVolume(uint8_t volume) {
  return volume <= SETTINGS_VOLUME_MAX;
}

bool settingsValidateContinuousTimeout(uint32_t continuousTimeoutMin) {
  return continuousTimeoutMin >= SETTINGS_CONTINUOUS_TIMEOUT_MIN_MIN &&
         continuousTimeoutMin <= SETTINGS_CONTINUOUS_TIMEOUT_MAX_MIN;
}

bool settingsValidateLoading(const char* loading) {
  if (loading == nullptr) {
    return false;
  }

  return strcmp(loading, "progress") == 0 ||
         strcmp(loading, "sleep_inertia") == 0;
}

bool settingsValidateEyesStyle(const char* eyesStyle) {
  return isRegisteredEyeStyleId(eyesStyle);
}

bool settingsValidateLinkMode(const char* linkMode) {
  if (linkMode == nullptr) {
    return false;
  }

  return linkMode[0] == '\0' ||
         strcmp(linkMode, "wifi") == 0 ||
         strcmp(linkMode, "usb") == 0;
}

bool settingsValidateAccessToken(const char* accessToken) {
  if (accessToken == nullptr) {
    return false;
  }

  const size_t len = strnlen(accessToken, SETTINGS_ACCESS_TOKEN_MAX_LEN + 1);

  if (len > SETTINGS_ACCESS_TOKEN_MAX_LEN) {
    return false;
  }

  // HTTP clients and the server trim header values, so a token that starts or
  // ends with a space could never match the Authorization header.
  if (len > 0 && (accessToken[0] == ' ' || accessToken[len - 1] == ' ')) {
    return false;
  }

  for (size_t i = 0; i < len; i++) {
    const unsigned char c =
      static_cast<unsigned char>(accessToken[i]);

    if (c < 0x20 || c > 0x7E) {
      return false;
    }
  }

  return true;
}

bool settingsValidateWifiSsid(const char* wifiSsid) {
  if (wifiSsid == nullptr) {
    return false;
  }

  const size_t len = strnlen(wifiSsid, SETTINGS_WIFI_SSID_MAX_LEN + 1);

  return len >= 1 && len <= SETTINGS_WIFI_SSID_MAX_LEN;
}

bool settingsValidateWifiPassword(const char* wifiPassword) {
  if (wifiPassword == nullptr) {
    return false;
  }

  return strnlen(wifiPassword, SETTINGS_WIFI_PASSWORD_MAX_LEN + 1) <=
         SETTINGS_WIFI_PASSWORD_MAX_LEN;
}

bool ServoRanges::valid() const {
  for (size_t i = 0; i < SETTINGS_SERVO_COUNT; i++) {
    if (maxs[i] > SETTINGS_SERVO_ANGLE_MAX || mins[i] >= maxs[i]) {
      return false;
    }
  }

  return true;
}

bool settingsValidatePushButtonPin(uint8_t pin) {
  return pin == 6 || pin == 7 || pin == 20 || pin == 21;
}

bool settingsValidateMicPin(uint8_t pin) {
  return settingsValidatePushButtonPin(pin);
}

void settingsRepairMicPins(uint8_t& dataPin, uint8_t& pttPin) {
  if (dataPin == pttPin) {
    dataPin = SETTINGS_DEFAULT_MIC_DATA_PIN;
    pttPin = SETTINGS_DEFAULT_MIC_PTT_PIN;
  }
}

const char* settingsMicPinPatchError(
  const SettingsPatch& patch,
  uint8_t currentData,
  uint8_t currentPtt
) {
  if (patch.micDataPin && !settingsValidateMicPin(*patch.micDataPin)) {
    return "mic_data_pin";
  }

  if (patch.micPttPin && !settingsValidateMicPin(*patch.micPttPin)) {
    return "mic_ptt_pin";
  }

  const uint8_t data = patch.micDataPin.value_or(currentData);
  const uint8_t ptt = patch.micPttPin.value_or(currentPtt);
  if (data == ptt) {
    if (patch.micDataPin && !patch.micPttPin) {
      return "mic_data_pin";
    }
    return "mic_ptt_pin";
  }

  return nullptr;
}

bool settingsValidatePushButtonSound(const char* sound) {
  if (sound == nullptr) {
    return false;
  }

  return strcmp(sound, "none") == 0 ||
         strcmp(sound, "bell") == 0 ||
         strcmp(sound, "click") == 0;
}

bool settingsValidateLcd1602Boot(const char* boot) {
  if (boot == nullptr) {
    return false;
  }

  return strcmp(boot, "none") == 0 ||
         strcmp(boot, "last") == 0 ||
         strcmp(boot, "config") == 0;
}

bool settingsValidateLcd1602Line(const char* line, size_t len) {
  if (line == nullptr) {
    return false;
  }

  if (len > SETTINGS_LCD1602_LINE_MAX_LEN) {
    return false;
  }

  // Reject C0 controls (including embedded NUL) so serial settings.get JSON
  // escaping stays in the 1024-byte sendJsonRes buffer (U+0001 → six escape
  // bytes each) and JSON \u0000 cannot truncate past strlen.
  for (size_t i = 0; i < len; i++) {
    if (static_cast<unsigned char>(line[i]) < 0x20) {
      return false;
    }
  }

  return true;
}

bool settingsValidateLcd1602Line(const char* line) {
  if (line == nullptr) {
    return false;
  }

  return settingsValidateLcd1602Line(
    line, strnlen(line, SETTINGS_LCD1602_LINE_MAX_LEN + 1));
}

bool settingsValidateRgbOrder(const char* rgbOrder) {
  if (rgbOrder == nullptr) {
    return false;
  }

  return strcmp(rgbOrder, "RGB") == 0 ||
         strcmp(rgbOrder, "RBG") == 0 ||
         strcmp(rgbOrder, "GRB") == 0 ||
         strcmp(rgbOrder, "GBR") == 0 ||
         strcmp(rgbOrder, "BRG") == 0 ||
         strcmp(rgbOrder, "BGR") == 0;
}

const char* SettingsPatch::invalidField() const {
  if (sleepTimeoutMin && !settingsValidateSleepTimeout(*sleepTimeoutMin)) {
    return "sleep_timeout";
  }

  if (hostname != nullptr && !settingsValidateHostname(hostname)) {
    return "hostname";
  }

  if (volume && !settingsValidateVolume(*volume)) {
    return "volume";
  }

  if (pushButtonPin && !settingsValidatePushButtonPin(*pushButtonPin)) {
    return "push_button_pin";
  }

  if (micDataPin && !settingsValidateMicPin(*micDataPin)) {
    return "mic_data_pin";
  }

  if (micPttPin && !settingsValidateMicPin(*micPttPin)) {
    return "mic_ptt_pin";
  }

  if (micDataPin && micPttPin && *micDataPin == *micPttPin) {
    return "mic_ptt_pin";
  }

  if (lcd1602Boot != nullptr && !settingsValidateLcd1602Boot(lcd1602Boot)) {
    return "lcd1602_boot";
  }

  if (lcd1602Line1 != nullptr && !settingsValidateLcd1602Line(lcd1602Line1)) {
    return "lcd1602_line1";
  }

  if (lcd1602Line2 != nullptr && !settingsValidateLcd1602Line(lcd1602Line2)) {
    return "lcd1602_line2";
  }

  if (continuousTimeoutMin && !settingsValidateContinuousTimeout(*continuousTimeoutMin)) {
    return "continuous_timeout";
  }

  if (loading != nullptr && !settingsValidateLoading(loading)) {
    return "loading";
  }

  if (eyesStyle != nullptr && !settingsValidateEyesStyle(eyesStyle)) {
    return "eyes_style";
  }

  if (accessToken != nullptr && !settingsValidateAccessToken(accessToken)) {
    return "access_token";
  }

  // Empty stays valid for NVS load / defaults via settingsValidateLinkMode, not for patches.
  if (linkMode != nullptr && (linkMode[0] == '\0' || !settingsValidateLinkMode(linkMode))) {
    return "link_mode";
  }

  if (servoRanges && !servoRanges->valid()) {
    return "servo_mins or servo_maxs";
  }

  if (rgbOrder != nullptr && !settingsValidateRgbOrder(rgbOrder)) {
    return "rgb_order";
  }

  if (facePose && !facePose->valid()) {
    return "face_pose";
  }

  return nullptr;
}

const char* settingsLinkModePatchDenied(
  const char* patchMode,
  const char* currentMode,
  bool provisioned,
  bool inSetupAp
) {
  if (patchMode == nullptr) {
    return nullptr;
  }
  if (inSetupAp) {
    return nullptr;
  }
  if (currentMode != nullptr && strcmp(patchMode, currentMode) == 0) {
    return nullptr;
  }
  if (provisioned || patchMode[0] != '\0') {
    return "link_mode only in setup";
  }
  return nullptr;
}

const char* SettingsPatch::setupOnlyStep() const {
  if (servoRanges) {
    return "servo";
  }

  if (rgbOrder != nullptr) {
    return "rgb";
  }

  if (oledRotate180) {
    return "oled";
  }

  return nullptr;
}

bool FacePose::valid() const {
  if (!set) {
    return true;
  }

  for (const float value : values) {
    if (!std::isfinite(value) || value < -1.0f || value > 1.0f) {
      return false;
    }
  }

  return true;
}
