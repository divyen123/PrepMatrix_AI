import test from "node:test";
import assert from "node:assert/strict";
import { applyMove, makeMission, solved, SUBJECTS } from "./labMissions.js";
import { labScenarios, stageQuestion } from "./labScenarios.js";
import { visualExamples } from "./labVisualExamples.js";
import {
  buildSeries, chooseVariable, CONSOLE, displayValue, lineSummary, matchCells, nextPrediction, samplePointers,
} from "./labVisualData.js";

const frame = (variables = {}, output = "") => ({ variables, output, line: 1, scope: "main" });

test("each topic has runnable examples and multiple scenario variants with questions based on the played board", () => {
  const stages = Object.values(labScenarios).flatMap(path => path.stages);
  const topics = stages.map(([id]) => id);
  assert.deepEqual([...new Set(topics)].sort(), Object.keys(SUBJECTS).sort());
  for (const subject of Object.keys(SUBJECTS)) {
    const variants = stages.filter(([id]) => id === subject).map(stage => stage[3]);
    assert.ok(new Set(variants).size >= 2, subject);
    assert.ok(visualExamples[subject].python && visualExamples[subject].javascript);
  }
  for (const [subject, , , variant] of stages) {
    for (const seed of [1, 2, 82, 793, 21252]) {
      const mission = makeMission(subject, seed, true, { variant });
      let state = mission.initial;
      const history = mission.solution.map(action => {
        state = applyMove(mission, state, action).state;
        return { action, state };
      });
      assert.ok(solved(mission, state));
      const question = stageQuestion(mission, history);
      assert.ok(question.prompt && question.hint && question.data);
      const { values } = mission.initial;
      const count = command => history.filter(({ action }) => action[0] === command).length;
      const expected = {
        stack: () => count("transfer"),
        queue: () => count("rotateBelt") + count("divert"),
        linked: () => Math.floor(values.length * .65) + (mission.circular ? values.length : 0),
        sorting: () => state.values.indexOf(values[0]),
        search: () => values.length * state.results.length - count("probe"),
        networks: () => 2 * mission.limit + 4 * count("hop"),
        cpu: () => history.at(-2).state.clock - mission.jobs[state.output.at(-1)].release,
      };
      assert.equal(question.answer, expected[subject](), subject);
    }
  }
});

test("numeric snapshots use a stable scale and animate duplicate values once each", () => {
  const frames = [frame({ values: [4, 4, 8] }), frame({ values: [8, 4, 4] }), frame({ values: [-16, 4] })];
  const series = buildSeries(frames, "values");
  assert.deepEqual(matchCells(series[0], series[1]), [2, 1, 0]);
  assert.deepEqual(matchCells(series[1], series[2]), [0, 1]);
  assert.equal(series[0][0].height, .25);
  assert.equal(series[2][0].height, 1);
  assert.deepEqual(series[1].map(c => c.changed), [true, false, true]);
  assert.match(lineSummary(frames[0], frames[1], ""), /Swapped values\[0\] and values\[2\]/);
  assert.deepEqual(samplePointers("sorting", frame({ j: 2 }), "bars").points, [2, 3]);
  assert.doesNotThrow(() => samplePointers("", frame({ j: { toString: 1 } }), "other"));
});

test("snapshots support signed scalar values, object properties, text and numeric console output", () => {
  const input = frame({ count: 5, cache: [-1, -2], settings: { value: 1, flag: false } });
  assert.equal(chooseVariable(input, null, null), "cache");
  assert.equal(chooseVariable(input, "count", "cache"), "count");
  assert.equal(chooseVariable(input, CONSOLE, "count"), CONSOLE);
  assert.equal(chooseVariable(frame(), "cache", "missing"), CONSOLE);
  assert.deepEqual(buildSeries([input], "settings")[0].map(c => c.label), ["value", "flag"]);
  const frames = [frame({}, "5\n"), frame({}, "5\n-3\n"), frame({}, "5\n-3\n[4, 9]\n")];
  assert.deepEqual(buildSeries(frames, CONSOLE).map(set => set.map(c => c.value)), [[5], [5, -3], [4, 9]]);
  assert.equal(buildSeries([frame({}, "Hello\n")], CONSOLE)[0][0].value, "Hello");
  assert.equal(displayValue("abcdef", 4), "abc…");
  assert.equal(buildSeries([frame({}, "9\n".repeat(120))], CONSOLE)[0].length, 64);
});

test("predictions skip unchanged lines, follow actual data, and only offer distinct answers", () => {
  const sequence = [frame({ a: [3, 3] }), frame({ a: [3, 3] }), frame({ a: [5, 3] })];
  const series = buildSeries(sequence, "a");
  const question = nextPrediction(series, 0, "a");
  assert.equal(question.next, 2);
  assert.equal(question.label, "a[0]");
  assert.equal(question.answer, 5);
  assert.equal(new Set(question.choices).size, 3);
  assert.ok(question.choices.includes(question.answer));
  assert.equal(nextPrediction(series, 2, "a"), null);
});
