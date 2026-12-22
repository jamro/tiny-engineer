#include <Arduino.h>

#include "api/health_json.h"
#include "firmware_version.h"
#include "http/handlers.h"
#include "http/response.h"
#include "network/wifi_connect.h"
#include "settings/settings.h"

void handleAuth(WebServer& server) {
  JsonDocument body;
  body["ok"] = true;
  body["version"] = FW_VERSION;
  body["required"] = settingsAccessTokenSet();
  body["wifi_configured"] = settingsWifiConfigured();
  body["link_mode"] = settingsLinkMode();
  body["provisioning"] = wifiProvisioningMode();
  sendJson(server, 200, body);
}

void handleHealth(WebServer& server) {
  JsonDocument body;
  body["ok"] = true;
  apiHealthJson(body);
  sendJson(server, 200, body);
}
