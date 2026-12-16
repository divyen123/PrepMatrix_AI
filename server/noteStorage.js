export async function findNoteBySourceKey(collection, userId, academicProfileId, sourceKey) {
  const document = await collection.findOne(
    { userId, academicProfileId, "notes.sourceKey": sourceKey },
    { projection: { "notes.$": 1 } },
  );
  return Array.isArray(document?.notes)
    ? document.notes.find((note) => note?.sourceKey === sourceKey) || null
    : null;
}

// Call inside the profile write fence using a server-prepared note with a stable source key.
// Repeating a save must never replace a student's edits, completion or planner links.
export async function appendNoteOnce(collection, userId, academicProfileId, note, beforeWrite) {
  const assertWritable = typeof beforeWrite === "function" ? beforeWrite : async () => undefined;
  const existing = await findNoteBySourceKey(collection, userId, academicProfileId, note.sourceKey);
  if (existing) return { created: false, note: existing };

  const update = {
    $push: { notes: { $each: [note], $position: 0 } },
    $set: { updatedAt: new Date() },
  };
  const filter = { userId, academicProfileId, "notes.sourceKey": { $ne: note.sourceKey } };
  await assertWritable();
  const updateResult = await collection.updateOne(filter, update);
  if (updateResult.modifiedCount > 0) return { created: true, note };

  const concurrentExisting = await findNoteBySourceKey(
    collection,
    userId,
    academicProfileId,
    note.sourceKey,
  );
  if (concurrentExisting) return { created: false, note: concurrentExisting };

  try {
    await assertWritable();
    await collection.insertOne({
      userId,
      academicProfileId,
      notes: [note],
      updatedAt: new Date(),
    });
    return { created: true, note };
  } catch (error) {
    // A concurrent first note can create the user's document between update and insert.
    await assertWritable();
    const retryResult = await collection.updateOne(filter, update);
    if (retryResult.modifiedCount > 0) return { created: true, note };

    const retryExisting = await findNoteBySourceKey(
      collection,
      userId,
      academicProfileId,
      note.sourceKey,
    );
    if (retryExisting) return { created: false, note: retryExisting };
    throw error;
  }
}
