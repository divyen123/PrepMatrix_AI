import { randomUUID } from "node:crypto";
import { normalizeCodeMatrixSnippet } from "../src/utils/codeMatrixNote.js";
import { CODE_MATRIX_LANGUAGES } from "../src/utils/codeMatrixWorkspace.js";
import { normalizeLearningTopicNote } from "../src/utils/learningNoteIntegration.js";
import {
  academicProfileFilter,
  getRequestAcademicProfileId,
  withAcademicProfileWriteFence,
} from "./profileDataScope.js";
import { appendNoteOnce } from "./noteStorage.js";

async function readFolders(collection, profile) {
  const board = await collection.findOne(profile, { projection: { folders: 1 } });
  return board?.folders || [];
}

// The profile fence serializes changes to folder names and membership. Never
// replace the notes array when changing a folder (shared copies can be edited).
async function changeFolder(collection, profile, { id, name, remove, noteIds }) {
  const current = await readFolders(collection, profile);
  if (id && !current.some(folder => folder.id === id)) {
    throw Object.assign(new Error("This folder no longer exists."), { status: 404 });
  }
  const updatedAt = new Date();
  if (remove) {
    const folders = current.filter(folder => folder.id !== id);
    await collection.updateOne(profile, {
      $set: { folders, updatedAt },
      $unset: { "notes.$[filed].folderId": "" },
    }, { arrayFilters: [{ "filed.folderId": id }] });
    return folders;
  }
  const title = typeof name === "string" ? name.trim().replace(/\s+/gu, " ") : "";
  if (!title || title.length > 80) {
    throw Object.assign(new Error("Enter a folder name between 1 and 80 characters."), { status: 400 });
  }
  if (current.some(folder => folder.id !== id && folder.name.toLowerCase() === title.toLowerCase())) {
    throw Object.assign(new Error("A folder with this name already exists."), { status: 409 });
  }
  const folders = id
    ? current.map(folder => folder.id === id ? { ...folder, name: title } : folder)
    : [...current, { id: randomUUID(), name: title }];
  if (noteIds !== undefined) {
    if (!Array.isArray(noteIds) || !noteIds.length || noteIds.some(key =>
      !(typeof key === "string" && key.trim()) && !Number.isSafeInteger(key))) {
      throw Object.assign(new Error("Select notes to move."), { status: 400 });
    }
    // Require every selected note to still exist. Create and file together
    // without replacing any edits made while the dialog was open.
    const result = await collection.updateOne({ ...profile, "notes.id": { $all: noteIds } }, {
      $set: { folders, updatedAt, "notes.$[filed].folderId": folders.at(-1).id },
    }, { arrayFilters: [{ "filed.id": { $in: noteIds } }] });
    if (!result.matchedCount) {
      throw Object.assign(new Error("The selection changed. Refresh your notes and try again."), { status: 409 });
    }
    return folders;
  }
  await collection.updateOne(profile, {
    $set: { folders, updatedAt }, $setOnInsert: { ...profile, notes: [] },
  }, { upsert: true });
  return folders;
}

function selectionTitle(text) {
  const firstLine = text.trim().split(/[\r\n]/u, 1)[0].replace(/\s+/gu, " ");
  const letters = Array.from(firstLine);
  return letters.length > 80 ? letters.slice(0, 79).join("").trimEnd() + "…" : firstLine;
}

export async function appendLearningNote(
  collection,
  userId,
  academicProfileId,
  input,
  options = {},
) {
  const {
    beforeWrite = null,
    ...normalizationOptions
  } = options || {};
  const note = normalizeLearningTopicNote(input, normalizationOptions);
  return appendNoteOnce(collection, userId, academicProfileId, note, beforeWrite);
}

