import assert from "node:assert/strict";
import test from "node:test";
import { buildExamResultMap, examTopicKey } from "./examResultMap.js";

const question = (topic, outcome) => ({
  topic,
  isCorrect: outcome === "right",
  selectedAnswer: outcome === "blank" ? null : "An option",
});

test("puts the weakest topic first, and the one with more mistakes first when two are level", () => {
  const map = buildExamResultMap([
    question("Paging", "right"), question("Paging", "right"),
    question("Deadlocks", "wrong"), question("Deadlocks", "right"),
    question("Processes", "wrong"), question("Scheduling", "blank"), question("Scheduling", "wrong"),
  ]);
  assert.deepEqual(map.map(({ name, right, questions }) => [name, right, questions.length]), [
    ["Scheduling", 0, 2], ["Processes", 0, 1], ["Deadlocks", 1, 2], ["Paging", 2, 2],
  ]);
});

test("keeps every question's number from the exam and shows mistakes before right answers", () => {
  const [topic] = buildExamResultMap(["right", "blank", "wrong", "right", "wrong"].map((outcome) => question("Trees", outcome)));
  assert.deepEqual(topic.questions.map(({ number, status }) => `${number} ${status}`), ["3 wrong", "5 wrong", "2 blank", "1 right", "4 right"]);
});

test("treats different spellings of one topic name as one topic, and different topics as different", () => {
  const map = buildExamResultMap(["CPU Scheduling", "cpu-scheduling", " CPU  scheduling. ", "Sorting & searching", "Sorting and Searching"].map((name) => question(name, "right")));
  assert.deepEqual(map.map(({ name, questions }) => [name, questions.length]), [["CPU Scheduling", 3], ["Sorting & searching", 2]]);
  assert.notEqual(examTopicKey("C"), examTopicKey("C++"));
  assert.notEqual(examTopicKey("C"), examTopicKey("C#"));
  assert.notEqual(examTopicKey("कर्म"), examTopicKey("करम"));
});

test("questions without a topic are kept under General, and a result without questions is empty", () => {
  assert.deepEqual(buildExamResultMap([question("", "wrong"), question(undefined, "right"), question("general", "right")]).map(({ name, questions }) => [name, questions.length]), [["General", 3]]);
  assert.deepEqual(buildExamResultMap(undefined), []);
});
