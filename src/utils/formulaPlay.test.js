import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateFormula, formulaLatex, parseFormula } from "./formulaExpression.js";
import { aimAt, pickTarget, snapVariable, sweepValue } from "./formulaPlay.js";

const mass = { symbol: "m", min: 1, max: 20, step: 1 };
const speed = { symbol: "v", min: 0, max: 20, step: 0.5 };
const energy = parseFormula("0.5 * m * v^2");
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test("a sweep visits both ends and comes home", () => {
  assert.equal(sweepValue(mass, 5, 0), 5);
  assert.equal(sweepValue(mass, 5, 1), 5);
  const visited = Array.from({ length: 401 }, (_, index) => sweepValue(mass, 5, index / 400));
  assert.equal(Math.max(...visited), 20);
  assert.equal(Math.min(...visited), 1);
  visited.slice(1).forEach((value, index) => assert.ok(Math.abs(value - visited[index]) <= 1, "never jumps"));
  assert.equal(sweepValue(mass, 5, 7), 5);
});

test("sliders only stand on their steps", () => {
  assert.equal(snapVariable(speed, 7.3), 7.5);
  assert.equal(snapVariable(speed, 99), 20);
  assert.equal(snapVariable({ min: 0, max: 1, step: 0.1 }, 0.30000000000000004), 0.3);
});

test("a target can always be reached, and is never the result on show", () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const values = { m: 4, v: 5 };
    const target = pickTarget(energy, [mass, speed], values, seeded(seed * 97));
    assert.notEqual(aimAt(target, evaluateFormula(energy, values)), "hit");
    let reached = false;
    for (let m = 1; m <= 20 && !reached; m += 1) for (let v = 0; v <= 20; v += 0.5) if (aimAt(target, 0.5 * m * v ** 2) === "hit") reached = true;
    assert.ok(reached, `${target.value}`);
  }
});

test("says which way to go, and gives no target to a formula that cannot change", () => {
  const target = { value: 100, reach: 400 };
  assert.deepEqual([50, 97, 100, 103, 150, NaN].map((result) => aimAt(target, result)), ["low", "hit", "hit", "hit", "high", "off"]);
  assert.equal(pickTarget(parseFormula("m * 0 + 3"), [mass], { m: 2 }, seeded(5)), null);
  assert.equal(pickTarget(parseFormula("sqrt(0 - m)"), [mass], { m: 2 }, seeded(5)), null);
});

test("variables can be marked wherever they appear", () => {
  const mark = (name, text) => `<${name}:${text}>`;
  assert.equal(formulaLatex(energy, null, mark), "0.5\\,<m:m>\\,<v:v>^{2}");
  assert.equal(formulaLatex(energy, { m: 4, v: 5 }, mark), "0.5 \\times <m:4> \\times <v:5>^{2}");
  assert.equal(formulaLatex(energy), "0.5\\,m\\,v^{2}");
});
