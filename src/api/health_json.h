#pragma once

#include <ArduinoJson.h>

// Adds the GET /health fields to `doc` (without `ok`); shared by the HTTP and
// serial adapters.
void apiHealthJson(JsonDocument& doc);
