import { createHash, randomUUID } from "node:crypto";
import { appendNoteOnce, findNoteBySourceKey } from "./noteStorage.js";

// Keep a one-way identifier for repeat saves, never the link that grants access.
const noteSourceKey = shareId => "shared-note:" + createHash("sha256").update(shareId).digest("hex");

export async function savedNoteId(db, { userId, academicProfileId }, shareId) {
  const note = await findNoteBySourceKey(db.collection("notes"), userId, academicProfileId, noteSourceKey(shareId));
  return note?.id || null;
}

export async function saveSharedNote(db, { userId, academicProfileId }, share) {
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
    priority: "Medium",
    status: "Open",
    createdAt: new Date().toISOString(),
    sourceKey: noteSourceKey(share._id),
  });
  return { status: created ? 201 : 200, body: { noteId: note.id } };
}
