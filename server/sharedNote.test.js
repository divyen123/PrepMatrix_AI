import test from "node:test";
import assert from "node:assert/strict";
import { studyRole } from "./studyShareRoutes.js";
import {
  mergeNoteBoard, pollSharedNotes, refreshSharedNotes, saveNoteBoard, saveSharedNote, sharedNoteContent, updateSavedCopies,
} from "./sharedNote.js";

const owner = { userId: "ana", academicProfileId: "owner-profile" };
const friend = { userId: "ben", academicProfileId: "friend-profile" };
const share = {
  ...owner, _id: "s".repeat(24), title: "Stacks", ownerName: "Ana", audience: "invite",
  type: "note", collaborative: true, revision: 1, revoked: false,
  invites: [{ id: friend.userId, name: "Ben", role: "editor" }],
  editorProfileId: friend.academicProfileId, sections: [{ title: "Stacks", text: "Push and pop" }],
};
const privateNote = { id: "original", topic: "Stacks", details: "Push and pop", status: "Resolved", priority: "High" };

test("editing requires an explicit note invitation and the joined academic profile", () => {
  assert.equal(studyRole(share, owner), "owner");
  assert.equal(studyRole(share, friend), "editor");
  assert.equal(studyRole({ ...share, editorProfileId: undefined }, friend), "editor");
  for (const user of [owner, friend]) {
    assert.equal(studyRole(share, { ...user, academicProfileId: "different" }), null);
    assert.equal(studyRole({ ...share, revoked: true }, user), null);
    assert.equal(studyRole({ ...share, expiresAt: new Date(0) }, user), null);
  }
  assert.equal(studyRole(share, { ...friend, userId: "unknown" }), null);
  assert.equal(studyRole({ ...share, collaborative: false }, friend), "viewer");
  assert.equal(studyRole({ ...share, type: "notebook" }, friend), "viewer");
});

async function copyFor(user, role) {
  const board = { ...user, notes: [{ ...privateNote }] };
  const notes = {
    findOne: async () => board,
    updateOne: async (_, update) => {
      board.notes.unshift(...update.$push.notes.$each);
      return { modifiedCount: 1 };
    },
  };
  const db = { collection: () => notes };
  const result = await saveSharedNote(db, user, share, role);
  assert.equal(result.status, 201);
  assert.equal((await saveSharedNote(db, user, share, role)).body.noteId, result.body.noteId);
  assert.equal(board.notes.length, 2);
  assert.deepEqual(board.notes[1], privateNote);
  assert.notEqual(result.body.noteId, privateNote.id);
  return board.notes[0];
}

test("each person sees the other name once and personal metadata stays private", async () => {
  const first = await copyFor(owner, "owner");
  const second = await copyFor(friend, "editor");
  assert.equal(first.topic, "Stacks with Ben");
  assert.equal(second.topic, "Stacks with Ana");
  assert.equal(second.status, "Open");
  assert.equal(second.priority, undefined);
  assert.notEqual(first.id, second.id);
  const saved = { ...share, title: "Operations", revision: 2, updatedAt: new Date(), sections: [{ text: "New text" }] };
  const writes = [];
  await updateSavedCopies({ collection: () => ({ updateOne: (filter, update) => writes.push({ filter, update }) }) },
    saved);
  assert.equal(writes.length, 2);
  for (const { filter, update } of writes) {
    const editing = filter.userId === friend.userId;
    assert.equal(filter.academicProfileId, (editing ? friend : owner).academicProfileId);
    assert.equal(filter.notes.$elemMatch.sourceKey, first.sourceKey);
    assert.equal(update.$set["notes.$.topic"], editing ? "Operations with Ana" : "Operations with Ben");
    assert.equal(update.$set["notes.$.details"], "New text");
    assert.equal(update.$set["notes.$.priority"], undefined);
    assert.equal(update.$set["notes.$.status"], undefined);
  }
});

