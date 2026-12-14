import test from "node:test";
import assert from "node:assert/strict";
import { focusSummary, personalizeSchedule, reviewCard } from "./studyProgress.js";
import { chatItem, notebookItem, scheduleItem, paperItem, medicalItem, guideItem, materialItem, noteItem, worktreeItem } from "./studyContent.js";

test("sharing previews exclude private state, sensitive attachments and exam access", () => {
  const privateData = { credentials: "PRIVATE", attachments: "PRIVATE", completed: "PRIVATE", detailsRich: "PRIVATE", score: "PRIVATE" };
  const topic = { title: "Queue", explanation: "First in, first out.", ...privateData };
  const book = { title: "Data structures", chapters: [{ topics: [topic] }], ...privateData };
  const items = [
    notebookItem(book), notebookItem(book, true),
    guideItem({ topics: [topic] }), medicalItem({ modules: [{ ...topic, conceptOverview: "Fictional case" }] }),
    noteItem({ topic: "Study", details: "Notes", ...privateData }),
    materialItem([{ title: "Book", author: "Sam", ...privateData }]),
    chatItem("Chat", [{ role: "assistant", text: "Answer", ...privateData }, { role: "system", text: "PRIVATE" }]),
    scheduleItem([{ tasks: [{ task: "Study" }, { task: "PRIVATE", secureExamId: "001" }] }]),
  ];
  assert.ok(items.every(item => item.sections.length === 1 && !JSON.stringify(item).includes("PRIVATE")));
  const paper = { questions: [{ question: "Which?", options: ["A","B"], answer: "B" }] };
  assert.equal(paperItem(paper).sections[1].answer, true);
  assert.equal(paperItem({ ...paper, includeAnswerKey: false }).sections.length, 1);
});

test("schedule import merges dates, respects pace and preserves existing task history", () => {
  const original = [{ day: 1, date: "2026-12-31", tasks: [{ task: "Review" }] }];
  const tasks = ["Review","Read","Quiz"].map(text => ({ text, group: "First day", title: "Evening" }));
  const schedule = personalizeSchedule(original, "", tasks, "2026-12-31", 1, 30);
  assert.equal(schedule[0].tasks[1].task, "Review (2)");
  assert.equal(schedule[1].date, "2027-01-01");
  assert.equal(original[0].tasks.length, 1);
  assert.equal(personalizeSchedule(original, "", tasks, "2026-12-31", 1, 30, true).length, 1);
});
test("mind maps share relationships without exporting completed state or canvas data", () => {
  const map = worktreeItem("Data structures", [
    { id: "root", label: "Linear structures", completed: true, x: 50 },
    { id: "child", label: "Stack", parentId: "root", completed: false },
  ]);
  assert.deepEqual(map.sections[1], { title: "Stack", text: "Stack", group: "Linear structures" });
  assert.equal(map.sections[0].completed, undefined);
  assert.equal(map.sections[0].x, undefined);
});

test("a legacy notebook shares saved content with its topic, omitting recall attempts", () => {
  const book = {
    title: "History", chapters: [{ id: "ch", title: "Unit 1", topics: [{ id: "t", title: "Era" }] }],
    revisedNotes: [{ title: "Era", topicIds: ["t"], content: "A period of history." }],
    learningState: { response: "My private recall answer" },
  };
  const item = notebookItem(book);
  assert.equal(item.sections.length, 1);
  assert.equal(item.sections[0].text, "A period of history.");
});
test("spaced review advances interval and resets missed cards", () => {
  let card = { level: 0 };
  for (const expected of ["02", "04", "08", "15", "31", "31"]) {
    card = reviewCard(card, true, "2026-12-01");
    assert.equal(card.due, "2026-12-" + expected);
  }
  const missed = reviewCard(card, false, "2026-12-31");
  assert.equal(missed.due, "2027-01-01");
  assert.equal(missed.missed, 1);
  assert.equal(missed.level, 0);
});
test("focus analytics count local calendar days and multiple sessions", () => {
  const result = focusSummary([1,2,2,3,5].map(d => ({ date: "2026-12-0" + d, minutes: 15 })), "2026-12-04");
  assert.equal(result.streak, 3);
  assert.equal(result.minutes, 60);
});
