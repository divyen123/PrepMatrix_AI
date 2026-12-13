import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { normalizeResumeBuilderState } from "./resumeBuilder.js";
import { connectSharedResume } from "./resumeSync.js";
import { decodeBytes, encodeBytes, readSharedResume, writeSharedResume } from "./sharedResume.js";

test("shared undo and redo only change the local editor's contribution and sync those edits", async () => {
  const remote = new Y.Doc();
  writeSharedResume(remote, normalizeResumeBuilderState({ draft: { summary: "Original." } }));
  const updates = [];
  let value, controls;
  let received;
  const waitForSync = () => new Promise((resolve) => { received = resolve; });
  const first = waitForSync();
  const client = connectSharedResume({
    checkpoint: "test", storage: { getItem: () => null, setItem() {}, removeItem() {} },
    sync: async ({ vector, update }) => {
      if (update) {
        updates.push(update);
        Y.applyUpdate(remote, decodeBytes(update));
      }
      return { delta: encodeBytes(Y.encodeStateAsUpdate(remote, decodeBytes(vector))) };
    },
    onChange: (next) => { value = next; },
    onAccess: () => received(),
    onHistory: (next) => { controls = next; },
    onStatus() {},
  });
  try {
    await first;
    client.edit(({ draft, layout }) => ({ draft: { ...draft, summary: "Local. Original." }, layout }));
    const peer = readSharedResume(remote);
    peer.draft.summary += " Peer.";
    writeSharedResume(remote, peer);
    const synced = waitForSync();
    client.retry();
    await synced;
    assert.equal(value.draft.summary, "Local. Original. Peer.");
    client.move(false);
    assert.equal(value.draft.summary, "Original. Peer.");
    assert.deepEqual(controls, { canUndo: false, canRedo: true });
    const undone = waitForSync();
    client.retry();
    await undone;
    assert.equal(readSharedResume(remote).draft.summary, "Original. Peer.");
    client.move(true);
    assert.equal(value.draft.summary, "Local. Original. Peer.");
    const redone = waitForSync();
    client.retry();
    await redone;
    assert.equal(readSharedResume(remote).draft.summary, value.draft.summary);
    assert.equal(updates.length, 3);
  } finally {
    client.close();
    remote.destroy();
  }
});

test("concurrent text, section, and layout edits survive reconnect and replay", () => {
  const owner = new Y.Doc();
  writeSharedResume(owner, normalizeResumeBuilderState({ draft: { summary: "Built an app." } }));
  const friend = new Y.Doc();
  Y.applyUpdate(friend, Y.encodeStateAsUpdate(owner));
  const vector = Y.encodeStateVector(owner);
  const first = readSharedResume(owner);
  first.draft.summary = "Built an accessible app.";
  first.layout.hiddenSections.push("languages");
  first.draft.projects.push({ id: "owner-project", name: "Editor", highlights: ["First line"] });
  writeSharedResume(owner, first);
  const second = readSharedResume(friend);
  second.draft.summary = "Built an app. Won an award.";
  second.layout.hiddenSections.push("experience");
  second.layout.fontFamily = "lora";
  second.draft.projects.push({ id: "friend-project", name: "Portfolio", highlights: [] });
  writeSharedResume(friend, second);
  const ownerEdit = Y.encodeStateAsUpdate(owner, vector);
  const friendEdit = Y.encodeStateAsUpdate(friend, vector);
  Y.applyUpdate(owner, friendEdit);
  Y.applyUpdate(friend, ownerEdit);
  Y.applyUpdate(owner, friendEdit);
  const merged = readSharedResume(owner);
  assert.deepEqual(
    new Set(merged.layout.hiddenSections),
    new Set(["languages", "experience", ...normalizeResumeBuilderState({}).layout.hiddenSections]),
  );
  assert.equal(merged.draft.summary, "Built an accessible app. Won an award.");
  assert.equal(merged.layout.fontFamily, "lora");
  assert.deepEqual(
    new Set(merged.draft.projects.map((item) => item.id)),
    new Set(["owner-project", "friend-project"]),
  );
  assert.deepEqual(readSharedResume(friend).draft, merged.draft);
});
