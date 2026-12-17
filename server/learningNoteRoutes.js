import { randomUUID } from "node:crypto";
import { normalizeLearningTopicNote } from "../src/utils/learningNoteIntegration.js";
import {
  getRequestAcademicProfileId,
  withAcademicProfileWriteFence,
} from "./profileDataScope.js";
import { appendNoteOnce } from "./noteStorage.js";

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
  app.post("/api/notes/selection", requireAuth(async (req, res) => {
    const { text, requestId } = req.body || {};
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
        priority: "Medium",
        createdAt: new Date().toISOString(),
        sourceKey: `selection:${requestId}`,
      };
      const { created, note } = await withProfileWriteFence(db, req, () =>
        appendNoteOnce(db.collection("notes"), req.user._id, academicProfileId, selection),
      );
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
