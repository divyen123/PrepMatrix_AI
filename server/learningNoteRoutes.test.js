import assert from "node:assert/strict";
import test from "node:test";
import { noteItem } from "../src/utils/studyContent.js";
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

  async updateOne(query, update) {
    if (
      !this.document
      || this.document.userId !== query.userId
      || this.document.academicProfileId !== query.academicProfileId
    ) return { modifiedCount: 0 };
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
  assert.equal(copy.priority, "Medium");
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

test("registers POST /api/notes and reports created versus already saved", async () => {
  const collection = new MemoryNotesCollection();
  let route = null;
  const app = {
    post(path, handler) {
      route = { handler, path };
    },
  };
  registerLearningNoteRoutes(app, {
    getDb: async () => ({ collection: () => collection }),
    assertProfileWritable: async () => undefined,
    withProfileWriteFence: async (_db, _req, write) => write(),
    requireAuth: (handler) => handler,
  });
  assert.equal(route.path, "/api/notes");

  const response = {
    body: null,
    statusCode: 200,
    json(body) {
      this.body = body;
      return this;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
  };
  const request = {
    academicProfileId: "profile-a",
    body: { note: topicNote() },
    user: { _id: "user-1" },
  };
  await route.handler(request, response);
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.created, true);

  await route.handler(request, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.created, false);
});
