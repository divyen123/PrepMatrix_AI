import assert from "node:assert/strict";
import test from "node:test";
import { noteItem } from "../src/utils/studyContent.js";
import { buildNoteCodeMatrixLaunch } from "../src/utils/codeMatrixNote.js";
import { normalizeCodeMatrixLaunch } from "../src/utils/codeMatrixLaunch.js";
import { savedNoteId, saveSharedNote } from "./sharedNote.js";
import { studySections } from "./studyShareRoutes.js";
import {
  appendLearningNote,
  registerLearningNoteRoutes,
} from "./learningNoteRoutes.js";

class MemoryNotesCollection {
  constructor() {
    this.document = null;
  }

  async findOne(query) {
    if (
      !this.document
      || this.document.userId !== query.userId
      || this.document.academicProfileId !== query.academicProfileId
    ) return null;
    const sourceKey = query["notes.sourceKey"];
    if (sourceKey && !this.document.notes.some((note) => note.sourceKey === sourceKey)) return null;
    return structuredClone(this.document);
  }

  async updateOne(query, update, options) {
    if (options?.upsert && !this.document) this.document = structuredClone(update.$setOnInsert);
    if (
      !this.document
      || this.document.userId !== query.userId
      || this.document.academicProfileId !== query.academicProfileId
    ) return { modifiedCount: 0 };
    if (update.$set.folders) {
      const { "notes.$[filed].folderId": targetId, ...fields } = update.$set;
      if (targetId) {
        const ids = query["notes.id"].$all;
        if (!ids.every(id => this.document.notes.some(note => note.id === id))) return { matchedCount: 0 };
        const moving = options.arrayFilters[0]["filed.id"].$in;
        for (const note of this.document.notes) if (moving.includes(note.id)) note.folderId = targetId;
      }
      Object.assign(this.document, structuredClone(fields));
      if (update.$unset?.["notes.$[filed].folderId"] !== undefined) {
        const id = options.arrayFilters[0]["filed.folderId"];
        for (const note of this.document.notes) if (note.folderId === id) delete note.folderId;
      }
      return { matchedCount: 1, modifiedCount: 1 };
    }
    const excludedSourceKey = query["notes.sourceKey"]?.$ne;
    if (this.document.notes.some((note) => note.sourceKey === excludedSourceKey)) {
      return { modifiedCount: 0 };
    }
    this.document.notes.unshift(structuredClone(update.$push.notes.$each[0]));
    this.document.updatedAt = update.$set.updatedAt;
    return { modifiedCount: 1 };
  }

  async insertOne(document) {
    if (
      this.document?.userId === document.userId
      && this.document?.academicProfileId === document.academicProfileId
    ) throw new Error("duplicate profile notes document");
    this.document = structuredClone(document);
    return { insertedId: "notes-document" };
  }
}

function topicNote(overrides = {}) {
  return {
    id: "learning-note-1",
    topic: "AVL Trees · Data Structures",
    details: "Balanced tree notes.",
    learningContext: {
      chapter: "Trees",
      subject: "Data Structures",
      topic: "AVL Trees",
    },
    ...overrides,
  };
}

test("atomically prepends a learning note and returns the existing note on repeat", async () => {
  const collection = new MemoryNotesCollection();
  const first = await appendLearningNote(collection, "user-1", "profile-a", topicNote());
  const repeated = await appendLearningNote(
    collection,
    "user-1",
    "profile-a",
    topicNote({ id: "different-client-id" }),
  );

  assert.equal(first.created, true);
  assert.equal(repeated.created, false);
  assert.equal(repeated.note.id, "learning-note-1");
  assert.equal(collection.document.notes.length, 1);
});