export function registerLearningNoteRoutes(app, {
  getDb,
  withProfileWriteFence = withAcademicProfileWriteFence,
  requireAuth,
}) {
  // The selection toolbar only needs folder names, even on large boards.
  app.get("/api/notes/folders", requireAuth(async (req, res) => {
    const db = await getDb();
    res.json({ folders: await readFolders(db.collection("notes"), academicProfileFilter(req)) });
  }));

  const updateFolder = requireAuth(async (req, res) => {
    try {
      const db = await getDb();
      const folders = await withProfileWriteFence(db, req, () =>
        changeFolder(db.collection("notes"), academicProfileFilter(req), {
          id: req.params.id, name: req.body?.name, remove: req.method === "DELETE",
          noteIds: req.method === "POST" ? req.body?.noteIds : undefined,
        }),
      );
      return res.status(req.method === "POST" ? 201 : 200).json({ folders });
    } catch (error) {
      return res.status(error.status || 500).json({
        error: error.status ? error.message : "Could not update your folders. Try again.",
        ...(error.code && { code: error.code }),
      });
    }
  });
  app.post("/api/notes/folders", updateFolder);
  app.patch("/api/notes/folders/:id", updateFolder);
  app.delete("/api/notes/folders/:id", updateFolder);

  app.post("/api/notes/code-matrix", requireAuth(async (req, res) => {
    const { requestId, ...input } = req.body || {};
    const snippet = normalizeCodeMatrixSnippet(input);
    if (!snippet || typeof requestId !== "string" || !/^[\w-]{1,128}$/u.test(requestId)) {
      return res.status(400).json({ error: "Provide valid CodeMatrix code up to 50 KB per file." });
    }
    const { code, ...codeMatrix } = snippet;
    const file = CODE_MATRIX_LANGUAGES.find(item => item.id === codeMatrix.language);
    const note = {
      id: randomUUID(),
      source: "code-matrix",
      sourceKey: `code-matrix:${requestId}`,
      codeMatrix,
      topic: `CodeMatrix · ${codeMatrix.webFiles ? "Web preview" : file.label}`,
      details: code,
      detailsRich: [],
      leftTopics: [],
      status: "Open",
      createdAt: new Date().toISOString(),
    };
    try {
      const db = await getDb();
      const { created, note: saved } = await withProfileWriteFence(db, req, () =>
        appendNoteOnce(db.collection("notes"), req.user._id, getRequestAcademicProfileId(req), note));
      return res.status(created ? 201 : 200).json({ noteId: saved.id, created });
    } catch (error) {
      return res.status(error.status || 500).json({
        error: error.status ? error.message : "Could not save code to Notes. Try again.",
        ...(error.code && { code: error.code }),
      });
    }
  }));

  app.post("/api/notes/selection", requireAuth(async (req, res) => {
    const { text, requestId, folderId } = req.body || {};
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Select some text to save to Notes." });
    }
    if (text.length > 450_000) {
      return res.status(413).json({ error: "Select up to 450,000 characters at a time." });
    }
    if (typeof requestId !== "string" || !/^[\w-]{1,128}$/u.test(requestId)) {
      return res.status(400).json({ error: "A valid selection ID is required." });
    }

    try {
      const academicProfileId = getRequestAcademicProfileId(req);
      const db = await getDb();
      const selection = {
        id: randomUUID(),
        topic: selectionTitle(text),
        details: text,
        detailsRich: [],
        leftTopics: [],
        status: "Open",
        createdAt: new Date().toISOString(),
        sourceKey: `selection:${requestId}`,
        ...(folderId && { folderId }),
      };
      const { created, note } = await withProfileWriteFence(db, req, async () => {
        const collection = db.collection("notes");
        if (folderId && !(await readFolders(collection, academicProfileFilter(req))).some(f => f.id === folderId)) {
          throw Object.assign(new Error("This folder is no longer available. Choose another destination."), { status: 404 });
        }
        return appendNoteOnce(collection, req.user._id, academicProfileId, selection);
      });
      return res.status(created ? 201 : 200).json({ noteId: note.id, created });
    } catch (error) {
      return res.status(Number(error?.status) || 500).json({
        error: error?.status ? error.message : "Could not save the selected text. Try again.",
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  }));

  app.post("/api/notes", requireAuth(async (req, res) => {
    try {
      const db = await getDb();
      const academicProfileId = getRequestAcademicProfileId(req);
      const result = await withProfileWriteFence(
        db,
        req,
        () => appendLearningNote(
          db.collection("notes"),
          req.user._id,
          academicProfileId,
          req.body?.note,
        ),
      );
      return res.status(result.created ? 201 : 200).json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save this learning topic.";
      const isInputError = /required|topic/iu.test(message);
      const status = Number(error?.status) || (isInputError ? 400 : 500);
      return res.status(status).json({
        error: message,
        ...(error?.code ? { code: error.code } : {}),
      });
    }
  }));
}
