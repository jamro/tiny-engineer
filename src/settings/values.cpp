#include "settings/values.h"

#include "serial_log.h"
#include "servos.h"

SettingsValues g_settings = SettingsValues::defaults();
WifiNetworkList g_wifiNetworks;
ActionList g_actions;
SettingsValues g_bootSettings = g_settings;
bool g_wifiChangedSinceBoot = false;

SettingsValues SettingsValues::defaults() {
  SettingsValues values{};

  values.sleepTimeoutMin = SETTINGS_DEFAULT_SLEEP_TIMEOUT_MIN;
  strlcpy(values.hostname, SETTINGS_DEFAULT_HOSTNAME, sizeof(values.hostname));
  values.volume = SETTINGS_DEFAULT_VOLUME;
  values.welcome = SETTINGS_DEFAULT_WELCOME;
  values.serialLog = SETTINGS_DEFAULT_SERIAL_LOG;
  values.pushButton = SETTINGS_DEFAULT_PUSH_BUTTON;
  values.pushButtonPin = SETTINGS_DEFAULT_PUSH_BUTTON_PIN;
  values.mic = SETTINGS_DEFAULT_MIC;
  values.micDataPin = SETTINGS_DEFAULT_MIC_DATA_PIN;
  values.micPttPin = SETTINGS_DEFAULT_MIC_PTT_PIN;
  strlcpy(
    values.pushButtonSoundDown,
    SETTINGS_DEFAULT_PUSH_BUTTON_SOUND,
    sizeof(values.pushButtonSoundDown)
  );
  strlcpy(
    values.pushButtonSoundUp,
    SETTINGS_DEFAULT_PUSH_BUTTON_SOUND,
    sizeof(values.pushButtonSoundUp)
  );
  strlcpy(
    values.pushButtonSoundClick,
    SETTINGS_DEFAULT_PUSH_BUTTON_SOUND,
    sizeof(values.pushButtonSoundClick)
  );
  strlcpy(
    values.pushButtonSoundDoubleClick,
    SETTINGS_DEFAULT_PUSH_BUTTON_SOUND,
    sizeof(values.pushButtonSoundDoubleClick)
  );
  strlcpy(
    values.pushButtonSoundLongClick,
    SETTINGS_DEFAULT_PUSH_BUTTON_SOUND,
    sizeof(values.pushButtonSoundLongClick)
  );
  values.lcd1602 = SETTINGS_DEFAULT_LCD1602;
  values.lcd1602BacklightSleep = SETTINGS_DEFAULT_LCD1602_BACKLIGHT_SLEEP;
  values.lcd1602WelcomeHello = SETTINGS_DEFAULT_LCD1602_WELCOME_HELLO;
  strlcpy(values.lcd1602Boot, SETTINGS_DEFAULT_LCD1602_BOOT, sizeof(values.lcd1602Boot));
  values.lcd1602Line1[0] = '\0';
  values.lcd1602Line2[0] = '\0';
  values.continuousTimeoutMin = SETTINGS_DEFAULT_CONTINUOUS_TIMEOUT_MIN;
  strlcpy(values.loading, SETTINGS_DEFAULT_LOADING, sizeof(values.loading));
  strlcpy(values.eyesStyle, SETTINGS_DEFAULT_EYES_STYLE, sizeof(values.eyesStyle));
  strlcpy(values.accessToken, SETTINGS_DEFAULT_ACCESS_TOKEN, sizeof(values.accessToken));
  strlcpy(values.linkMode, SETTINGS_DEFAULT_LINK_MODE, sizeof(values.linkMode));

  for (size_t i = 0; i < SETTINGS_SERVO_COUNT; i++) {
    values.servoRanges.mins[i] = static_cast<uint8_t>(SERVO_SPECS[i].min);
    values.servoRanges.maxs[i] = static_cast<uint8_t>(SERVO_SPECS[i].max);
  }

  strlcpy(values.rgbOrder, SETTINGS_DEFAULT_RGB_ORDER, sizeof(values.rgbOrder));
  values.oledRotate180 = SETTINGS_DEFAULT_OLED_ROTATE_180;
  values.facePose = FacePose{};
  return values;
}