test("shared notes are editable personal copies scoped to the receiving profile", async () => {
  const collection = new MemoryNotesCollection();
  const db = { collection: name => { assert.equal(name, "notes"); return collection; } };
  const owner = { userId: "friend", academicProfileId: "one" };
  await appendLearningNote(collection, owner.userId, owner.academicProfileId, topicNote());
  const existing = structuredClone(collection.document.notes[0]);
  const source = noteItem({
    id: "private-id", topic: "Stacks", details: "First paragraph.\nSecond paragraph.",
    leftTopics: ["Push", "Pop"], priority: "High", status: "Resolved", planned: true,
  });
  const share = {
    _id: "private-link-identifier", title: "Revision notes", type: "note",
    sections: studySections(source.sections, "note"),
  };
  const result = await saveSharedNote(db, owner, share);
  assert.equal(result.status, 201);
  const [copy, previous] = collection.document.notes;
  assert.deepEqual(previous, existing);
  assert.deepEqual(result.body, { noteId: copy.id });
  assert.notEqual(copy.id, "private-id");
  assert.equal(copy.topic, "Revision notes");
  assert.equal(copy.details, "First paragraph.\nSecond paragraph.\nPush\nPop");
  assert.equal(copy.status, "Open");
  assert.equal(copy.priority, undefined);
  assert.equal(copy.planned, undefined);
  assert.ok(!JSON.stringify(copy).includes(share._id));
  assert.equal(await savedNoteId(db, owner, share._id), copy.id);
  assert.equal(await savedNoteId(db, { ...owner, academicProfileId: "two" }, share._id), null);
  assert.equal(await savedNoteId(db, { ...owner, userId: "someone-else" }, share._id), null);

  Object.assign(copy, { topic: "My title", details: "My changes", priority: "Low", status: "Resolved" });
  assert.deepEqual(await saveSharedNote(db, owner, share), { status: 200, body: result.body });
  assert.equal(collection.document.notes.length, 2);
  assert.equal(collection.document.notes[0].details, "My changes");
  assert.equal(collection.document.notes[0].status, "Resolved");
  assert.equal(share.sections[0].text, source.sections[0].text);

  collection.document.notes.shift();
  assert.equal(await savedNoteId(db, owner, share._id), null);
  const again = await saveSharedNote(db, owner, share);
  assert.equal(again.status, 201);
  assert.notEqual(again.body.noteId, copy.id);
});

test("concurrent imports of the same link save once, independent links with the same title stay separate", async () => {
  const collection = new MemoryNotesCollection();
  const db = { collection: () => collection };
  const owner = { userId: "friend", academicProfileId: "one" };
  const share = {
    _id: "one", title: "Study", type: "note",
    sections: [{ title: "Study", text: "Full text ".repeat(1200).trim() }],
  };
  const [first, second] = await Promise.all([saveSharedNote(db, owner, share), saveSharedNote(db, owner, share)]);
  assert.deepEqual(first.body, second.body);
  assert.equal(collection.document.notes.length, 1);
  assert.equal(collection.document.notes[0].details, share.sections[0].text);
  const third = await saveSharedNote(db, owner, { ...share, _id: "two" });
  assert.notEqual(third.body.noteId, first.body.noteId);
  assert.equal(collection.document.notes.length, 2);
});

function noteRoutes(collection, withProfileWriteFence = async (_db, _req, write) => write()) {
  const routes = new Map();
  const app = {};
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    app[method.toLowerCase()] = (path, handler) => routes.set(method + path, handler);
  }
  registerLearningNoteRoutes(app, {
    getDb: async () => ({ collection: () => collection }),
    withProfileWriteFence,
    requireAuth: (handler) => handler,
  });
  return async (path, body, academicProfileId = "profile-a", method = "POST", id) => {
    const response = {
      statusCode: 200,
      status(statusCode) { this.statusCode = statusCode; return this; },
      json(result) { this.body = result; return this; },
    };
    const handler = routes.get(method + path);
    assert.ok(handler, `Expected ${method} ${path}`);
    await handler({ academicProfileId, body, method, params: { id }, user: { _id: "user-1" } }, response);
    return { statusCode: response.statusCode, body: response.body };
  };
}

test("CodeMatrix saves exact source and language once and runs the current note text", async () => {
  const collection = new MemoryNotesCollection();
  const post = noteRoutes(collection);
  const path = "/api/notes/code-matrix";
  const code = "\nif True:\n\tprint('hello')\n\n\n" + "#".repeat(9000);
  const body = { requestId: "my-save", language: "python", code };
  const response = await post(path, body);
  assert.equal(response.statusCode, 201);
  assert.equal((await post(path, body)).body.created, false);
  const { notes, academicProfileId } = collection.document;
  assert.equal(academicProfileId, "profile-a");
  assert.equal(notes.length, 1);
  const [note] = notes;
  assert.equal(response.body.noteId, note.id);
  assert.equal(note.details, code);
  assert.equal(note.folderId, undefined);
  const launch = normalizeCodeMatrixLaunch(buildNoteCodeMatrixLaunch(note));
  assert.equal(launch.code, code);
  assert.equal(launch.language, "python");
  assert.equal(launch.source, "note");
  assert.equal(buildNoteCodeMatrixLaunch({ ...note, details: "print(5)" }).code, "print(5)");
  for (const invalid of [
    { topic: note.topic, details: code }, { ...note, source: "start-learning" },
    { ...note, sourceKey: "selection:my-save" }, { ...note, collaboration: { role: "editor" } },
    { ...note, details: "   " }, { ...note, codeMatrix: { language: "unknown" } },
  ]) assert.equal(buildNoteCodeMatrixLaunch(invalid), null);
});

