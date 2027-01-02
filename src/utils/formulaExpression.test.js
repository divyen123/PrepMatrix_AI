import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateFormula,
  formatQuantity,
  formulaLatex,
  formulaSymbols,
  isFormulaSymbol,
  niceTicks,
  parseFormula,
  sampleFormula,
  symbolLatex,
} from "./formulaExpression.js";

const work = (source, values) => evaluateFormula(parseFormula(source), values);

test("works out formulas with the usual order of operations", () => {
  assert.equal(work("2 + 3 * 4"), 14);
  assert.equal(work("(2 + 3) * 4"), 20);
  assert.equal(work("2 ^ 3 ^ 2"), 512);
  assert.equal(work("-3 ^ 2"), -9);
  assert.equal(work("8 / 2 / 2"), 2);
  assert.equal(work("10 - 4 - 3"), 3);
  assert.equal(work("2 ^ -1"), 0.5);
  assert.equal(work("0.5 * m * v^2", { m: 2, v: 3 }), 9);
  assert.equal(work("2v + 3(v - 1)", { v: 4 }), 17);
  assert.equal(work("sqrt(a^2 + b^2)", { a: 3, b: 4 }), 5);
  assert.equal(work("max(a, min(b, 10))", { a: 1, b: 25 }), 10);
  assert.equal(work("log(1000)"), 3);
  assert.ok(Math.abs(work("sin(theta * pi / 180)", { theta: 30 }) - 0.5) < 1e-12);
});

test("reads the symbols people type on paper", () => {
  assert.equal(work("0.5 × m × v²", { m: 2, v: 3 }), 9);
  assert.equal(work("a ÷ b − c", { a: 9, b: 3, c: 1 }), 2);
  assert.equal(work("2 ** 3"), 8);
  assert.ok(Math.abs(work("π * r²", { r: 1 }) - Math.PI) < 1e-12);
});

test("refuses anything that is not a formula, including code", () => {
  for (const source of [
    "", "   ", "2 +", "(2", "2)", "a b c )", "min(1)", "sqrt()", "sqrt(1, 2)", "1 = 1", "a.b", "a[0]",
    "alert(1);", "constructor.constructor('x')()", "__proto__ + 1", "`${1}`", "x => x", "1".repeat(300), "(".repeat(60) + "1" + ")".repeat(60),
    "-".repeat(120) + "1",
  ]) assert.equal(parseFormula(source), null, source.slice(0, 40));
  // An unknown function reads as a name times a bracket, so the name is reported as undeclared.
  assert.deepEqual(formulaSymbols(parseFormula("fetch(1)")), ["fetch"]);
});

test("never reads a value the student did not set", () => {
  assert.ok(Number.isNaN(work("toString", {})));
  assert.ok(Number.isNaN(work("hasOwnProperty + 1", {})));
  assert.ok(Number.isNaN(work("a / b", { a: 1, b: 0 })));
  assert.ok(Number.isNaN(work("sqrt(a)", { a: -1 })));
});

test("lists the letters a formula needs, treating e and pi as constants unless declared", () => {
  assert.deepEqual(formulaSymbols(parseFormula("m * g * h + pi + e")), ["m", "g", "h"]);
  assert.deepEqual(formulaSymbols(parseFormula("e * 2"), ["e"]), ["e"]);
  assert.equal(work("e * 2", { e: 5 }), 10);
  assert.equal(isFormulaSymbol("v_0"), true);
  assert.equal(isFormulaSymbol("θ"), true);
  for (const name of ["sin", "pi", "2x", "a-b", "", "_x", null, "x".repeat(40)]) assert.equal(isFormulaSymbol(name), false);
});

test("samples a graph and leaves gaps where the result is not defined", () => {
  const points = sampleFormula(parseFormula("1 / x"), { x: 1 }, { symbol: "x", min: -1, max: 1 }, 4);
  assert.deepEqual(points.map((point) => point.x), [-1, -0.5, 0, 0.5, 1]);
  assert.deepEqual(points.map((point) => point.y), [-1, -2, null, 2, 1]);
});

