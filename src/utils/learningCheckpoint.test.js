import assert from "node:assert/strict";
import test from "node:test";
import { createQuizSession, writeQuizSession, clearQuizSession } from "./quizSession.js";
import { clearLearningCheckpoint, getLearningCheckpoints, saveLearningCheckpoint } from "./learningCheckpoint.js";

test("continue learning uses the newest available work in this profile and respects allowed routes", t => {
  const records = new Map();
  const localStorage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  };
  globalThis.window = Object.assign(new EventTarget(), { localStorage });
  t.after(() => { delete globalThis.window; });
  const profile = "profile-one";
  const now = Date.now();
  t.mock.method(Date, "now", () => now - 1000);
  const notebook = { title: "Data", detail: "Mean", notebookId: "book", topicId: "a&b" };
  saveLearningCheckpoint(profile, "notebook", { ...notebook, tab: "recall" });
  saveLearningCheckpoint("profile-two", "code", { title: "Python" });
  assert.equal(getLearningCheckpoints(profile).length, 1);
  assert.equal(getLearningCheckpoints(profile)[0].to, "/learn?resume=book&topic=a%26b&recall=1");
  saveLearningCheckpoint(profile, "notebook", { ...notebook, tab: "teach-back", transcript: "private" });
  assert.equal(getLearningCheckpoints(profile)[0].to, "/learn?resume=book&topic=a%26b&tab=teach-back");
  assert.equal(getLearningCheckpoints(profile)[0].transcript, undefined);
  writeQuizSession(localStorage, profile, createQuizSession({
    sessionId: "in-progress", topic: "Maths", answers: { q1: 0 },
    questions: [{ id: "q1", question: "2 + 2?", options: ["4", "5"], answerIndex: 0 }],
  }));
  assert.equal(getLearningCheckpoints(profile)[0].state.resumeQuizId, "in-progress");
  Date.now.mock.mockImplementation(() => now + 60000);
  saveLearningCheckpoint(profile, "code", { title: "Sum", questionId: "sum", language: "python", source: "private" });
  const items = getLearningCheckpoints(profile);
  assert.deepEqual(items.map(item => item.kind), ["code", "quiz", "notebook"]);
  assert.equal(items[0].state.resumeCode.questionId, "sum");
  assert.equal(items[0].state.resumeCode.source, undefined);
  assert.deepEqual(getLearningCheckpoints(profile, [{ to: "/learn" }, "/quiz"]).map(item => item.kind), ["quiz", "notebook"]);
  clearQuizSession(localStorage, profile);
  clearLearningCheckpoint(profile, "code");
  clearLearningCheckpoint(profile, "notebook", "other");
  assert.equal(getLearningCheckpoints(profile).length, 1);
  clearLearningCheckpoint(profile, "notebook", "book");
  assert.deepEqual(getLearningCheckpoints(profile), []);
  assert.equal(getLearningCheckpoints("profile-two").length, 1);
  assert.deepEqual(getLearningCheckpoints(""), []);
});
