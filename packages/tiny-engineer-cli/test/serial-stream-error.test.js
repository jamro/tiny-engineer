import test from "node:test";
import assert from "node:assert/strict";

import { SerialRobotClient } from "../src/robot/serial/client.js";
import { cobsEncodeFrame } from "../src/robot/serial/cobs.js";
import {
  packMessage,
  packStreamPayload,
  SerialMsgType,
  SerialStreamKind,
} from "../src/robot/serial/protocol.js";

test("mic stream kind does not complete a play credit wait", async () => {
  const client = new SerialRobotClient("/dev/null");
  const streamId = 2;
  const seq = 7;
  const creditPromise = client.waitCredit(streamId, seq, 80);
  /** @type {Buffer | null} */
  let pcm = null;
  client.setMicHandler((frame) => {
    pcm = frame;
  });
  /** @type {Buffer | null} */
  let evt = null;
  client.setEventHandler((payload) => {
    evt = payload;
  });

  const chunk = Buffer.alloc(4);
  chunk.writeUInt16LE(seq, 0);
  chunk.writeInt16LE(99, 2);
  const mic = packStreamPayload(streamId, SerialStreamKind.Mic, seq, chunk);
  client._decoder.feed(cobsEncodeFrame(packMessage(SerialMsgType.Stream, 0, mic)));
  assert.equal(client._creditWaiters.length, 1);
  assert.ok(pcm);
  assert.equal(pcm.readInt16LE(2), 99);

  const event = packMessage(SerialMsgType.Evt, 0, '{"v":1,"type":"mic.down"}');
  client._decoder.feed(cobsEncodeFrame(event));
  assert.equal(evt?.toString("utf8"), '{"v":1,"type":"mic.down"}');
  assert.equal(evt?.[0], 0x7b);

  await assert.rejects(creditPromise, /serial credit timed out/);
});

test("waitCredit rejects on stream Error frame with reason text", async () => {
  const client = new SerialRobotClient("/dev/null");

  const streamId = 2;
  const seq = 7;
  const creditPromise = client.waitCredit(streamId, seq, 5000);

  const payload = packStreamPayload(
    streamId,
    SerialStreamKind.Error,
    seq,
    Buffer.from("over credits"),
  );
  const message = packMessage(SerialMsgType.Stream, 0, payload);
  const frame = cobsEncodeFrame(message);

  client._decoder.feed(frame);

  await assert.rejects(creditPromise, (err) => {
    assert.match(String(err.message), /serial play rejected/);
    assert.match(String(err.message), /over credits/);
    return true;
  });
});
