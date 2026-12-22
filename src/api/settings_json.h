#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>

#include "api/commands.h"
#include "settings/settings.h"

// JSON shapes for settings, shared by the HTTP and serial adapters.

// Adds every saved setting to `doc`, in the GET /settings shape (without `ok`).
void apiSettingsJson(JsonDocument& doc);

// Fills the patch from the body. Returns the 400 message, or an empty string
// when every field is known and has the right JSON type. The patch keeps
// pointers into `body`.
String apiReadSettingsPatch(JsonObjectConst body, SettingsPatch& patch);

// Replaces the saved WiFi networks with `entries` ([{ssid, password?}]; a
// missing password keeps the saved one). In setup AP mode the first network is
// tested first and `tested` is set; the caller then owns the AP teardown.
ApiResult apiSaveWifiNetworks(JsonVariantConst entries, bool& tested);
