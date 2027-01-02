import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_VISUALS, visualItem as item } from "../../server/test-fixtures/sampleVisuals.js";
import { evaluateFormula, parseFormula } from "./formulaExpression.js";
import {
  CHAT_VISUAL_KINDS,
  NOTEBOOK_VISUAL_KINDS,
  normalizeStudyVisual,
  normalizeTopicVisuals,
  studyVisualLines,
  topicsWithoutVisuals,
} from "./studyVisual.js";

test("keeps every kind of visual and cleaning it twice changes nothing", () => {
  assert.deepEqual(Object.keys(SAMPLE_VISUALS).toSorted(), [...CHAT_VISUAL_KINDS].toSorted());
  for (const [kind, sample] of Object.entries(SAMPLE_VISUALS)) {
    const visual = normalizeStudyVisual(sample);
    assert.equal(visual?.kind, kind);
    assert.deepEqual(normalizeStudyVisual(visual), visual, kind);
    assert.deepEqual(normalizeStudyVisual(JSON.parse(JSON.stringify(visual))), visual, kind);
  }
});

test("notebooks accept teaching visuals only", () => {
  for (const kind of ["chart", "diagram"]) {
    assert.equal(normalizeStudyVisual(SAMPLE_VISUALS[kind], { kinds: NOTEBOOK_VISUAL_KINDS }), null);
  }
});

test("drops the unused fields the AI must send and cleans its text", () => {
  const visual = normalizeStudyVisual({
    ...SAMPLE_VISUALS.steps, title: "  **Enqueue**\n in `C` ", expression: "", columns: [], rows: [], variables: [], onclick: "alert(1)",
  });
  assert.deepEqual(Object.keys(visual), ["kind", "title", "tip", "items"]);
  assert.equal(visual.title, "Enqueue in C");
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.cycle, title: "" }).title, "How it repeats");
});

test("refuses a process with missing or too many stages instead of cutting it short", () => {
  const many = Array.from({ length: 11 }, (_, index) => item(`Stage ${index + 1}`));
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.steps, items: many }), null);
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.steps, items: many.slice(0, 2) }).items.length, 2);
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.steps, items: many.slice(0, 1) }), null);
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.cycle, items: many.slice(0, 2) }), null);
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.cycle, items: many.slice(0, 9) }), null);
  // A timeline entry without a date cannot be placed.
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.timeline, items: many.slice(0, 4) }), null);
});

test("keeps only complete comparison rows", () => {
  const sample = SAMPLE_VISUALS.comparison;
  const visual = normalizeStudyVisual({ ...sample, rows: [...sample.rows, { aspect: "Cost", cells: ["High"] }, { aspect: "", cells: ["a", "b"] }] });
  assert.equal(visual.rows.length, 2);
  assert.equal(normalizeStudyVisual({ ...sample, columns: ["Only one"] }), null);
  assert.deepEqual(normalizeStudyVisual({ ...sample, columns: ["Property", ...sample.columns] }).columns, sample.columns);
  assert.equal(normalizeStudyVisual({ ...sample, rows: sample.rows.slice(0, 1) }), null);
});

test("a formula must work at its starting values and use every slider", () => {
  const sample = SAMPLE_VISUALS.formula;
  const unused = { symbol: "g", label: "Gravity", unit: "", min: 1, max: 20, step: 1, value: 9.8 };
  assert.deepEqual(normalizeStudyVisual({ ...sample, variables: [...sample.variables, unused] }).variables.map((row) => row.symbol), ["m", "v"]);
  for (const change of [
    { expression: "0.5 * m * v^2 * k" },
    { expression: "alert(1)" },
    { expression: "9.8 * 2" },
    { expression: "m / (v - 5)" },
    { expression: "sqrt(0 - m * v - 1)" },
    { expression: "m * v - v * m" },
    { variables: [] },
    { variables: [sample.variables[0], { ...sample.variables[1], max: -1 }] },
    { variables: [sample.variables[0], sample.variables[0], sample.variables[1]] },
  ]) assert.equal(normalizeStudyVisual({ ...sample, ...change }), null, JSON.stringify(change).slice(0, 60));
});

test("reads a formula however the AI writes its power and its equals sign", () => {
  for (const expression of ["0.5 * m * v ** 2", "E = 0.5 * m * v^2", "kinetic energy = 0.5*m*v**2"]) {
    const visual = normalizeStudyVisual({ ...SAMPLE_VISUALS.formula, expression });
    assert.equal(evaluateFormula(parseFormula(visual?.expression), { m: 2, v: 3 }), 9, expression);
  }
});

test("writes a value that cannot change into the formula instead of refusing it", () => {
  const fixed = (symbol, value, range = value) => ({ symbol, label: symbol, unit: "", min: range, max: range, step: 0, value });
  const time = { symbol: "t", label: "Time", unit: "s", min: 0, max: 10, step: 0.1, value: 2 };
  const read = (expression, ...constants) => normalizeStudyVisual({ ...SAMPLE_VISUALS.formula, expression, variables: [...constants, time] });
  assert.equal(read("0.5 * g * t^2", fixed("g", 9.81)).expression, "0.5 * 9.81 * t^2");
  assert.deepEqual(read("0.5 * g * t^2", fixed("g", 9.81, 0)).variables.map((row) => row.symbol), ["t"]);
  assert.equal(read("2g t + gt0", fixed("g", 9.81), fixed("gt0", -3)).expression, "2(9.81) t + (-3)");
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.formula, variables: SAMPLE_VISUALS.formula.variables.map((row) => ({ ...row, max: row.min })) }), null);
});

