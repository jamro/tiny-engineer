#include "http/handlers.h"

#include "api/actions_json.h"
#include "http/request.h"
#include "http/response.h"

namespace {

JsonDocument actionsJson() {
  JsonDocument doc;
  doc["ok"] = true;
  apiActionsJson(doc);
  return doc;
}

}  // namespace

void handleActionsGet(WebServer& server) {
  sendJson(server, 200, actionsJson());
}

void handleActionsPut(WebServer& server) {
  JsonDocument body;
  if (!readJsonBody<JsonObjectConst>(server, body)) {
    return;
  }

  const ApiResult result = apiSaveActions(body["actions"]);
  if (!result.ok) {
    sendError(server, result.code, result.error);
    return;
  }

  sendJson(server, 200, actionsJson());
}

void handleActionsTest(WebServer& server) {
  JsonDocument body;
  if (!readJsonBody<JsonObjectConst>(server, body)) {
    return;
  }

  const ApiResult result = apiTestActions(body["type"]);
  if (!result.ok) {
    sendError(server, result.code, result.error);
    return;
  }

  JsonDocument reply;
  reply["ok"] = true;
  reply["type"] = body["type"];
  sendJson(server, 200, reply);
}
