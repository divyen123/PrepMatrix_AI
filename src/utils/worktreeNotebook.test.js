import assert from "node:assert/strict";
import test from "node:test";
import { recordLearningAttempt } from "./learningMastery.js";
import { upsertLearningPlannerTask } from "./learningPlanner.js";
import { getNotebookMastery, growNotebookMap, withNotebookMastery } from "./worktreeNotebook.js";

const now = "2026-03-10T09:00:00.000Z";
const notebook = (...topicCounts) => ({
  id: "biology",
  title: "Biology",
  subjectName: "Biology",
  chapters: topicCounts.map((count, chapter) => ({
    id: `c${chapter}`,
    title: `Chapter ${chapter + 1}`,
    topics: Array.from({ length: count }, (_, topic) => ({
      id: `c${chapter}t${topic}`,
      title: topic % 2 ? `Topic ${chapter}.${topic}` : `Topic ${chapter}.${topic} with a much longer title that wraps`,
    })),
  })),
});
const topicIds = (nodes) => nodes.filter((node) => node.parentId && node.parentId !== "root").map((node) => node.notebook.nodeId);

test("a notebook grows into a map with its chapters and topics linked", () => {
  const nodes = growNotebookMap(notebook(3, 0, 2));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chapters = nodes.filter((node) => node.parentId === "root");

  assert.equal(nodes[0].isRoot, true);
  assert.equal(nodes[0].label, "Biology");
  assert.deepEqual(chapters.map((node) => node.label), ["Chapter 1", "Chapter 3"], "a chapter without topics is left out");
  assert.equal(topicIds(nodes).length, 5);
  for (const node of nodes.slice(1)) {
    assert.ok(byId.has(node.parentId), `${node.id} hangs from a card on the map`);
    assert.ok(node.y > byId.get(node.stemId || node.parentId).y);
    assert.equal(node.notebook.id, "biology");
    assert.ok(node.notebook.topicId, "every chapter and topic opens somewhere in the notebook");
    if (node.stemId) assert.equal(byId.get(node.stemId).parentId, node.parentId, "a column stays inside its chapter");
  }
});

test("maps of any shape keep their cards apart and follow the shape of the canvas", () => {
  const columns = (nodes) => new Set(nodes.map((node) => node.x)).size;
  for (const counts of [[1], [12], [2, 9, 1], [6, 6, 6, 6, 6, 6]]) {
    for (const canvas of [{ width: 1000, height: 440 }, { width: 290, height: 356 }]) {
      const nodes = growNotebookMap(notebook(...counts), canvas);
      for (const a of nodes) {
        for (const b of nodes) {
          if (a === b || Math.abs(a.x - b.x) >= 180 || a.y > b.y) continue;
          const lines = Math.min(3, Math.ceil(a.label.length / 16));
          assert.ok(b.y >= a.y + 42 + lines * 20, `${a.id} runs into ${b.id}`);
        }
      }
    }
  }
  const book = notebook(8);
  assert.ok(columns(growNotebookMap(book, { width: 1000, height: 440 })) > columns(growNotebookMap(book, { width: 290, height: 600 })));
  assert.equal(growNotebookMap({ id: "empty", title: "Empty", chapters: [] }).length, 1);
});

test("cards show the mastery the student has now", () => {
  const book = notebook(2, 1);
  const ids = topicIds(growNotebookMap(book));
  const attempt = (learningState, nodeId, score) => recordLearningAttempt(
    learningState, { nodeId, score, confidence: 4, correct: score >= 70 }, { now, notebook: book },
  );
  const studied = { ...book, learningState: attempt(attempt(undefined, ids[0], 75), ids[1], 40) };
  const shown = withNotebookMastery(growNotebookMap(book), [studied], { now });
  const mastery = (nodeId) => shown.find((node) => node.notebook.nodeId === nodeId).mastery;

  assert.equal(mastery(ids[0]).status, "learned");
  assert.equal(mastery(ids[1]).status, "learning");
  assert.deepEqual(mastery(""), { count: 1, learned: false, status: "learning", total: 3 });
  assert.equal(shown.find((node) => node.notebook.nodeId === ids[0]).completed, true);
  assert.equal(shown[0].completed, false);

  const everything = getNotebookMastery({ ...book, learningState: ids.reduce((state, id) => attempt(state, id, 75), undefined) }, { now });
  assert.deepEqual(everything[""], { count: 3, learned: true, status: "learned", total: 3 });
});

test("a finished planner task counts as learned, as it does in the notebook", () => {
  const book = notebook(2);
  const [topicId] = topicIds(growNotebookMap(book));
  const day = "2026-03-10";
  const { schedule, task } = upsertLearningPlannerTask(
    [{ day: 1, tasks: [] }], book, { id: topicId, title: book.chapters[0].topics[0].title, type: "topic" }, day, day, new Date(now),
  );
  assert.equal(getNotebookMastery(book, { completed: [], now, schedule })[topicId].learned, false);
  assert.equal(getNotebookMastery(book, { completed: [task.task], now, schedule })[topicId].learned, true);
});

test("maps without notebook cards are left alone, and a deleted notebook keeps what was last known", () => {
  const plain = [{ id: "root", label: "My map", completed: true }];
  assert.equal(withNotebookMastery(plain, [notebook(2)]), plain);

  const saved = withNotebookMastery(growNotebookMap(notebook(2)), [notebook(2)], { now });
  assert.deepEqual(withNotebookMastery(saved, [], { now }), saved);
  const child = { id: "n1", label: "My own note", parentId: saved[1].id, completed: true };
  assert.equal(withNotebookMastery([...saved, child], [notebook(2)], { now }).at(-1), child);
});
