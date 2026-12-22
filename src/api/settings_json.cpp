#include "api/settings_json.h"

#include <algorithm>
#include <optional>

#include "network/wifi_connect.h"
#include "settings/wifi_network_list.h"

namespace {

template <typename T>
bool readField(JsonVariantConst value, std::optional<T>& out) {
  if (!value.is<T>()) {
    return false;
  }

  out = value.as<T>();
  return true;
}

bool readField(JsonVariantConst value, const char*& out) {
  out = value.as<const char*>();
  return out != nullptr;
}

// LCD lines: validate decoded JSON length so embedded \u0000 cannot truncate.
bool readLcd1602LineField(JsonVariantConst value, const char*& out) {
  if (!value.is<JsonString>()) {
    return false;
  }

  const JsonString text = value.as<JsonString>();
  if (text.isNull() || !settingsValidateLcd1602Line(text.c_str(), text.size())) {
    return false;
  }

  out = text.c_str();
  return true;
}

bool readField(JsonVariantConst list, uint8_t (&out)[SETTINGS_SERVO_COUNT]) {
  if (!list.is<JsonArrayConst>() || list.size() != SETTINGS_SERVO_COUNT) {
    return false;
  }

  for (size_t i = 0; i < SETTINGS_SERVO_COUNT; i++) {
    if (!list[i].is<uint8_t>()) {
      return false;
    }

    out[i] = list[i].as<uint8_t>();
  }

  return true;
}

// [] clears the face pose; [head, neck, body] sets it. Range checks run later
// in SettingsPatch::invalidField().
bool readField(JsonVariantConst list, std::optional<FacePose>& out) {
  if (!list.is<JsonArrayConst>()) {
    return false;
  }

  FacePose pose{};

  if (list.size() == 0) {
    out = pose;
    return true;
  }

  if (list.size() != SETTINGS_FACE_POSE_COUNT) {
    return false;
  }

  for (size_t i = 0; i < SETTINGS_FACE_POSE_COUNT; i++) {
    if (!list[i].is<float>()) {
      return false;
    }

    pose.values[i] = list[i].as<float>();
  }

  pose.set = true;
  out = pose;
  return true;
}

}  // namespace

String apiReadSettingsPatch(JsonObjectConst body, SettingsPatch& patch) {
  const char* known[32] = {};
  size_t knownCount = 0;
  const char* wrong = nullptr;

  auto read = [&](const char* key, auto& out) {
    // A missing key keeps the saved value; an explicit null is a wrong type.
    if (body[key].isUnbound()) {
      return;
    }

    known[knownCount++] = key;

    if (wrong == nullptr && !readField(body[key], out)) {
      wrong = key;
    }
  };

  read("sleep_timeout", patch.sleepTimeoutMin);
  read("hostname", patch.hostname);
  read("volume", patch.volume);
  read("welcome", patch.welcome);
  read("serial_log", patch.serialLog);
  read("push_button", patch.pushButton);
  read("push_button_pin", patch.pushButtonPin);
  read("mic", patch.mic);
  read("mic_data_pin", patch.micDataPin);
  read("mic_ptt_pin", patch.micPttPin);
  read("lcd1602", patch.lcd1602);
  read("lcd1602_backlight_sleep", patch.lcd1602BacklightSleep);
  read("lcd1602_welcome_hello", patch.lcd1602WelcomeHello);
  read("lcd1602_boot", patch.lcd1602Boot);

  if (!body["lcd1602_line1"].isUnbound()) {
    known[knownCount++] = "lcd1602_line1";
    if (wrong == nullptr && !readLcd1602LineField(body["lcd1602_line1"], patch.lcd1602Line1)) {
      wrong = "lcd1602_line1";
    }
  }
  if (!body["lcd1602_line2"].isUnbound()) {
    known[knownCount++] = "lcd1602_line2";
    if (wrong == nullptr && !readLcd1602LineField(body["lcd1602_line2"], patch.lcd1602Line2)) {
      wrong = "lcd1602_line2";
    }
  }
  read("continuous_timeout", patch.continuousTimeoutMin);
  read("loading", patch.loading);
  read("eyes_style", patch.eyesStyle);
  read("access_token", patch.accessToken);
  read("link_mode", patch.linkMode);
  read("rgb_order", patch.rgbOrder);
  read("oled_rotate_180", patch.oledRotate180);
  read("face_pose", patch.facePose);

  ServoRanges ranges{};
  read("servo_mins", ranges.mins);
  read("servo_maxs", ranges.maxs);

  for (const JsonPairConst field : body) {
    const auto isKnown = [&](const char* key) { return field.key() == key; };

    if (std::none_of(known, known + knownCount, isKnown)) {
      return String("unknown field ") + field.key().c_str();
    }
  }

  if (wrong != nullptr) {
    return String("invalid ") + wrong;
  }

  const bool hasMins = !body["servo_mins"].isUnbound();

  if (hasMins != !body["servo_maxs"].isUnbound()) {
    return "servo_mins and servo_maxs go together";
  }

  if (hasMins) {
    patch.servoRanges = ranges;
  }

  return "";
}

