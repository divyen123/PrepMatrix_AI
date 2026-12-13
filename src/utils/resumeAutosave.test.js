import test from "node:test";
import assert from "node:assert/strict";
import { createResumeAutosave, createResumeUndo, newResumeId } from "./resumeAutosave.js";
import { createResumeDraftCheckpoint, reconcileResumeDraftCheckpoint } from "./resumeDraftPersistence.js";

function editor(api, profile = "profile:1", data = new Map()) {
  const states = [];
  const storage = {
    setItem: (key, value) => data.set(key, value),
    getItem: (key) => data.get(key),
    removeItem: (key) => data.delete(key),
  };
  const save = createResumeAutosave({
    profile, storage, api, onStatus: (value) => states.push(value.state), onSaved: () => {},
  });
  return { save, data, states };
}
const draft = (historyId, summary) => ({ historyId, draft: { summary }, layout: { template: "classic" } });

test("typing during creation drains the newest draft to the same card, with immediate recovery data", async () => {
  const id = newResumeId();
  const requests = [];
  let respond;
  const { save, states } = editor({
    createResumeHistory: (item) => new Promise((resolve) => {
      requests.push(item);
      respond = () => resolve({ resume: { ...item, revision: 1 } });
    }),
    updateResumeHistory: async (target, item) => {
      assert.equal(target, id);
      assert.equal(item.revision, 1);
      requests.push(item);
      return { resume: { ...item, revision: 2 } };
    },
  });
  save.select(-1);
  save.queue(draft(id, "a"));
  save.queue(draft(id, "ab"));
  const first = save.flush();
  save.queue(draft(id, "abc"));
  assert.equal(save.read().draft.summary, "abc");
  assert.throws(() => save.select(0));
  assert.equal(save.flush(), first);
  respond();
  await first;
  assert.deepEqual(requests.map(({ draft }) => draft.summary), ["ab", "abc"]);
  assert.equal(save.read(), null);
  assert.equal(states.at(-1), "saved");
  assert.equal(save.revision, 2);
});

test("failed updates survive reload and never leak into a different profile", async () => {
  const id = newResumeId();
  const { save, data, states } = editor({ updateResumeHistory: async () => { throw new TypeError("offline"); } });
  save.select(4);
  save.queue(draft(id, "local"));
  await assert.rejects(save.flush());
  assert.equal(states.at(-1), "offline");
  assert.equal(editor({}, "profile:2", data).save.read(), null);
  const resumed = editor({
    updateResumeHistory: async (target, item) => {
      assert.equal(target, id);
      assert.equal(item.draft.summary, "local");
      assert.equal(item.revision, 4);
      return { resume: { ...item, revision: 5 } };
    },
  }, "profile:1", data).save;
  resumed.recover(resumed.read(), { revision: 4 });
  await resumed.flush();
  assert.equal(resumed.read(), null);
  const checkpoint = createResumeDraftCheckpoint(draft(id, "local"));
  assert.equal(reconcileResumeDraftCheckpoint({}, checkpoint).resumeBuilder.historyId, id);
});

test("an interrupted successful save is acknowledged without a second version", () => {
  const save = editor({}).save;
  save.recover({ ...draft("id", "content"), mutationId: "confirmed", revision: 5 },
    { mutationId: "confirmed", revision: 6 });
  assert.equal(save.revision, 6);
  assert.equal(save.pending, null);
});

test("offline launch compares the base draft with the server before saving", async () => {
  const id = newResumeId();
  const base = draft(id, "original");
  const api = {
    getResumeHistoryItem: async () => ({ resume: { ...base, revision: 3 } }),
    updateResumeHistory: async (target, item) => {
      assert.equal(item.revision, 3);
      assert.equal(item.base, undefined);
      return { resume: { ...item, id: target, revision: 4 } };
    },
  };
  const { save } = editor(api);
  save.select(null, base);
  save.queue(draft(id, "new"));
  await save.flush();
  assert.equal(save.revision, 4);
  save.select(null, draft(id, "outdated"));
  save.queue(draft(id, "conflicting"));
  await assert.rejects(save.flush(), { code: "RESUME_REVISION_CONFLICT" });
  assert.equal(save.read().draft.summary, "conflicting");
});

test("undo groups typing, separates resumes, includes layout and discards redo on new edits", () => {
  const undo = createResumeUndo();
  undo.record("a", draft("a", ""), "summary", 100);
  undo.record("a", draft("a", "one"), "summary", 200);
  const after = draft("a", "one two");
  undo.record("b", draft("b", "other"));
  assert.equal(undo.move("a", after, false).draft.summary, "");
  assert.equal(undo.controls("a").canUndo, false);
  assert.equal(undo.controls("b").canUndo, true);
  assert.equal(undo.move("a", draft("a", ""), true).draft.summary, "one two");
  undo.record("a", after);
  assert.equal(undo.move("a", { ...after, layout: { template: "modern" } }, false).layout.template, "classic");
  undo.record("a", after);
  assert.equal(undo.controls("a").canRedo, false);
  for (let i = 0; i < 120; i++) undo.record("a", draft("a", String(i)));
  for (let i = 0; i < 100; i++) assert.ok(undo.move("a", after, false));
  assert.equal(undo.controls("a").canUndo, false);
});
