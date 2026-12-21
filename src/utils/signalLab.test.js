import assert from "node:assert/strict";
import test from "node:test";
import { buildSignalTrace } from "./signalLab.js";

test("the signal lesson sends the first UTF-8 byte from most significant bit to least", () => {
  for (const [message, value] of [["A", 65], ["", 0], ["☀", 226], ["hi", 104]]) {
    const { frames } = buildSignalTrace(message);
    assert.equal(frames.length, 12);
    const data = frames[0].signal;
    assert.equal(data.sent.slice(0, 8).join(""), value.toString(2).padStart(8, "0"));
    assert.deepEqual(data.received, data.sent);
    assert.equal(data.sent.reduce((sum, bit) => sum + bit, 0) % 2, 0);
    assert.equal(frames.at(-1).signal.valid, true);
    assert.deepEqual(frames.slice(2, -1).map(f => f.signal.index), [0,1,2,3,4,5,6,7,8]);
  }
});

test("any one bit error, including in the parity position, is detected", () => {
  for (let i = 0; i < 9; i++) {
    const { frames } = buildSignalTrace("C", i);
    const { sent, received, valid } = frames.at(-1).signal;
    assert.equal(sent[8], 1);
    assert.equal(received[i], 1 - sent[i]);
    assert.equal(received.filter((v,j) => v !== sent[j]).length, 1);
    assert.equal(valid, false);
  }
});
