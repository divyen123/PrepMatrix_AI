import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { normalizeResumeBuilderState } from "./resumeBuilder.js";
import { readSharedResume, writeSharedResume } from "./sharedResume.js";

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