void apiSettingsJson(JsonDocument& doc) {
  doc["sleep_timeout"] = settingsSleepTimeoutMin();
  doc["hostname"] = settingsHostname();
  doc["volume"] = settingsVolume();
  doc["welcome"] = settingsWelcomeEnabled();
  doc["serial_log"] = settingsSerialLogEnabled();
  doc["push_button"] = settingsPushButton();
  doc["push_button_pin"] = settingsPushButtonPin();
  doc["mic"] = settingsMic();
  doc["mic_data_pin"] = settingsMicDataPin();
  doc["mic_ptt_pin"] = settingsMicPttPin();
  doc["lcd1602"] = settingsLcd1602();
  doc["lcd1602_backlight_sleep"] = settingsLcd1602BacklightSleep();
  doc["lcd1602_welcome_hello"] = settingsLcd1602WelcomeHello();
  doc["lcd1602_boot"] = settingsLcd1602Boot();
  doc["lcd1602_line1"] = settingsLcd1602Line1();
  doc["lcd1602_line2"] = settingsLcd1602Line2();
  doc["continuous_timeout"] = settingsContinuousTimeoutMin();
  doc["loading"] = settingsLoading();
  doc["eyes_style"] = settingsEyesStyle();
  doc["access_token_set"] = settingsAccessTokenSet();
  doc["link_mode"] = settingsLinkMode();
  doc["wifi_configured"] = settingsWifiConfigured();

  JsonArray servoMins = doc["servo_mins"].to<JsonArray>();
  JsonArray servoMaxs = doc["servo_maxs"].to<JsonArray>();

  for (size_t i = 0; i < SETTINGS_SERVO_COUNT; i++) {
    servoMins.add(static_cast<unsigned>(settingsServoMin(i)));
    servoMaxs.add(static_cast<unsigned>(settingsServoMax(i)));
  }

  doc["rgb_order"] = settingsRgbOrder();
  doc["oled_rotate_180"] = settingsOledRotate180();

  const FacePose& face = settingsFacePose();
  JsonArray facePose = doc["face_pose"].to<JsonArray>();

  if (face.set) {
    for (const float value : face.values) {
      facePose.add(value);
    }
  }

  const WifiNetworkList& networks = settingsWifiNetworks();
  JsonArray ssids = doc["wifi_networks"].to<JsonArray>();

  for (size_t i = 0; i < networks.count(); i++) {
    ssids.add(networks.at(i).ssid);
  }

  doc["reboot_required"] = settingsRebootRequired();
}

ApiResult apiSaveWifiNetworks(JsonVariantConst entries, bool& tested) {
  tested = false;

  if (!entries.is<JsonArrayConst>()) {
    return {false, 400, "body must be a JSON array"};
  }

  // An empty list would put the robot in setup AP mode at the next boot;
  // factory reset is the way to clear WiFi.
  if (entries.size() == 0) {
    return {false, 400, "send at least one wifi network"};
  }

  const WifiNetworkList& saved = settingsWifiNetworks();
  WifiNetworkList next;

  for (const JsonVariantConst entry : entries.as<JsonArrayConst>()) {
    const JsonVariantConst passwordField = entry["password"];
    // A missing key keeps the saved password; an explicit null is an error.
    const bool keepsPassword = passwordField.isUnbound();

    if (!entry["ssid"].is<const char*>() ||
        !(keepsPassword || passwordField.is<const char*>())) {
      return {false, 400, "each network needs a string ssid and an optional string password"};
    }

    const char* ssid = entry["ssid"];
    const char* password = keepsPassword ? saved.passwordFor(ssid)
                                         : passwordField.as<const char*>();

    if (password == nullptr) {
      return {false, 400, "password required for a new network"};
    }

    if (!next.add(ssid, password)) {
      return {false, 400, "invalid ssid or password, duplicate ssid, or more than 5 networks"};
    }
  }

  // Outside setup AP mode a test would drop the connection serving an HTTP
  // request, so the list is saved untested.
  const bool test = wifiProvisioningMode();

  if (test && !wifiTestCredentials(next.at(0).ssid, next.at(0).password)) {
    return {false, 400, wifiLastConnectError()};
  }

  if (!saveWifiNetworks(next)) {
    if (test) {
      wifiRestoreProvisioningAp();
    }

    return {false, 400, "save failed"};
  }

  if (test) {
    SettingsPatch mode;
    mode.linkMode = "wifi";
    if (!saveSettings(mode)) {
      return {false, 400, "save failed"};
    }
  }

  tested = test;
  return {true, 200, nullptr};
}
