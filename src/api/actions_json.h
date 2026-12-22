#pragma once

#include <ArduinoJson.h>

#include "api/commands.h"

// JSON shapes for the Actions list, shared by the HTTP and serial adapters.

// Adds the saved list to `doc` as `actions` (without `ok`).
void apiActionsJson(JsonDocument& doc);

// Replaces the saved list with `actions` ([{on, do, sound | anim}]).
ApiResult apiSaveActions(JsonVariantConst actions);

// Runs the saved rules that match the event `type`, without publishing an event.
ApiResult apiTestActions(JsonVariantConst type);
