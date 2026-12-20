import test from "node:test";
import assert from "node:assert/strict";
import {
  getNotesBoardStatusCounts,
  getNoteWorkflowStatus,
  notesInView,
  resolveNotes,
} from "./notesBoardStatus.js";

test("maps planner completion and legacy resolved notes to completed", () => {
  assert.equal(getNoteWorkflowStatus({ status: "Open" }, { state: "completed" }), "Resolved");
  assert.equal(getNoteWorkflowStatus({ status: "Resolved" }, { state: "unscheduled" }), "Resolved");
});

test("folder and unfiled views exclude archived notes, which restore to their original folder", () => {
  const loose = { id: "loose" };
  const filed = { id: "filed", folderId: "trees" };
  const archived = { ...filed, id: "archived", status: "Resolved", archivedAt: "2026-12-01" };
  const notes = [loose, filed, archived];
  assert.deepEqual(notesInView(notes, "all"), [loose, filed]);
  assert.deepEqual(notesInView(notes, "unfiled"), [loose]);
  assert.deepEqual(notesInView(notes, "trees"), [filed]);
  assert.deepEqual(notesInView(notes, "archive"), [archived]);
  const restored = { ...archived, archivedAt: null };
  assert.deepEqual(notesInView([restored], "trees"), [restored]);
  assert.equal(restored.status, "Resolved");
});

test("bulk resolve updates only open targets and collects only their linked tasks", () => {
  const notes = [
    { id: "a", folderId: "trees" }, { id: "b", archivedAt: "earlier" },
    { id: "c", status: "Resolved", resolvedAt: "original" }, { id: "d" }, { id: "e" },
  ];
  const states = new Map([
    ["a", { link: {}, taskName: "Practice" }],
    ["b", { taskName: "Detached" }],
    ["d", { state: "completed", link: {}, taskName: "Done" }],
    ["e", { link: {}, taskName: "Other" }],
  ]);
  const { next, tasks, count } = resolveNotes(notes, notes.slice(0, 4), states, "today");
  assert.equal(count, 2);
  assert.deepEqual([...tasks], ["Practice"]);
  for (const i of [0, 1]) {
    assert.deepEqual(next[i], { ...notes[i], status: "Resolved", resolvedAt: "today", updatedAt: "today" });
  }
  assert.deepEqual(next.slice(2), notes.slice(2));
});

test("keeps open, in-process, and completed board counts mutually exclusive", () => {
  const notes = [
    { id: "open", status: "Open" },
    { id: "active", status: "Open" },
    { id: "done", status: "Open" },
    { id: "legacy-done", status: "Resolved" },
  ];
  const plannerStates = new Map([
    ["open", { state: "unscheduled" }],
    ["active", { state: "added" }],
    ["done", { state: "completed" }],
    ["legacy-done", { state: "added" }],
  ]);

  assert.deepEqual(getNotesBoardStatusCounts(notes, plannerStates), {
    open: 1,
    completed: 2,
    inProcess: 1,
  });
});

test("returns empty counts for missing note data", () => {
  assert.deepEqual(getNotesBoardStatusCounts(), {
    open: 0,
    completed: 0,
    inProcess: 0,
  });
});
