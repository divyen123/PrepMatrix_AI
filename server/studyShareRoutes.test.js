import { test } from "node:test";
import assert from "node:assert/strict";
import { studySections, studyRole } from "./studyShareRoutes.js";

const owner = { userId: "me", academicProfileId: "one" };
const doc = { ...owner, audience: "invite", invites: [{ id: "friend", role: "editor" }] };
const friend = { userId: "friend" };

test("shared resources require both owner scope and current access", () => {
  assert.equal(studyRole(doc, owner), "owner");
  assert.equal(studyRole(doc, { ...owner, academicProfileId: "other" }), null);
  assert.equal(studyRole(doc, friend), "editor");
  assert.equal(studyRole(doc, { userId: "stranger" }), null);
  assert.equal(studyRole({ ...doc, audience: "link" }, { userId: "stranger" }), "viewer");
  assert.equal(studyRole({ ...doc, type: "room", audience: "link" }, { userId: "stranger" }), "contributor");
  for (const patch of [{ expiresAt: new Date(0) }, { revoked: true }, { audience: "private" }, { invites: [] }]) {
    assert.equal(studyRole({ ...doc, ...patch }, friend), null);
  }
});

test("snapshots discard attachments, credentials, progress and injected fields", () => {
  const part = { title: "Question", text: " What is a stack? ", role: "system", progress: 54, attachments: ["base64"], score: 15 };
  assert.deepEqual(studySections([part]), [{ title: "Question", text: "What is a stack?", version: 1 }]);
  for (const href of ["file:///private", "data:text/html,unsafe", "http://localhost", "https://user:pass@example.com"]) {
    assert.equal(studySections([{ ...part, href }]), null);
  }
  assert.equal(studySections([{ ...part, text: "a".repeat(30001) }]), null);
  assert.equal(studySections([]), null);
  assert.equal(studySections([{ ...part, href: "https://example.com" }])[0].href, "https://example.com/");
});
