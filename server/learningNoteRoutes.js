import { normalizeLearningTopicNote } from "../src/utils/learningNoteIntegration.js";
import {
  getRequestAcademicProfileId,
  withAcademicProfileWriteFence,
} from "./profileDataScope.js";
import { appendNoteOnce } from "./noteStorage.js";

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
