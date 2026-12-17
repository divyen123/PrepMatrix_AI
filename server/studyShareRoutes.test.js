import { test } from "node:test";
import assert from "node:assert/strict";
import { registerStudyShareRoutes, studySections, studyRole } from "./studyShareRoutes.js";

const owner = { userId: "me", academicProfileId: "one" };
const doc = { ...owner, type: "notebook", audience: "invite", invites: [{ id: "friend", role: "editor" }] };
const friend = { userId: "friend" };

test("shared resources require both owner scope and current access", () => {
  assert.equal(studyRole(doc, owner), "owner");
  assert.equal(studyRole(doc, { ...owner, academicProfileId: "other" }), null);
  assert.equal(studyRole(doc, friend), "viewer");
  assert.equal(studyRole({ ...doc, invites: [{ id: "friend", role: "contributor" }] }, friend), "viewer");
  assert.equal(studyRole(doc, { userId: "stranger" }), null);
  assert.equal(studyRole({ ...doc, audience: "link" }, { userId: "stranger" }), "viewer");
  assert.equal(studyRole({ ...doc, type: "room", audience: "link" }, { userId: "stranger" }), null);
  for (const patch of [{ expiresAt: new Date(0) }, { revoked: true }, { audience: "private" }, { invites: [] }]) {
    assert.equal(studyRole({ ...doc, ...patch }, friend), null);
  }
});

test("old links allow reading the snapshot without collaboration data or writes", async () => {
  const id = "a".repeat(24);
  const snapshot = {
    ...doc, _id: id, type: "note", sections: [{ title: "A", text: "Example" }],
    invites: [{ id: "friend", name: "Friend", role: "editor" }],
    messages: ["Private comment"], history: ["Old draft"], participants: ["Friend"],
  };
  const posts = new Map();
  registerStudyShareRoutes({
    get() {},
    post(path, middleware, handler) { posts.set(path, handler); },
  }, {
    getDb: async () => ({ collection: () => ({ findOne: async () => snapshot }) }),
    requireAuth: handler => handler,
  });
  async function open(user, body = {}) {
    const res = {
      code: 200,
      set() {},
      status(code) { this.code = code; return this; },
      json(data) { this.data = data; },
    };
    await posts.get("/api/study-shares/:id/session")({
      user: { _id: user.userId }, academicProfileId: user.academicProfileId || "two",
      params: { id }, path: "/api/study-shares/" + id + "/session", body,
    }, res);
    return res;
  }
  const { data } = await open(friend);
  assert.equal(data.role, "viewer");
  assert.deepEqual(data.sections, snapshot.sections);
  for (const key of ["messages", "history", "participants", "invites"]) assert.ok(!(key in data));
  assert.deepEqual((await open(owner)).data.invites, [{ name: "Friend", role: "viewer" }]);
  for (const action of ["edit", "comment", "clock", "copy"]) {
    assert.equal((await open(friend, { action })).code, 403);
  }
  snapshot.type = "room";
  assert.equal((await open(friend)).code, 404);
  assert.equal((await open(owner)).code, 404);
});

test("snapshots discard attachments, credentials, progress and injected fields", () => {
  const part = { title: "Question", text: " What is a stack? ", role: "system", progress: 54, attachments: ["base64"], score: 15 };
  assert.deepEqual(studySections([part]), [{ title: "Question", text: "What is a stack?" }]);
  for (const href of ["file:///private", "data:text/html,unsafe", "http://localhost", "https://user:pass@example.com"]) {
    assert.equal(studySections([{ ...part, href }]), null);
  }
  assert.equal(studySections([{ ...part, text: "a".repeat(30001) }]), null);
  assert.equal(studySections([]), null);
  assert.equal(studySections([{ ...part, href: "https://example.com" }])[0].href, "https://example.com/");
});

test("editor access cannot be granted on public links, non-notes, or old viewer snapshots", async () => {
  const posts = new Map();
  const snapshot = { ...doc, type: "note", _id: "n".repeat(24) };
  registerStudyShareRoutes({
    get() {},
    post(path, middleware, handler) { posts.set(path, handler); },
  }, {
    getDb: async () => ({ collection: () => ({ findOne: async () => snapshot }) }),
    requireAuth: handler => handler,
  });
  async function send(suffix, body) {
    const path = "/api/study-shares" + suffix;
    const res = {
      set() {},
      status(code) { this.code = code; return this; },
      json() {},
    };
    await posts.get(path)({
      user: { _id: friend.userId }, academicProfileId: "two", path, body,
      params: suffix ? { id: snapshot._id } : {},
    }, res);
    return res.code;
  }
  const invite = { permission: "editor", title: "A", sections: [{ title: "A", text: "B" }] };
  for (const audience of ["link", "public"]) {
    assert.equal(await send("", { ...invite, type: "note", audience }), 400);
  }
  assert.equal(await send("", { ...invite, type: "notebook", audience: "invite" }), 400);
  assert.equal(await send("/:id/edit-note", { role: "editor", revision: 1 }), 404);
  snapshot.collaborative = true;
  assert.equal(await send("/:id/edit-note", { role: "editor", revision: 1 }), 404);
  assert.equal(await send("/:id/manage", { action: "access", audience: "link" }), 404);
});
