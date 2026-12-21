import assert from "node:assert/strict";
import test from "node:test";
import { cycleAt, cycles, perMinute } from "./anatomyCycles.js";
import { motionGuide } from "./anatomyGuide.js";

test("cardiac output and minute ventilation use the rate and volume, in L/min", () => {
  assert.equal(perMinute(cycles.heart.defaults), 4.9);
  assert.equal(perMinute(cycles.lungs.defaults), 6);
  for (const { defaults } of Object.values(cycles)) {
    assert.equal(perMinute({ ...defaults, rate: defaults.rate * 2 }), perMinute(defaults) * 2);
    assert.equal(perMinute({ ...defaults, volume: defaults.volume / 2 }), perMinute(defaults) / 2);
  }
});

test("simulator clock loops continuously and all phases can be inspected in the atlas", () => {
  for (const [id, { phases, volumeRange }] of Object.entries(cycles)) {
    for (const volume of volumeRange.slice(0, 2)) {
      const points = Array.from({ length: 1001 }, (_, i) => cycleAt(id, i / 1000, volume));
      assert.equal(points[0].change, 0);
      assert.equal(points.at(-1).change, 0);
      assert.equal(Math.max(...points.map(p => p.change)), volume);
      for (const [i, point] of points.entries()) {
        assert.ok(point.t >= 0 && point.t <= 1);
        assert.ok(point.fraction >= 0 && point.fraction <= 1);
        if (i) assert.ok(Math.abs(point.fraction - points[i - 1].fraction) < .01);
      }
      phases.forEach(({ pin, start }, index) => {
        assert.ok(motionGuide[id].pins[pin]);
        assert.equal(cycleAt(id, start, volume).index, index);
      });
    }
  }
});

test("both isovolumetric phases hold volume constant, with ejection in between", () => {
  const sample = position => cycleAt("heart", position, 80);
  assert.equal(sample(.515).change, 80);
  assert.equal(sample(.56).change, 80);
  assert.ok(sample(.64).change > sample(.8).change);
  assert.equal(sample(.92).change, 0);
  assert.equal(sample(.99).change, 0);
});

test("a deeper breath changes the volume excursion at the same point in the cycle", () => {
  const sample = position => cycleAt("lungs", position, 500);
  assert.equal(sample(.2).change, 250);
  assert.equal(sample(.4).change, 500);
  assert.ok(Math.abs(sample(.7).change - 250) < 1e-8);
  assert.equal(cycleAt("lungs", .2, 800).change, 400);
});