test("writes the formula and the worked numbers in textbook notation", () => {
  const energy = parseFormula("0.5 * m * v^2");
  assert.equal(formulaLatex(energy), "0.5\\,m\\,v^{2}");
  assert.equal(formulaLatex(energy, { m: 2, v: 3 }), "0.5 \\times 2 \\times 3^{2}");
  assert.equal(formulaLatex(parseFormula("a / (b + c)")), "\\frac{a}{b + c}");
  assert.equal(formulaLatex(parseFormula("a - (b - c)")), "a - \\left(b - c\\right)");
  assert.equal(formulaLatex(parseFormula("(a + b) * c")), "\\left(a + b\\right)\\,c");
  assert.equal(formulaLatex(parseFormula("v_0 + a * t"), { v_0: 5, a: -2, t: 3 }), "5 + \\left(-2\\right) \\times 3");
  assert.equal(formulaLatex(parseFormula("sqrt(2 * g * h)")), "\\sqrt{2\\,g\\,h}");
  assert.equal(formulaLatex(parseFormula("asin(x) + log(x)")), "\\sin^{-1}\\left(x\\right) + \\log_{10}\\left(x\\right)");
  assert.equal(formulaLatex(parseFormula("(a / b) ^ 2")), "\\left(\\frac{a}{b}\\right)^{2}");
});

test("shows numbers in a formula as written and brackets a large one before raising it", () => {
  assert.equal(formulaLatex(parseFormula("T + 273.15")), "T + 273.15");
  assert.equal(formulaLatex(parseFormula("6.674e-11 * m / r^2")), "\\frac{6.674 \\times 10^{-11}\\,m}{r^{2}}");
  assert.equal(formulaLatex(parseFormula("m * c^2"), { m: 2, c: 3e8 }), "2 \\times \\left(3 \\times 10^{8}\\right)^{2}");
});

test("sets letters, subscripts and Greek names properly", () => {
  assert.equal(symbolLatex("v"), "v");
  assert.equal(symbolLatex("v_0"), "v_{0}");
  assert.equal(symbolLatex("T1"), "T_{1}");
  assert.equal(symbolLatex("theta"), "\\theta");
  assert.equal(symbolLatex("F_net"), "F_{\\mathrm{net}}");
  assert.equal(symbolLatex("KE"), "\\mathrm{KE}");
});

test("puts round steps on a scale", () => {
  assert.deepEqual(niceTicks(0, 430), [0, 200, 400]);
  assert.deepEqual(niceTicks(-4, 32, { cover: true }), [-10, 0, 10, 20, 30, 40]);
  assert.deepEqual(niceTicks(36.5, 39.1, { cover: true }), [36, 37, 38, 39, 40]);
  assert.deepEqual(niceTicks(0, 0.3, { cover: true }), [0, 0.1, 0.2, 0.3]);
  assert.deepEqual(niceTicks(0, 10, { cover: true }), [0, 2.5, 5, 7.5, 10]);
  assert.deepEqual(niceTicks(0, 10, { cover: true, whole: true }), [0, 5, 10]);
  assert.deepEqual(niceTicks(0, 1, { cover: true, whole: true }), [0, 1]);
});

test("keeps readings short and honest", () => {
  assert.equal(formatQuantity(1250.4), "1,250");
  assert.equal(formatQuantity(0.35), "0.35");
  assert.equal(formatQuantity(12.3456), "12.35");
  assert.equal(formatQuantity(Math.sin(Math.PI)), "0");
  assert.equal(formatQuantity(6.674e-11), "6.67 × 10⁻¹¹");
  assert.equal(formatQuantity(3e8), "3 × 10⁸");
  assert.equal(formatQuantity(Number.NaN), "not defined");
});
