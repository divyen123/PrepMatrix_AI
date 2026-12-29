import { createHash, randomUUID } from "node:crypto";
import { appendNoteOnce, findNoteBySourceKey } from "./noteStorage.js";

// Keep a one-way identifier for repeat saves, never the link that grants access.
const noteSourceKey = shareId => "shared-note:" + createHash("sha256").update(shareId).digest("hex");

// Only newly issued, single-account note invitations support shared editing.
// Older shares may have an "editor" invite but must stay read-only.
export function isEditorNote(share) {
  return share.type === "note" && share.collaborative === true && share.audience === "invite";
}

export function noteParticipant(share, { userId, academicProfileId }) {
  if (!isEditorNote(share) || share.revoked || (share.expiresAt && share.expiresAt <= new Date())) return null;
  const friend = share.invites[0];
  if (friend?.role !== "editor") return null;
  if (String(share.userId) === String(userId) && share.academicProfileId === academicProfileId) return "owner";
  if (String(friend.id) === String(userId) && (!share.editorProfileId || share.editorProfileId === academicProfileId)) return "editor";
  return null;
}

// Personal metadata such as folders, planner links and completion is never synced.
export function sharedNoteContent(share, role) {
  const partner = role === "owner" ? share.invites[0].name : share.ownerName;
  return {
    topic: share.title + " with " + partner,
    details: share.sections[0].text,
    detailsRich: share.sections[0].detailsRich || [],
    collaboration: { id: share._id, title: share.title, partner, role, revision: share.revision },
  };
}

// A single authoritative revision protects against stale whole-board PUTs and
// out-of-order saves. After expiry or revocation the last saved text is personal.
export async function sharedNoteUpdates(db, profile, versions) {
  const ids = Object.keys(versions).filter(id => /^[\w-]{24}$/.test(id));
  if (!ids.length) return {};
  const updates = Object.fromEntries(ids.map(id => [id, null]));
  const shares = await db.collection("studyShares").find({
    _id: { $in: ids }, type: "note", collaborative: true,
    $or: [profile, { "invites.id": profile.userId, editorProfileId: profile.academicProfileId }],
  }).toArray();
  for (const share of shares) {
    const role = noteParticipant(share, profile);
    if (!role || (role === "editor" && !share.editorProfileId)) continue;
    if (versions[share._id] === share.revision) delete updates[share._id];
    else updates[share._id] = sharedNoteContent(share, role);
  }
  return updates;
}

export async function refreshSharedNotes(db, profile, notes) {
  const versions = Object.fromEntries(notes.filter(note => typeof note?.collaboration?.id === "string")
    .map(note => [note.collaboration.id, 0]));
  if (!Object.keys(versions).length) return notes;
  const updates = await sharedNoteUpdates(db, profile, versions);
  return notes.map(note => {
    if (!note?.collaboration) return note;
    const id = note.collaboration.id;
    if (typeof id === "string" && Object.hasOwn(updates, id) && updates[id] && note.sourceKey === noteSourceKey(id)) {
      return { ...note, ...updates[id] };
    }
    const copy = { ...note };
    delete copy.collaboration;
    return copy;
  });
}

// If a link ended between polls, the other person may have saved one last
// revision. Take it from this profile's own retained copy before detaching.
export async function pollSharedNotes(db, profile, versions) {
  const updates = await sharedNoteUpdates(db, profile, versions);
  const ended = Object.keys(updates).filter(id => !updates[id]);
  if (ended.length) {
    const board = await db.collection("notes").findOne(profile);
    const retained = new Map((board?.notes || []).map(note => [note.sourceKey, note]));
    for (const id of ended) {
      const copy = retained.get(noteSourceKey(id));
      if (copy) updates[id] = { topic: copy.topic, details: copy.details, detailsRich: copy.detailsRich, collaboration: null };
    }
  }
  return updates;
}

// The Notes page sends its whole board. A selection or a shared copy may have
// been added on another tab since it loaded. Only drop explicitly removed IDs.
export function mergeNoteBoard(stored, incoming, removedIds) {
  const removed = new Set(removedIds);
  const existing = new Map(stored.map(note => [note.id, note]));
  const submitted = new Set(incoming.map(note => note.id));
  const missing = stored.filter(note => !submitted.has(note.id) && !removed.has(note.id));
  const edits = incoming.filter(note => !removed.has(note.id) && (!note.collaboration || existing.has(note.id)));
  return [...missing, ...edits.map(note => {
    if (!note.collaboration) return note;
    // The dedicated editor endpoint owns these fields, even when a stale
    // client is unaware that collaboration has ended.
    const saved = existing.get(note.id);
    return {
      ...note, sourceKey: saved.sourceKey, collaboration: saved.collaboration,
      topic: saved.topic, details: saved.details, detailsRich: saved.detailsRich,
    };
  })];
}

