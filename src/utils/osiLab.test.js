import test from "node:test";
import assert from "node:assert/strict";
import { buildOsiTrace } from "./osiLab.js";

test("the same message moves down all seven OSI layers and back up", () => {
  const trace = buildOsiTrace("Hi 🌐");
  assert.deepEqual(trace.map(f => f.number), [7,6,5,4,3,2,1,1,2,3,4,5,6,7]);
  assert.deepEqual(trace.slice(0,7).map(f => f.size), [7,7,7,15,35,64,64]);
  assert.equal(new Set(trace.map(f => f.title)).size, 14);
  for (const [i, frame] of trace.entries()) {
    assert.equal(frame.sending, i < 7);
    assert.equal(frame.text, "Hi 🌐");
    assert.deepEqual(frame.fields, trace.at(-1-i).fields);
    assert.ok(frame.description && frame.layer.name && frame.unit);
    assert.ok(frame.action);
    assert.equal(frame.delivered, i === 13);
  }
});

test("Ethernet pads only the short IP packets, outside the IP and UDP lengths", () => {
  for (const length of [0, 1, 17, 18, 19, 24]) {
    const trace = buildOsiTrace("X".repeat(length));
    assert.equal(trace[3].size, length + 8);
    assert.equal(trace[4].size, length + 28);
    assert.equal(trace[5].size, Math.max(64, length + 46));
    assert.equal(trace[5].fields.find(f => f.label === "Padding")?.size ?? 0, Math.max(0, 18 - length));
    assert.equal(trace.at(-1).size, length);
  }
});
