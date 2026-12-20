import test from "node:test";
import assert from "node:assert/strict";
import { generateSchedule } from "./scheduleGenerator.js";

const subjects = [{
  chapters: 1,
  difficulty: "medium",
  name: "Mathematics",
}];

test("preserves note-link metadata when carrying backlog into a new schedule", () => {
  const noteTask = {
    id: "note-note-1",
    source: "note",
    sourceNoteId: "note-1",
    task: "Revise React hooks doubt",
    time: "Evening",
  };
  const result = generateSchedule(
    subjects,
    2,
    [noteTask],
    { startDate: "2026-04-15" },
  );

  assert.equal(result[0].date, "2026-04-15");
  assert.equal(result[0].tasks[0].sourceNoteId, "note-1");
  assert.equal(result[0].tasks[0].task, noteTask.task);
  assert.equal(result[0].tasks[0].time, "Morning");
});

test("keeps accepting legacy string backlog tasks", () => {
  const result = generateSchedule(
    subjects,
    1,
    ["Revise legacy doubt"],
    { startDate: "2026-04-15" },
  );

  assert.equal(result[0].tasks[0].task, "Revise legacy doubt");
});

test("selecting one of five subjects filters fresh sessions and unfinished work across strategies", () => {
  const names = ["Physics", "Maths", "Biology", "Chemistry", "Maths - Applied"];
  const library = names.map(name => ({ name, chapters: 2, difficulty: "medium" }));
  const backlog = [
    { source: "subject", subjectName: " PHYSICS ", task: "Earlier work" },
    "Chemistry - Chapter 1",
    { task: "Maths - Chapter 1" },
    { subjectName: "biology", source: "learning", task: "Study cells" },
    { task: "Maths - Applied - Chapter 1", recheckPending: true },
    { source: "note", sourceNoteId: "n", task: "Study notes" },
  ];
  const excludedSubjectNames = names.slice(0, 4);
  for (const planMode of ["balanced", "rapid", "high-priority", "revision-heavy"]) {
    const plan = generateSchedule(library, 7, backlog, { excludedSubjectNames, planMode });
    const tasks = plan.flatMap(day => day.tasks);
    assert.deepEqual(tasks.map(item => item.task), ["Maths - Applied - Chapter 1", "Study notes", "Maths - Applied - Chapter 2"]);
    assert.equal(tasks[0].recheckPending, true);
    assert.equal(tasks[1].sourceNoteId, "n");
    assert.deepEqual(plan[0].excludedSubjectNames, excludedSubjectNames);
  }
  assert.equal(backlog.length, 6);
  assert.deepEqual(generateSchedule(library, 7, backlog, { excludedSubjectNames: names }), []);
  assert.deepEqual(new Set(generateSchedule(library, 7).flatMap(day => day.tasks.map(task => task.subjectName))), new Set(names));
});
