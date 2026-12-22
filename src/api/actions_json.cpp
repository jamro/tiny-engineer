#include "api/actions_json.h"

#include <cstring>

#include "actions/action.h"
#include "actions/action_list.h"
#include "actions/dispatch.h"
#include "settings/settings.h"

namespace {

bool parseActionRow(JsonObjectConst obj, ActionEntry& out, const char*& error) {
  out = ActionEntry{};

  if (!obj["on"].is<const char*>() || !obj["do"].is<const char*>()) {
    error = "each action needs string on and do";
    return false;
  }

  const char* on = obj["on"];
  const char* doName = obj["do"];
  if (on == nullptr || doName == nullptr || on[0] == '\0') {
    error = "each action needs string on and do";
    return false;
  }
  if (strnlen(on, ACTIONS_ON_MAX_LEN + 1) > ACTIONS_ON_MAX_LEN) {
    error = "invalid on pattern";
    return false;
  }

  strncpy(out.on, on, ACTIONS_ON_MAX_LEN);
  out.on[ACTIONS_ON_MAX_LEN] = '\0';

  if (!actionsParseDo(doName, out.doKind)) {
    error = "invalid do";
    return false;
  }

  switch (out.doKind) {
    case ActionDo::Sound: {
      if (!obj["sound"].is<const char*>() ||
          !actionsParseSound(obj["sound"], out.sound)) {
        error = "sound action needs sound bell or click";
        return false;
      }
      break;
    }
    case ActionDo::Anim: {
      if (!obj["anim"].is<const char*>()) {
        error = "anim action needs string anim";
        return false;
      }
      const char* anim = obj["anim"];
      if (anim == nullptr || anim[0] == '\0' ||
          strnlen(anim, ACTIONS_ANIM_MAX_LEN + 1) > ACTIONS_ANIM_MAX_LEN) {
        error = "invalid anim name";
        return false;
      }
      strncpy(out.anim, anim, ACTIONS_ANIM_MAX_LEN);
      out.anim[ACTIONS_ANIM_MAX_LEN] = '\0';
      break;
    }
  }

  if (!actionsValidateEntry(out)) {
    error = "invalid action";
    return false;
  }
  return true;
}

}  // namespace

void apiActionsJson(JsonDocument& doc) {
  JsonArray list = doc["actions"].to<JsonArray>();
  const ActionList& actions = settingsActions();

  for (size_t i = 0; i < actions.count(); i++) {
    const ActionEntry& entry = actions.at(i);
    JsonObject row = list.add<JsonObject>();
    row["on"] = entry.on;
    row["do"] = actionsDoName(entry.doKind);

    switch (entry.doKind) {
      case ActionDo::Sound:
        row["sound"] = actionsSoundName(entry.sound);
        break;
      case ActionDo::Anim:
        row["anim"] = entry.anim;
        break;
    }
  }
}

ApiResult apiSaveActions(JsonVariantConst actions) {
  if (!actions.is<JsonArrayConst>()) {
    return {false, 400, "body must include actions array"};
  }

  const JsonArrayConst rows = actions.as<JsonArrayConst>();
  if (rows.size() > ACTIONS_MAX) {
    return {false, 400, "more than 16 actions"};
  }

  ActionList next;
  for (JsonObjectConst row : rows) {
    ActionEntry entry{};
    const char* error = nullptr;
    if (!parseActionRow(row, entry, error) || !next.add(entry)) {
      return {false, 400, error != nullptr ? error : "invalid action"};
    }
  }

  if (!saveActions(next)) {
    return {false, 500, "save failed"};
  }

  return {true, 200, nullptr};
}

ApiResult apiTestActions(JsonVariantConst type) {
  if (!type.is<const char*>()) {
    return {false, 400, "missing type"};
  }

  const char* name = type;
  if (name == nullptr || name[0] == '\0') {
    return {false, 400, "missing type"};
  }

  actionsDispatch(name);
  return {true, 200, nullptr};
}
