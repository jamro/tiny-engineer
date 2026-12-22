#include <Arduino.h>

#include "api/commands.h"
#include "api/settings_json.h"
#include "display/oled.h"
#include "hardware/rgb.h"
#include "http/handlers.h"
#include "http/request.h"
#include "http/response.h"
#include "http/server.h"
#include "network/wifi_connect.h"
#include "serial_log.h"
#include "settings/settings.h"

#include <cstring>

namespace {

JsonDocument settingsJson() {
  JsonDocument doc;
  doc["ok"] = true;
  apiSettingsJson(doc);
  return doc;
}

}  // namespace

void handleSettingsGet(WebServer& server) {
  sendJson(server, 200, settingsJson());
}

void handleSettingsPost(WebServer& server) {
  JsonDocument body;

  if (!readJsonBody(server, body)) {
    return;
  }

  if (body.size() == 0) {
    sendError(server, 400, "send at least one setting");
    return;
  }

  SettingsPatch patch;
  const String error = apiReadSettingsPatch(body.as<JsonObjectConst>(), patch);

  if (!error.isEmpty()) {
    sendError(server, 400, error.c_str());
    return;
  }

  const ApiResult result = apiSaveSettings(patch);

  if (!result.ok) {
    sendError(server, result.code, result.error);
    return;
  }

  const bool leaveUsbOnly =
    wifiProvisioningMode() && patch.linkMode != nullptr && strcmp(patch.linkMode, "usb") == 0;

  sendJson(server, 200, settingsJson());

  // Mirror Wi‑Fi setup teardown: reply first, then drop the config AP so the
  // browser gets the 200. Clears provisioning so serial unlocks without reboot.
  if (leaveUsbOnly) {
    delay(300);
    wifiStopProvisioningAp();
    stopHttpServer();
    showTextThenIdle("USB-only", "CLI serial");
    setRgb(0, 0, 0);
    serialLogPrintln("USB-only mode: setup AP stopped; use serial CLI");
  }
}

void handleSettingsWifiPut(WebServer& server) {
  JsonDocument body;

  if (!readJsonBody<JsonArrayConst>(server, body)) {
    return;
  }

  bool tested = false;
  const ApiResult result = apiSaveWifiNetworks(body.as<JsonVariantConst>(), tested);

  if (!result.ok) {
    sendError(server, result.code, result.error);
    return;
  }

  JsonDocument reply = settingsJson();

  if (tested) {
    reply["wifi_connect_success"] = true;
    reply["wifi_ip"] = wifiIpText();
    reply["wifi_hostname"] = wifiMdnsHostname();
  }

  sendJson(server, 200, reply);

  if (tested) {
    delay(300);
    wifiStopProvisioningAp();
    showBootIpThenIdle(wifiIpText());
  }
}

void handleSettingsReset(WebServer& server) {
  const ApiResult result = apiFactoryReset();
  if (!result.ok) {
    sendError(server, result.code, result.error);
    return;
  }

  sendJson(server, 200, settingsJson());
}