test("CodeMatrix saves only to a current folder in this profile and keeps the note executable", async () => {
  const collection = new MemoryNotesCollection();
  const call = noteRoutes(collection);
  const path = "/api/notes/code-matrix";
  const { body: { folders: [folder] } } = await call("/api/notes/folders", { name: "Algorithms" });
  const body = { requestId: "snippet", language: "javascript", code: "console.log(42)", folderId: folder.id };
  assert.equal((await call(path, body, "profile-b")).statusCode, 404);
  assert.equal((await call(path, { ...body, folderId: "removed" })).statusCode, 404);
  assert.equal(collection.document.notes.length, 0);

  const saved = await call(path, body);
  assert.equal(saved.statusCode, 201);
  assert.equal((await call(path, body)).body.created, false);
  assert.equal(collection.document.notes.length, 1);
  const [note] = collection.document.notes;
  assert.equal(note.folderId, folder.id);
  assert.equal(buildNoteCodeMatrixLaunch(note).code, body.code);

  await call("/api/notes/folders/:id", null, "profile-a", "DELETE", folder.id);
  const retry = { ...body, requestId: "next" };
  assert.equal((await call(path, retry)).statusCode, 404);
  assert.equal((await call(path, { ...retry, folderId: "" })).statusCode, 201);
  assert.equal(collection.document.notes[0].folderId, undefined);
});

test("CodeMatrix validates every file and retains only the two web companions", async () => {
  const collection = new MemoryNotesCollection();
  const post = noteRoutes(collection);
  const path = "/api/notes/code-matrix";
  const webFiles = { html: "<h1>Hi</h1>", css: "" };
  const body = { requestId: "web", language: "javascript", code: "document.title = 'Hi'", webFiles };
  for (const invalid of [
    { requestId: "" }, { language: "bad" }, { language: "python" }, { code: " " },
    { code: "é".repeat(25001) }, { webFiles: {} }, { webFiles: { ...webFiles, css: "c".repeat(50001) } },
    { language: "html", webFiles: undefined },
  ]) assert.equal((await post(path, { ...body, ...invalid })).statusCode, 400);
  assert.equal(collection.document, null);
  assert.equal((await post(path, { ...body, webFiles: { ...webFiles, javascript: "wrong", python: "ignored" } })).statusCode, 201);
  const launch = normalizeCodeMatrixLaunch(buildNoteCodeMatrixLaunch(collection.document.notes[0]));
  assert.equal(launch.code, body.code);
  assert.deepEqual(launch.webFiles, webFiles);
  assert.deepEqual(normalizeCodeMatrixLaunch(launch), launch);
});

test("profile folders work on empty boards, accept selections, and can be removed without deleting notes", async () => {
  const collection = new MemoryNotesCollection();
  const call = noteRoutes(collection);
  const path = "/api/notes/folders";
  const result = await call(path, { name: " Data   structures " });
  assert.equal(result.statusCode, 201);
  const [{ id, name }] = result.body.folders;
  assert.equal(name, "Data structures");
  assert.equal((await call(path, { name: "data structures" })).statusCode, 409);
  for (const invalid of [" ", "a".repeat(81), 1]) assert.equal((await call(path, { name: invalid })).statusCode, 400);
  assert.deepEqual((await call(path, {}, "profile-b", "GET")).body.folders, []);
  const body = { text: "A study excerpt", requestId: "excerpt", folderId: id };
  assert.equal((await call("/api/notes/selection", body, "profile-b")).statusCode, 404);
  const selection = await call("/api/notes/selection", body);
  assert.equal(selection.statusCode, 201);
  assert.equal(collection.document.notes[0].folderId, id);
  const renamed = await call(path + "/:id", { name: "Trees" }, "profile-a", "PATCH", id);
  assert.deepEqual(renamed.body.folders, [{ id, name: "Trees" }]);
  assert.deepEqual((await call(path, {}, "profile-a", "GET")).body, renamed.body);
  collection.document.notes[0].archivedAt = "2026-11-30";
  const removed = await call(path + "/:id", null, "profile-a", "DELETE", id);
  assert.deepEqual(removed.body.folders, []);
  assert.equal(collection.document.notes[0].folderId, undefined);
  assert.equal(collection.document.notes[0].archivedAt, "2026-11-30");
  assert.equal(collection.document.notes[0].id, selection.body.noteId);
  assert.equal((await call("/api/notes/selection", { ...body, requestId: "retry" })).statusCode, 404);
});

