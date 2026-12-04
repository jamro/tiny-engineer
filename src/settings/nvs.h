#pragma once

#include <Arduino.h>
#include <Preferences.h>

constexpr const char* kNs = "te";
constexpr const char* kKeySleep = "sleep_m";
constexpr const char* kKeyHost = "host";
constexpr const char* kKeyVolume = "vol";
constexpr const char* kKeyWelcome = "welcome";
constexpr const char* kKeySerialLog = "serial_log";
constexpr const char* kKeyPushButton = "ext_btn";
constexpr const char* kKeyPushButtonPin = "ext_btn_pin";
constexpr const char* kKeyMic = "ext_mic";
constexpr const char* kKeyMicDataPin = "ext_mic_sd";
constexpr const char* kKeyMicPttPin = "ext_mic_ptt";
constexpr const char* kKeyBtnSndDn = "btn_snd_dn";
constexpr const char* kKeyBtnSndUp = "btn_snd_up";
constexpr const char* kKeyBtnSndClk = "btn_snd_clk";
constexpr const char* kKeyBtnSndDbl = "btn_snd_dbl";
constexpr const char* kKeyBtnSndLng = "btn_snd_lng";
constexpr const char* kKeyContTo = "cont_to";
constexpr const char* kKeyLoading = "loading";
constexpr const char* kKeyEyesStyle = "eyes_sty";
constexpr const char* kKeyAccessTok = "access_tok";
// Single-network keys from older firmware; moved into kKeyWifiNets at boot.
constexpr const char* kKeyWifiSsid = "wifi_ssid";
constexpr const char* kKeyWifiPass = "wifi_pass";
constexpr const char* kKeyWifiNets = "wifi_nets";
constexpr const char* kKeyActions = "actions";
constexpr const char* kKeyServoRanges = "sranges";
constexpr const char* kKeyRgbOrder = "rgb_ord";
constexpr const char* kKeyOledRot = "oled_rot";
constexpr const char* kKeyLinkMode = "link_mode";
constexpr const char* kKeyLcd1602 = "ext_lcd";
constexpr const char* kKeyLcd1602Bl = "ext_lcd_bl";
constexpr const char* kKeyLcd1602Hi = "ext_lcd_hi";
constexpr const char* kKeyLcd1602Boot = "ext_lcd_boot";
constexpr const char* kKeyLcd1602L1 = "ext_lcd_l1";
constexpr const char* kKeyLcd1602L2 = "ext_lcd_l2";
constexpr const char* kKeyLcd1602Last = "ext_lcd_last";
// Three floats (head, neck, body). No key = no face pose.
constexpr const char* kKeyFacePose = "face_pose";

extern Preferences g_settingsPrefs;
