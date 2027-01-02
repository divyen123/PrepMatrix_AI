import assert from "node:assert/strict";
import test from "node:test";
import { buildChatBranch } from "./chatBranch.js";

const chat = {
  _id: "parent", userId: "owner", academicProfileId: "profile", title: "Revision", pinned: true,
  messages: [
    { id: "q1", role: "user", text: "Explain this", attachments: [{ name: "example.png" }] },
    { id: "a1", role: "assistant", text: "An example", visual: { type: "graph" } },
    { id: "q2", role: "user", text: "Next topic" },
  ],
};

test("branching at either speaker retains just the selected prefix and leaves the parent unchanged", () => {
  const branch = buildChatBranch(chat, "a1");
  assert.deepEqual(branch.messages, chat.messages.slice(0, 2));
  assert.deepEqual(branch.branchOf, { sessionId: "parent", messageId: "a1", position: 2 });
  assert.equal(branch.userId, chat.userId);
  assert.equal(branch.academicProfileId, chat.academicProfileId);
  assert.equal(branch._id, undefined);
  assert.equal(branch.pinned, undefined);
  branch.messages.push({ id: "new" });
  assert.equal(chat.messages[2].id, "q2");
  const nested = buildChatBranch({ ...branch, _id: "child" }, "q1");
  assert.equal(nested.messages.length, 1);
  assert.equal(nested.branchOf.sessionId, "child");
  assert.equal(nested.title, "Branch · Revision");
});

test("branches preserve restricted assistant context and reject unknown or unsaved messages", () => {
  const context = { notebookId: "notebook", moduleId: "module" };
  assert.deepEqual(buildChatBranch({ ...chat, assistantContext: context }, "q1").assistantContext, context);
  for (const id of ["missing", "", undefined, { id: "a1" }]) assert.equal(buildChatBranch(chat, id), null);
  assert.equal(buildChatBranch(null, "q1"), null);
});
