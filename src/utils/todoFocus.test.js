import test from "node:test";
import assert from "node:assert/strict";
import { advanceFocusQueue, insertFocusTask, resolveFocusQueue } from "./todoFocus.js";

test("dragging tasks adds and moves in either direction without duplicates", () => {
  const original = ["a", "b", "c"];
  assert.deepEqual(insertFocusTask(original, "d"), ["a", "b", "c", "d"]);
  assert.deepEqual(insertFocusTask(original, "a", 2), ["b", "c", "a"]);
  assert.deepEqual(insertFocusTask(original, "c", 0), ["c", "a", "b"]);
  assert.deepEqual(original, ["a", "b", "c"]);
});

test("restoring a focus session only includes current open tasks", () => {
  const todos = [{ id: "a" }, { id: "b", completed: true }, { id: "c" }];
  const current = resolveFocusQueue({ ids: ["c", "b", "a", "c", "removed"], active: true, done: 2 }, todos);
  assert.deepEqual(current, { ids: ["c", "a"], active: true, done: 2 });
  assert.deepEqual(resolveFocusQueue(current, []), { ids: [], active: false, done: 0 });
  assert.deepEqual(resolveFocusQueue(null, todos), { ids: [], active: false, done: 0 });
});

test("session completion advances only the first task and clears progress on the last", () => {
  const queue = { ids: ["first", "second"], active: true, done: 0 };
  const next = advanceFocusQueue(queue);
  assert.deepEqual(next, { ids: ["second"], active: true, done: 1 });
  assert.deepEqual(advanceFocusQueue(next), { ids: [], active: false, done: 0 });
});
