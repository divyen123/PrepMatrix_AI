import assert from "node:assert/strict";
import test from "node:test";
import { setNotebookTopicCompleted, recordLearningAttempt } from "./learningMastery.js";
import { reconcileScheduleWithSubjects } from "./scheduleReconciliation.js";
import {
  addSyllabusTopic, assignSyllabusTopic, buildSubjectSyllabus, notebookOutline, toggleSyllabusCheck,
} from "./subjectSyllabus.js";

const subject = { name: "Algorithms", chapters: 2, chapterNames: ["Sorting", "Searching"], topics: ["Linear search"] };
const notebook = {
  id: "course-1", subjectName: "algorithms", chapters: [
    { id: "sort", title: "Sorting", topics: [{ id: "quick", title: "Quick sort" }] },
    { id: "search", title: "Searching", topics: [{ id: "linear", title: "Linear search" }] },
  ],
};

test("a flat syllabus preserves unassigned topics and counts each empty chapter once", () => {
  const { sections, total } = buildSubjectSyllabus(subject);
  assert.equal(total, 3);
  assert.deepEqual(sections.map(section => section.title), ["Focus topics", "Sorting", "Searching"]);
  const moved = assignSyllabusTopic(subject, "Linear search", "chapter:2");
  const tree = buildSubjectSyllabus(moved);
  assert.equal(tree.total, 2);
  assert.equal(tree.sections[1].entries[0].title, "Linear search");
  const checked = toggleSyllabusCheck(moved, tree.sections[1].entries[0].id);
  assert.equal(buildSubjectSyllabus(checked).percent, 50);
  assert.equal(buildSubjectSyllabus(toggleSyllabusCheck(checked, "topic:linear search")).done, 0);
  const result = reconcileScheduleWithSubjects([{ tasks: [] }], [], [subject], [checked]);
  assert.equal(result.changed, false);
});

test("adding focus topics enforces limits and stores a chapter association", () => {
  assert.ok(addSyllabusTopic(subject, "  linear SEARCH ", "chapter:2").error);
  assert.ok(addSyllabusTopic(subject, "Sorting", "chapter:2").error);
  assert.ok(addSyllabusTopic({ ...subject, topics: Array.from({length: 60}, (_, i) => String(i)) }, "extra", "chapter:2").error);
  const { subject: updated } = addSyllabusTopic(subject, "Heap sort", "chapter:1");
  assert.deepEqual(updated.topics, ["Linear search", "Heap sort"]);
  assert.equal(buildSubjectSyllabus(updated).sections[1].entries[0].title, "Heap sort");
  assert.equal(subject.topics.length, 1);
});

test("notebook completion and assessed mastery attach once to matching topics and exclude other subjects", () => {
  const read = setNotebookTopicCompleted(notebook, "quick", true);
  const result = { ...read, learningState: recordLearningAttempt(read.learningState,
    { nodeId: "linear", kind: "mastery_check", score: 95, correct: true }, { notebook: read }) };
  const books = notebookOutline(subject, [result, { ...notebook, subjectName: "Biology" }]);
  assert.equal(books.length, 1);
  const tree = buildSubjectSyllabus(subject, books);
  assert.equal(tree.total, 2);
  assert.equal(tree.done, 2);
  assert.equal(tree.sections[0].entries[0].score, null);
  assert.equal(tree.sections[1].entries[0].score, result.learningState.nodes.linear.masteryScore);
  assert.equal(tree.sections[1].entries[0].topicId, "linear");
  const reassigned = buildSubjectSyllabus(assignSyllabusTopic(subject, "Linear search", "chapter:1"), books);
  assert.equal(reassigned.sections[0].entries[1].topicId, "linear");
});
