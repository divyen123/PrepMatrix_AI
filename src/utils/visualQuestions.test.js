import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE_VISUALS } from "../../server/test-fixtures/sampleVisuals.js";
import { visualQuestions } from "./visualQuestions.js";

const items = (...rows) => rows.map(([label, detail = "", marker = ""]) => ({ label, detail, marker }));

test("asks which step a description belongs to, without naming it", () => {
  const questions = visualQuestions({ kind: "steps", items: items(["Push", "Push adds a block. Pushing twice adds two."], ["Pop", "Takes the top block off."], ["Peek", "Looks at the top block."]) });
  assert.deepEqual(questions.map((question) => question.answer), [0, 1, 2]);
  assert.equal(questions[0].clue, "_____ adds a block. _____ twice adds two.");
  assert.equal(questions[1].why, "Pop. Takes the top block off.");
  for (const question of questions) assert.equal(question.ask, "Which step is this?");
});

test("leaves out descriptions that fit more than one item, and items without one", () => {
  const questions = visualQuestions({ kind: "steps", items: items(["A", "Same words"], ["B", "same words "], ["C", "Only C"], ["D"], ["E", "Only E"]) });
  assert.deepEqual(questions.map((question) => question.answer), [2, 4]);
  assert.deepEqual(visualQuestions({ kind: "steps", items: items(["A", "One"], ["B"]) }), []);
});

test("a cycle asks what comes next, and wraps round", () => {
  const questions = visualQuestions({ kind: "cycle", items: items(["Ready"], ["Running"], ["Waiting"]) });
  assert.deepEqual(questions.map(({ clue, answer }) => [clue, answer]), [["Ready", 1], ["Running", 2], ["Waiting", 0]]);
  assert.equal(questions[2].why, "Waiting leads to Ready.");
  assert.equal(visualQuestions(SAMPLE_VISUALS.cycle).length, 6);
});

test("a timeline asks for the date only when it is the date of one event", () => {
  const questions = visualQuestions({ kind: "timeline", items: items(["Revolt", "", "1857"], ["March", "", "1930"], ["Fast", "", "1930"], ["Freedom", "", "1947"]) });
  assert.deepEqual(questions.map(({ clue, answer }) => [clue, answer]), [["Revolt", 0], ["Freedom", 3]]);
});

test("a comparison asks which column a fact belongs to, unless both share it", () => {
  const questions = visualQuestions({
    kind: "comparison", columns: ["TCP", "UDP"],
    rows: [{ aspect: "Layer", cells: ["Transport", "Transport"] }, { aspect: "Lost data", cells: ["TCP sends it again", "Ignored"] }],
  });
  assert.deepEqual(questions.map(({ ask, clue, answer }) => [ask, clue, answer]), [["Lost data", "_____ sends it again", 0], ["Lost data", "Ignored", 1]]);
});

test("a diagram asks for a box, and charts and formulas ask nothing", () => {
  const nodes = [{ id: "a", label: "Cache", detail: "Keeps recent answers." }, { id: "b", label: "C++ (core)", detail: "C++ (core) runs the code." }];
  assert.deepEqual(visualQuestions({ kind: "diagram", nodes }).map(({ clue, answer }) => [clue, answer]), [["Keeps recent answers.", "a"], ["_____ runs the code.", "b"]]);
  for (const visual of [SAMPLE_VISUALS.diagram, SAMPLE_VISUALS.chart, SAMPLE_VISUALS.formula, null, {}]) assert.deepEqual(visualQuestions(visual), []);
});