export async function saveNoteBoard(db, profile, incoming, removedIds) {
  const boards = db.collection("notes");
  // A collaborator can write through from another account outside the local
  // profile lock. Retry with the latest board if that happened during a save.
  for (let attempt = 0; attempt < 3; attempt++) {
    const board = await boards.findOne(profile);
    const stored = board?.notes || [];
    const next = Array.isArray(removedIds) ? mergeNoteBoard(stored, incoming, removedIds) : incoming;
    // Only the CodeMatrix save route can mark a note as executable. A board
    // edit can change the visible source text, but cannot grant that marker.
    const codeNotes = new Map(stored.filter(note => note.source === "code-matrix").map(note => [note.id, note]));
    // A folder can have been removed in another tab since this board loaded.
    const folderIds = new Set(board?.folders?.map(folder => folder.id));
    const notes = await refreshSharedNotes(db, profile, next.map(note => {
      const saved = codeNotes.get(note.id);
      if (saved) {
        note = { ...note, source: saved.source, sourceKey: saved.sourceKey, codeMatrix: saved.codeMatrix };
      } else if (note.source === "code-matrix") {
        note = { ...note };
        delete note.source;
        delete note.sourceKey;
        delete note.codeMatrix;
      }
      if (!note.folderId || folderIds.has(note.folderId)) return note;
      const copy = { ...note };
      delete copy.folderId;
      return copy;
    }));
    const result = await boards.updateOne(
      board ? { ...profile, sharedRevision: board.sharedRevision ?? null } : profile,
      { $set: { notes, updatedAt: new Date() }, $setOnInsert: profile },
      { upsert: !board },
    );
    if (!result.matchedCount && !result.upsertedCount) continue;
    if (removedIds?.length) {
      const removed = new Set(removedIds);
      const links = stored.filter(note => removed.has(note.id) && note.collaboration?.role === "owner")
        .map(note => note.collaboration.id).filter(id => typeof id === "string");
      if (links.length) await db.collection("studyShares").deleteMany({
        ...profile, _id: { $in: links }, collaborative: true, type: "note",
      });
    }
    return notes;
  }
  throw Object.assign(new Error("Notes changed during the save. Try again."), { status: 409 });
}

// Keep both saved copies usable even after the link disappears. Never insert a
// deleted note, or write to an original note supplied by the client.
export async function updateSavedCopies(db, share) {
  const participants = [["owner", share.userId, share.academicProfileId]];
  if (share.editorProfileId) participants.push(["editor", share.invites[0].id, share.editorProfileId]);
  await Promise.all(participants.map(([role, userId, academicProfileId]) => {
    const fields = sharedNoteContent(share, role);
    fields.updatedAt = share.updatedAt.toISOString();
    return db.collection("notes").updateOne({
      userId, academicProfileId,
      notes: { $elemMatch: {
        sourceKey: noteSourceKey(share._id), "collaboration.id": share._id,
        "collaboration.revision": { $lte: share.revision },
      } },
    }, { $inc: { sharedRevision: 1 }, $set: {
      updatedAt: share.updatedAt,
      ...Object.fromEntries(Object.entries(fields).map(([key, value]) => ["notes.$." + key, value])),
    } });
  }));
}

export async function savedNoteId(db, { userId, academicProfileId }, shareId) {
  const note = await findNoteBySourceKey(db.collection("notes"), userId, academicProfileId, noteSourceKey(shareId));
  return note?.id || null;
}

export async function saveSharedNote(db, { userId, academicProfileId }, share, role) {
  const details = share.sections.map(section => share.sections.length === 1
    ? section.text
    : section.title + "\n" + section.text
  ).join("\n\n");
  const { note, created } = await appendNoteOnce(db.collection("notes"), userId, academicProfileId, {
    id: randomUUID(),
    topic: share.title,
    details,
    detailsRich: [],
    leftTopics: [],
    status: "Open",
    createdAt: new Date().toISOString(),
    sourceKey: noteSourceKey(share._id),
    ...(isEditorNote(share) && sharedNoteContent(share, role)),
  });
  return { status: created ? 201 : 200, body: { noteId: note.id, ...(isEditorNote(share) && { note }) } };
}