test("sliders start where the AI said and stop on round numbers", () => {
  const slider = (min, max, step, value) => {
    const visual = normalizeStudyVisual({ ...SAMPLE_VISUALS.formula, expression: "2 * x", variables: [{ symbol: "x", label: "X", unit: "m/s^2", min, max, step, value }] });
    assert.deepEqual(normalizeStudyVisual(visual), visual);
    const [row] = visual.variables;
    return [row.min, row.max, row.step, row.value];
  };
  assert.deepEqual(slider(0, 240, 5, 12), [0, 240, 1, 12]);
  assert.deepEqual(slider(0.1, 1000, 0.1, 10), [10, 1000, 10, 10]);
  assert.deepEqual(slider(0.1, 30, 0.5, 5), [0.5, 30, 0.5, 5]);
  assert.deepEqual(slider(0, 20, 0.1, 9.81), [0, 20, 0.1, 9.8]);
  assert.deepEqual(slider(-10, 10, 1, -3), [-10, 10, 1, -3]);
  assert.deepEqual(slider(273.15, 373.15, 1, 298.15), [274, 373, 1, 298]);
  assert.equal(normalizeStudyVisual({ ...SAMPLE_VISUALS.formula, resultUnit: "kg m^2 s^-1" }).resultUnit, "kg m\u00b2 s\u207b\u00b9");
});

test("repairs slider steps and keeps the starting value on the slider", () => {
  const [mass, speed] = SAMPLE_VISUALS.formula.variables;
  const visual = normalizeStudyVisual({
    ...SAMPLE_VISUALS.formula,
    variables: [{ ...mass, step: 0, value: 500 }, { ...speed, step: 50, value: 7.03 }],
  });
  assert.deepEqual(visual.variables.map(({ step, value }) => ({ step, value })), [{ step: 0.2, value: 20 }, { step: 0.2, value: 7 }]);
});

test("a chart needs matching finite numbers, and a pie needs parts of one whole", () => {
  const sample = SAMPLE_VISUALS.chart;
  assert.equal(normalizeStudyVisual({ ...sample, chartType: "radar" }), null);
  assert.equal(normalizeStudyVisual({ ...sample, series: [{ name: "Wait", values: [14] }] }), null);
  assert.equal(normalizeStudyVisual({ ...sample, series: [{ name: "Wait", values: [14, null] }] }), null);
  assert.equal(normalizeStudyVisual({ ...sample, series: [{ name: "Wait", values: ["14", "8"] }] }).series[0].values[0], 14);
  assert.equal(normalizeStudyVisual({ ...sample, chartType: "pie" }).chartType, "pie");
  assert.equal(normalizeStudyVisual({ ...sample, chartType: "pie", series: [{ name: "Wait", values: [-1, 8] }] }), null);
  assert.equal(normalizeStudyVisual({ ...sample, chartType: "pie", series: [{ name: "Wait", values: [0, 0] }] }), null);
});

test("a diagram drops broken links and refuses one with nothing connected", () => {
  const sample = SAMPLE_VISUALS.diagram;
  const visual = normalizeStudyVisual({ ...sample, edges: [...sample.edges, sample.edges[0], { from: "a", to: "a" }, { from: "a", to: "zz" }] });
  assert.equal(visual.edges.length, 1);
  assert.equal(normalizeStudyVisual({ ...sample, edges: [] }), null);
});

test("returns null for anything that is not a visual", () => {
  for (const value of [null, undefined, "steps", 4, [], {}, { kind: "constructor" }, { kind: "steps" }, { kind: "formula", expression: {} }]) {
    assert.equal(normalizeStudyVisual(value), null);
  }
});

test("keeps one visual for each topic that still exists", () => {
  const topics = [{ id: "t1" }, { id: "t2" }];
  const saved = normalizeTopicVisuals({
    t1: SAMPLE_VISUALS.cycle, t2: { kind: "steps" }, gone: SAMPLE_VISUALS.steps,
  }, topics);
  assert.deepEqual(Object.entries(saved).map(([id, visual]) => [id, visual.kind]), [["t1", "cycle"]]);
  assert.deepEqual(normalizeTopicVisuals([SAMPLE_VISUALS.steps], topics), {});
  assert.deepEqual(topicsWithoutVisuals({ chapters: [{ topics }], topicVisuals: saved }).map((topic) => topic.id), ["t2"]);
});

test("describes every visual in plain lines", () => {
  for (const sample of Object.values(SAMPLE_VISUALS)) assert.ok(studyVisualLines(sample).length >= 2, sample.kind);
  assert.deepEqual(studyVisualLines(SAMPLE_VISUALS.chart), ["Waiting time", "FCFS: 14 ms", "SJF: 8 ms"]);
  assert.deepEqual(studyVisualLines(SAMPLE_VISUALS.diagram), ["Request path", "Browser -> Server (asks)"]);
  assert.match(studyVisualLines(SAMPLE_VISUALS.cycle).at(-1), /starts again/u);
  assert.deepEqual(studyVisualLines({ kind: "steps" }), []);
});