void SettingsValues::apply(const SettingsPatch& patch) {
  sleepTimeoutMin = patch.sleepTimeoutMin.value_or(sleepTimeoutMin);
  volume = patch.volume.value_or(volume);
  welcome = patch.welcome.value_or(welcome);
  serialLog = patch.serialLog.value_or(serialLog);
  pushButton = patch.pushButton.value_or(pushButton);
  pushButtonPin = patch.pushButtonPin.value_or(pushButtonPin);
  mic = patch.mic.value_or(mic);
  micDataPin = patch.micDataPin.value_or(micDataPin);
  micPttPin = patch.micPttPin.value_or(micPttPin);
  lcd1602 = patch.lcd1602.value_or(lcd1602);
  lcd1602BacklightSleep = patch.lcd1602BacklightSleep.value_or(lcd1602BacklightSleep);
  lcd1602WelcomeHello = patch.lcd1602WelcomeHello.value_or(lcd1602WelcomeHello);
  continuousTimeoutMin = patch.continuousTimeoutMin.value_or(continuousTimeoutMin);
  servoRanges = patch.servoRanges.value_or(servoRanges);
  oledRotate180 = patch.oledRotate180.value_or(oledRotate180);
  facePose = patch.facePose.value_or(facePose);

  if (patch.hostname != nullptr) {
    strlcpy(hostname, patch.hostname, sizeof(hostname));
  }

  if (patch.loading != nullptr) {
    strlcpy(loading, patch.loading, sizeof(loading));
  }

  if (patch.eyesStyle != nullptr) {
    strlcpy(eyesStyle, patch.eyesStyle, sizeof(eyesStyle));
  }

  if (patch.accessToken != nullptr) {
    strlcpy(accessToken, patch.accessToken, sizeof(accessToken));
  }

  if (patch.linkMode != nullptr) {
    strlcpy(linkMode, patch.linkMode, sizeof(linkMode));
  }

  if (patch.rgbOrder != nullptr) {
    strlcpy(rgbOrder, patch.rgbOrder, sizeof(rgbOrder));
  }

  if (patch.lcd1602Boot != nullptr) {
    strlcpy(lcd1602Boot, patch.lcd1602Boot, sizeof(lcd1602Boot));
  }

  if (patch.lcd1602Line1 != nullptr) {
    strlcpy(lcd1602Line1, patch.lcd1602Line1, sizeof(lcd1602Line1));
  }

  if (patch.lcd1602Line2 != nullptr) {
    strlcpy(lcd1602Line2, patch.lcd1602Line2, sizeof(lcd1602Line2));
  }
}

void SettingsValues::log(const char* prefix) const {
  if (!serialLog) {
    return;
  }

  const ServoRanges& r = servoRanges;
  char face[48] = "unset";

  if (facePose.set) {
    snprintf(
      face,
      sizeof(face),
      "%.2f,%.2f,%.2f",
      facePose.values[0],
      facePose.values[1],
      facePose.values[2]
    );
  }

  char line[640];
  snprintf(
    line,
    sizeof(line),
    "%s sleep_timeout=%umin hostname=%s volume=%u welcome=%s serial_log=on "
    "push_button=%s push_button_pin=%u mic=%s mic_data_pin=%u mic_ptt_pin=%u "
    "lcd1602=%s lcd1602_boot=%s actions=%u "
    "continuous_timeout=%umin loading=%s eyes_style=%s "
    "access_token=%s link_mode=%s wifi_networks=%u servos=%u-%u;%u-%u;%u-%u;%u-%u;%u-%u "
    "rgb_order=%s oled_rotate_180=%s face_pose=%s",
    prefix,
    static_cast<unsigned>(sleepTimeoutMin),
    hostname,
    volume,
    welcome ? "on" : "off",
    pushButton ? "on" : "off",
    static_cast<unsigned>(pushButtonPin),
    mic ? "on" : "off",
    static_cast<unsigned>(micDataPin),
    static_cast<unsigned>(micPttPin),
    lcd1602 ? "on" : "off",
    lcd1602Boot,
    static_cast<unsigned>(g_actions.count()),
    static_cast<unsigned>(continuousTimeoutMin),
    loading,
    eyesStyle,
    accessToken[0] != '\0' ? "set" : "unset",
    linkMode[0] != '\0' ? linkMode : "(none)",
    static_cast<unsigned>(g_wifiNetworks.count()),
    r.mins[0], r.maxs[0], r.mins[1], r.maxs[1], r.mins[2], r.maxs[2], r.mins[3], r.maxs[3],
    r.mins[4], r.maxs[4],
    rgbOrder,
    oledRotate180 ? "on" : "off",
    face
  );
  serialLogPrintln(line);
}