test("creating a folder from a selection moves exactly those notes or changes nothing", async () => {
  const collection = new MemoryNotesCollection();
  const call = noteRoutes(collection);
  const path = "/api/notes/folders";
  const notes = [{ id: "a", details: "Latest draft" }, { id: "b", folderId: "old" }, { id: "c" }];
  collection.document = { userId: "user-1", academicProfileId: "profile-a", notes: structuredClone(notes), folders: [] };
  for (const noteIds of [[], [{ $ne: 1 }], "a"]) {
    assert.equal((await call(path, { name: "Study", noteIds })).statusCode, 400);
  }
  const body = { name: "Study", noteIds: ["a", "b"] };
  assert.equal((await call(path, body, "profile-b")).statusCode, 409);
  assert.equal((await call(path, { ...body, noteIds: ["a", "missing"] })).statusCode, 409);
  assert.deepEqual(collection.document.folders, []);
  assert.deepEqual(collection.document.notes, notes);
  const created = await call(path, body);
  assert.equal(created.statusCode, 201);
  const folderId = created.body.folders[0].id;
  assert.deepEqual(collection.document.notes, [{ ...notes[0], folderId }, { ...notes[1], folderId }, notes[2]]);
  assert.equal((await call(path, { ...body, noteIds: ["c"] })).statusCode, 409);
  assert.deepEqual(collection.document.notes[2], notes[2]);
});

test("registers POST /api/notes and reports created versus already saved", async () => {
  const post = noteRoutes(new MemoryNotesCollection());
  const first = await post("/api/notes", { note: topicNote() });
  assert.equal(first.statusCode, 201);
  assert.equal(first.body.created, true);
  const repeat = await post("/api/notes", { note: topicNote() });
  assert.equal(repeat.statusCode, 200);
  assert.equal(repeat.body.created, false);
});

test("a selection becomes a plain editable note with its exact text, independent of topic saves", async () => {
  const collection = new MemoryNotesCollection();
  const post = noteRoutes(collection);
  await post("/api/notes", { note: topicNote() });
  const text = "  AVL   Trees\n\n\tΔ ≤ 1\n" + "long passage ".repeat(1_000);
  const body = { text, requestId: "first", status: "Resolved", academicProfileId: "other", sourceKey: "untrusted" };
  const saved = await post("/api/notes/selection", body);
  assert.equal(saved.statusCode, 201);
  const { notes, userId, academicProfileId } = collection.document;
  assert.equal(userId, "user-1");
  assert.equal(academicProfileId, "profile-a");
  assert.equal(notes[1].id, "learning-note-1");
  const note = notes[0];
  assert.equal(saved.body.noteId, note.id);
  assert.equal(note.topic, "AVL Trees");
  assert.equal(note.details, text);
  assert.equal(note.status, "Open");
  assert.equal(note.priority, undefined);
  assert.deepEqual(note.detailsRich, []);
  assert.equal(note.sourceKey, "selection:first");

  note.details = "My edit";
  const retry = await post("/api/notes/selection", body);
  assert.deepEqual(retry, { statusCode: 200, body: { created: false, noteId: note.id } });
  assert.equal(notes[0].details, "My edit");
  const second = await post("/api/notes/selection", { text, requestId: "second" });
  assert.notEqual(second.body.noteId, note.id);
  assert.equal(notes.length, 3);
});

test("selection saves reject invalid input and respect profile transitions", async () => {
  const collection = new MemoryNotesCollection();
  const post = noteRoutes(collection, async () => {
    throw Object.assign(new Error("Profile changed"), { status: 409, code: "ACADEMIC_PROFILE_CONTEXT_CHANGED" });
  });
  const path = "/api/notes/selection";
  const valid = { text: "Selected text", requestId: "abc" };
  for (const input of [null, { ...valid, text: "\n  " }, { ...valid, text: {} }, { ...valid, requestId: " " }]) {
    assert.equal((await post(path, input)).statusCode, 400);
  }
  assert.equal((await post(path, { ...valid, text: "A".repeat(450_001) })).statusCode, 413);
  assert.equal((await post(path, valid, "")).body.code, "ACADEMIC_PROFILE_CONTEXT_REQUIRED");
  const blocked = await post(path, valid);
  assert.equal(blocked.statusCode, 409);
  assert.equal(blocked.body.code, "ACADEMIC_PROFILE_CONTEXT_CHANGED");
  assert.equal(collection.document, null);
});
