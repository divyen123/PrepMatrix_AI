import test from "node:test";
import assert from "node:assert/strict";
import { studySections } from "./studyShareRoutes.js";
import { notebookFromShare, saveSharedNotebook } from "./sharedNotebook.js";
import { notebookItem } from "../src/utils/studyContent.js";
import { getNotebookRecallCard } from "../src/utils/notebookRecall.js";
import { buildLearningNodeCatalog, getNotebookCompletionSummary } from "../src/utils/learningMastery.js";
import { MAX_LEARNING_NOTEBOOKS_PER_USER } from "../src/utils/learningNotebook.js";

const profile = { _id: "friend" };
const owner = { userId: profile._id, academicProfileId: "profile-a" };
const req = { user: profile, academicProfileId: owner.academicProfileId };
const legacy = {
  _id: "secret-link", type: "notebook", title: "Stack basics",
  sections: [
    { group: "Structures", title: "Stack", text: "Last in, first out.\nKey points\n• Push\n• Pop\nIn practice\n• Undo" },
    { group: "Practice", title: "Explain a stack", text: "Last item first." },
  ],
};

test("only selected teaching content is restored with fresh recall, mastery and memory state", () => {
  const item = notebookItem({
    title: "Linear structures", subjectName: "Computer science",
    chapters: [{ title: "Basics", topics: [
      { id: "original", title: "Stack", explanation: "LIFO", examples: ["Undo"],
        learningObjectives: ["Explain LIFO"], keyPoints: ["Pop"], applications: ["History"],
        subtopics: [{ title: "Push", explanation: "Insert at the top", progress: "private" }],
        commonMistakes: ["Underflow"], revisionTips: ["Trace operations"], completed: true },
      { title: "Excluded", explanation: "private" },
    ] }],
    importantQuestions: [{ question: "What is a stack?", answer: "Last item first." }],
  });
  const parts = item.sections.filter(s => s.title !== "Excluded");
  parts[0].topic.privateField = "private";
  parts[0].topic.subtopics[0].attempts = ["private"];
  const sections = studySections(parts, "notebook");
  assert.doesNotMatch(JSON.stringify(sections), /private|original/);
  const book = notebookFromShare({
    ...item, sections, learningState: { sessions: [{ id: "private" }] },
    memoryDecayState: { private: true }, pinned: true, sources: ["private"],
    messages: [{ message: "private" }], history: [{ previous: "private" }],
  }, profile);
  assert.equal(book.subjectName, "Computer science");
  assert.equal(book.pinned, false);
  assert.deepEqual(book.sources, []);
  assert.deepEqual(book.learningState.sessions, []);
  assert.equal(getNotebookCompletionSummary(book).percent, 0);
  assert.deepEqual(buildLearningNodeCatalog(book).map(n => n.title), ["Basics", "Stack", "Push"]);
  const topic = book.topics[0];
  assert.deepEqual(topic.revisionTips, ["Trace operations"]);
  assert.deepEqual(topic.learningObjectives, ["Explain LIFO"]);
  const card = getNotebookRecallCard(book, { ...topic, type: "topic" });
  assert.equal(card.prompt, "What is a stack?");
  assert.deepEqual(card.examples, ["Undo"]);
  assert.deepEqual(card.applications, ["History"]);
  assert.doesNotMatch(JSON.stringify(book), /private|Excluded/);
});

test("older links recover lists and practice questions, and edited text overrides stale structured details", () => {
  const book = notebookFromShare(legacy, profile);
  assert.deepEqual(book.topics[0].keyPoints, ["Push", "Pop"]);
  assert.deepEqual(book.topics[0].applications, ["Undo"]);
  assert.equal(book.importantQuestions[0].answer, "Last item first.");
  const edited = { ...legacy.sections[0], kind: "topic", text: "Updated notes", topic: { explanation: "Old notes" } };
  const next = notebookFromShare({ ...legacy, sections: [edited] }, profile);
  assert.equal(next.topics[0].explanation, "Updated notes");
  assert.doesNotMatch(JSON.stringify(next), /Old notes/);
  const onlyQuestion = notebookFromShare({ ...legacy, sections: [legacy.sections[1]] }, profile);
  assert.equal(getNotebookCompletionSummary(onlyQuestion).totalTopics, 1);
});

test("long legacy passages survive normalization and oversize outlines are never partially imported", () => {
  const text = "Study ".repeat(3600).trim() + "!";
  const book = notebookFromShare({ ...legacy, sections: [{ title: "Topic", text }] }, profile);
  const topic = book.topics[0];
  assert.equal([topic.explanation, ...topic.subtopics.map(s => s.explanation)].join("").replaceAll(" ", ""), text.replaceAll(" ", ""));
  const sections = Array.from({ length: 37 }, (_, i) => ({ title: "Topic " + i, text: "Explanation" }));
  assert.equal(notebookFromShare({ ...legacy, sections }, profile), null);
});

test("imports use the recipient profile, respect the notebook limit and reopen the same copy without resetting progress", async () => {
  let count = 0;
  const docs = [];
  const collection = {
    countDocuments: async filter => {
      assert.equal(filter.academicProfileId, req.academicProfileId);
      assert.ok(filter.artifactKind.$nin.includes("placement-workspace"));
      return count;
    },
    findOne: async filter => docs.find(d => Object.entries(filter).every(([k, v]) => d[k] === v)),
    findOneAndUpdate: async (filter, update) => {
      const doc = { ...filter, ...update.$setOnInsert, _id: "copy-" + docs.length };
      docs.push(doc);
      return doc;
    },
  };
  const db = { collection(name) { assert.equal(name, "learningNotebooks"); return collection; } };
  const first = await saveSharedNotebook(db, req, owner, legacy);
  assert.equal(first.status, 201);
  assert.equal(docs[0].userId, profile._id);
  assert.doesNotMatch(JSON.stringify(docs[0]), /secret-link/);
  docs[0].pinned = true;
  count = MAX_LEARNING_NOTEBOOKS_PER_USER;
  const repeated = await saveSharedNotebook(db, req, owner, legacy);
  assert.deepEqual(repeated.body, first.body);
  assert.equal(docs[0].pinned, true);
  const full = await saveSharedNotebook(db, req, owner, { ...legacy, _id: "another" });
  assert.equal(full.body.code, "LEARNING_NOTEBOOK_LIMIT_REACHED");
  assert.equal(docs.length, 1);
  count = 0;
  req.academicProfileId = "profile-b";
  const other = await saveSharedNotebook(db, req, { ...owner, academicProfileId: req.academicProfileId }, legacy);
  assert.notEqual(other.body.notebookId, first.body.notebookId);
});
