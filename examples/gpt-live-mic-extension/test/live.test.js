import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { createLiveSession, pcmFromDelta } from "../src/live.js";

class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.readyState = 0;
    this.sent = [];
    this.closed = false;
  }
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
    this.closed = true;
    this.emit("close");
  }
  open() {
    this.readyState = 1;
    this.emit("open");
  }
}

test("session.start is the first event and a delta becomes PCM", () => {
  const socket = new FakeSocket();
  /** @type {Int16Array | null} */
  let pcm = null;
  const live = createLiveSession({
    apiKey: "sk-test",
    socket,
    onPcm(samples) {
      pcm = samples;
    },
  });
  live.append(Int16Array.from([1, 2]));
  assert.equal(socket.sent.length, 0);
  socket.open();
  assert.equal(socket.sent.length, 1);
  assert.equal(socket.sent[0].type, "session.start");
  assert.equal(socket.sent[0].session.model, "gpt-live-1.1");
  assert.equal(socket.sent[0].session.audio.format.rate, 24000);
  assert.equal(socket.sent[0].session.audio.output.voice, "cedar");
  live.mute();
  live.unmute();
  assert.equal(socket.sent.length, 1);

  socket.emit("message", Buffer.from(JSON.stringify({ type: "session.started" })));
  assert.equal(socket.sent[1].type, "session.input_audio.append");
  assert.equal(socket.sent[2].type, "session.input_audio.mute");
  assert.equal(socket.sent[3].type, "session.input_audio.unmute");
  live.mute();
  assert.equal(socket.sent[4].type, "session.input_audio.mute");

  const bytes = Buffer.alloc(4);
  bytes.writeInt16LE(1, 0);
  bytes.writeInt16LE(-1, 2);
  socket.emit("message", Buffer.from(JSON.stringify({
    type: "session.output_audio.delta",
    delta: bytes.toString("base64"),
  })));
  assert.deepEqual(Array.from(pcmFromDelta(bytes)), [1, -1]);
  assert.deepEqual(Array.from(pcm ?? []), [1, -1]);
});
