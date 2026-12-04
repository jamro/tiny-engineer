import assert from "node:assert/strict";
import test from "node:test";

import { socketFault } from "../src/socket_fault.js";

test("socket fault keeps the code and drops a query string", () => {
  const err = new Error("connect ECONNRESET ws://robot.local/play?token=sekret");
  err.code = "ECONNRESET";
  assert.equal(socketFault(err), "ECONNRESET connect ECONNRESET ws://robot.local/play");
  assert.equal(socketFault(null), "");
});
