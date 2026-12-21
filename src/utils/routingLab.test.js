import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_LINKS, linkId, routingFrames } from "./routingLab.js";

test("Dijkstra improves tentative costs and forwards only after choosing the route", () => {
  const frames = routingFrames(INITIAL_LINKS);
  assert.deepEqual(frames[0].path, ["A", "B", "C", "D"]);
  assert.equal(frames[0].cost, 5);
  assert.deepEqual(frames[0].settled, []);
  assert.deepEqual(frames[1].distances, { A: 0, B: 2, C: 6, D: Infinity });
  assert.deepEqual(frames[2].distances, { A: 0, B: 2, C: 3, D: 7 });
  assert.deepEqual(frames[3].distances, { A: 0, B: 2, C: 3, D: 5 });
  const moving = frames.filter(f => f.from !== f.to);
  assert.ok(moving.every(f => f.settled.includes("D")));
  assert.deepEqual(moving.map(f => f.from + f.to), ["AB", "BC", "CD"]);
  assert.equal(frames.at(-1).to, "D");
});

test("editing a metric recomputes the route and permits crossing the bridge in either direction", () => {
  const expensive = { ...INITIAL_LINKS, BC: { cost: 7, up: true } };
  assert.deepEqual(routingFrames(expensive)[0].path, ["A", "B", "D"]);
  const alongCB = { ...INITIAL_LINKS, AB: { cost: 9, up: true }, AC: { cost: 1, up: true }, CD: { cost: 9, up: true } };
  assert.deepEqual(routingFrames(alongCB)[0].path, ["A", "C", "B", "D"]);
  const tied = { ...INITIAL_LINKS, BC: { cost: 3, up: true } };
  assert.deepEqual(routingFrames(tied)[0].path, ["A", "B", "D"]);
});

test("all 32 link failure combinations use the cheapest live route or stop before sending", () => {
  const ids = Object.keys(INITIAL_LINKS);
  for (let mask = 0; mask < 32; mask++) {
    const links = Object.fromEntries(ids.map((id, bit) => [id, {
      cost: INITIAL_LINKS[id].cost, up: Boolean(mask & (1 << bit)),
    }]));
    const frames = routingFrames(links);
    const { path, cost } = frames[0];
    const price = id => links[id].up ? links[id].cost : Infinity;
    const cheapest = Math.min(
      price("AB") + price("BD"), price("AC") + price("CD"),
      price("AB") + price("BC") + price("CD"), price("AC") + price("BC") + price("BD"),
    );
    assert.equal(cost, cheapest);
    if (!Number.isFinite(cheapest)) {
      assert.deepEqual(path, []);
      assert.ok(frames.every(f => !f.from && !f.to));
      assert.match(frames.at(-1).title, /unreachable/);
    } else {
      assert.equal(path.at(0), "A");
      assert.equal(path.at(-1), "D");
      assert.equal(path.slice(1).reduce((sum, node, i) => sum + price(linkId(path[i], node)), 0), cost);
    }
  }
});
