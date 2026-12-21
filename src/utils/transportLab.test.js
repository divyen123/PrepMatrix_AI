import test from "node:test";
import assert from "node:assert/strict";
import { buildTransportTrace, byteRange, units } from "./transportLab.js";

test("the TCP app rebuilds the text while the UDP app displays the parts it received in arrival order", () => {
  const last = buildTransportTrace({ loss: true, reorder: true }, "A🌐CD").at(-1);
  assert.deepEqual(last.parts, ["A", "🌐", "C", "D"]);
  assert.equal(last.readable.TCP, "A🌐CD");
  assert.equal(last.readable.UDP, "ADC");
  assert.equal(buildTransportTrace({}, "Hi!").at(-1).readable.UDP, "Hi!");
});

test("TCP delivers only contiguous bytes and UDP preserves simulated arrival order for all impairments", () => {
  for (const loss of [false, true]) {
    for (const delay of [false, true]) {
      for (const reorder of [false, true]) {
        const trace = buildTransportTrace({ loss, delay, reorder });
        const arrived = [], tcp = [];
        let bytes = 0;
        for (const [i, f] of trace.entries()) {
          if (i) assert.deepEqual(f.before, trace[i - 1].states);
          if (f.action === "arrive") arrived.push(f.id);
          if (f.action === "arrive" || f.action === "retry") tcp.push(f.id);
          while (tcp.includes(bytes / 100 + 1)) bytes += 100;
          assert.equal(f.bytes, bytes);
          assert.deepEqual(f.datagrams, arrived);
          assert.deepEqual(f.buffered, units.filter(n => tcp.includes(n) && n * 100 > bytes));
          for (const [slot, id] of arrived.entries()) {
            assert.deepEqual(f.states.UDP[id - 1], { status: "delivered", slot });
          }
        }
        const end = trace.at(-1);
        assert.deepEqual(end.datagrams, [1, ...(loss ? [] : [2]), ...(reorder ? [4, 3] : [3, 4])]);
        assert.equal(end.bytes, 400);
        assert.equal(trace.filter(f => f.action === "retry").length, Number(loss));
        assert.equal(trace.filter(f => f.action === "hold").length, Number(delay) + Number(reorder));
        assert.equal(end.action, "idle");
      }
    }
  }
});

test("a timeout replaces the lost TCP range while the UDP loss remains", () => {
  const frames = buildTransportTrace({ loss: true, reorder: true });
  const retry = frames.findIndex(f => f.action === "retry");
  assert.equal(byteRange(2), "101–200");
  assert.equal(frames[retry - 1].bytes, 100);
  assert.deepEqual(frames[retry - 1].buffered, [3, 4]);
  assert.equal(frames[retry].states.TCP[1].status, "delivered");
  assert.equal(frames[retry].states.UDP[1].status, "lost");
  assert.deepEqual(frames[retry].states.UDP, frames[retry - 1].states.UDP);
});