test("polls hide unrelated profiles and retain edits saved just before expiry", async () => {
  const originalCopy = await copyFor(friend, "editor");
  const newer = { ...share, revision: 2, sections: [{ text: "Last change" }] };
  const latest = { ...originalCopy, ...sharedNoteContent(newer, "editor"), planned: true };
  const db = { collection: name => name === "studyShares"
    ? { find: () => ({ toArray: async () => [newer] }) }
    : { findOne: async profile => profile === friend ? { notes: [latest] } : null } };
  const versions = { [share._id]: 1 };
  assert.deepEqual(await pollSharedNotes(db, friend, { [share._id]: 2 }), {});
  assert.deepEqual(await pollSharedNotes(db, { ...friend, userId: "stranger" }, versions), { [share._id]: null });
  assert.equal((await pollSharedNotes(db, friend, versions))[share._id].details, latest.details);
  const [refreshed] = await refreshSharedNotes(db, friend, [originalCopy]);
  assert.equal(refreshed.details, latest.details);
  assert.equal(refreshed.planned, undefined);
  newer.expiresAt = new Date(0);
  const ended = (await pollSharedNotes(db, friend, versions))[share._id];
  assert.equal(ended.details, latest.details);
  assert.equal(ended.collaboration, null);
  assert.equal((await refreshSharedNotes(db, friend, [latest]))[0].collaboration, undefined);
});

test("saving an old board cannot remove a newly shared or selected note", async () => {
  const copy = await copyFor(owner, "owner");
  const selection = { id: "selection", details: "Highlighted" };
  const current = [{ ...copy, details: "Changed by friend" }, selection, privateNote];
  assert.deepEqual(mergeNoteBoard(current, [privateNote], []), current);
  const merged = mergeNoteBoard(current, [{ ...copy, status: "Resolved" }, privateNote], [selection.id]);
  assert.equal(merged[0].details, "Changed by friend");
  assert.equal(merged[0].status, "Resolved");
  assert.deepEqual(merged[1], privateNote);
  assert.deepEqual(mergeNoteBoard(current, [privateNote], [copy.id, selection.id]), [privateNote]);
  assert.deepEqual(mergeNoteBoard([privateNote], [copy, privateNote], []), [privateNote]);
});

test("ordinary board writes preserve but cannot create a CodeMatrix note", async () => {
  const codeNote = { id: "code", source: "code-matrix", sourceKey: "code-matrix:first",
    codeMatrix: { language: "javascript" }, details: "console.log(1)" };
  const board = { ...owner, notes: [codeNote, privateNote] };
  const db = { collection: () => ({
    findOne: async () => board,
    updateOne: async () => ({ matchedCount: 1 }),
  }) };
  const [edited, ordinary] = await saveNoteBoard(db, owner, [
    { id: codeNote.id, details: "console.log(2)" }, { ...codeNote, id: privateNote.id },
  ], []);
  assert.deepEqual(edited, { ...codeNote, details: "console.log(2)" });
  assert.deepEqual(ordinary, { id: privateNote.id, details: codeNote.details });
});

test("saving an old board keeps valid folders and cannot restore a removed folder", async () => {
  const archived = { ...privateNote, archivedAt: "2026-10-01T12:00:00Z", planned: true };
  const filed = { ...privateNote, id: "filed", folderId: "active" };
  const board = { ...owner, folders: [{ id: "active", name: "Stacks" }], notes: [archived, filed] };
  const db = { collection: () => ({
    findOne: async () => board,
    updateOne: async (_, { $set }) => {
      Object.assign(board, $set);
      return { matchedCount: 1 };
    },
  }) };
  await saveNoteBoard(db, owner, [{ ...archived, folderId: "removed" }, filed], []);
  assert.deepEqual(board.notes, [archived, filed]);
  assert.deepEqual(board.folders, [{ id: "active", name: "Stacks" }]);
});
