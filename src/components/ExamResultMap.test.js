import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const question = (topic, selected, extra = {}) => ({
  id: `${topic}-${selected}`, question: "Which one?", options: ["A", "B", "C", "D"], topic, difficulty: "medium",
  selectedOptionIndex: selected, selectedAnswer: selected === null ? null : "ABCD"[selected],
  correctOptionIndex: 0, correctAnswer: "A", isCorrect: selected === 0, explanation: "Because.", ...extra,
});

test("draws one labelled square per question under its topic, weakest topic first", async () => {
  const vite = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } });
  try {
    const { default: ExamResultMap } = await vite.ssrLoadModule("/src/components/ExamResultMap.jsx");
    const markup = renderToStaticMarkup(React.createElement(ExamResultMap, {
      isPlanned: (topic) => topic.name === "Deadlocks",
      onPlan() {},
      questions: [question("Paging", 0), question("Deadlocks", 2), question("Scheduling", null), question("Scheduling", 0), question("Deadlocks", 1)],
    }));

    assert.equal(markup.match(/aria-label="Question \d+, /gu).length, 5);
    assert.match(markup, /Deadlocks<small>0 of 2 right.*Scheduling<small>1 of 2 right.*Paging<small>1 of 1 right/u);
    assert.match(markup, /aria-label="Question 2, wrong".*aria-label="Question 3, not answered".*aria-label="Question 1, right"/u);
    assert.match(markup, /disabled="".*In your plan.*aria-label="Add Scheduling to planner"/u);
    assert.doesNotMatch(markup, /Add Paging to planner/u);
    assert.doesNotMatch(markup, /Because\./u);
  } finally {
    await vite.close();
  }
});

test("the result dialog opens on the map, keeps the full list, and plans each topic once", () => {
  const page = readFileSync(new URL("../pages/ExamPage.jsx", import.meta.url), "utf8");
  assert.match(page, /\[showMap, setShowMap\] = useState\(true\)/u);
  assert.match(page, /hasMap && showMap \? \([\s\S]*?<ExamResultMap[\s\S]*?className="exam-result-review"/u);
  assert.match(page, /isPlanned=\{\(topic\) => hasRevisionTask\(schedule, revisionTask\(topic\)\)\}/u);
  assert.match(page, /questionId: `topic:\$\{topic\.key\}`/u);
  assert.match(page, /<ResultsPanel onAddRevisionTask=\{onAddRevisionTask\}[^>]*schedule=\{schedule\}/u);
});
