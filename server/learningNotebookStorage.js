import {
  MAX_LEARNING_NOTEBOOKS_PER_USER,
  MEDICAL_TRAINING_WORKSPACE_ARTIFACT_KIND,
  PLACEMENT_WORKSPACE_ARTIFACT_KIND,
} from "../src/utils/learningNotebook.js";
import { academicProfileFilter } from "./profileDataScope.js";

export const LEARNING_NOTEBOOKS_COLLECTION = "learningNotebooks";

export async function notebookLimitError(collection, req) {
  const count = await collection.countDocuments(
    academicProfileFilter(req, {
      artifactKind: { $nin: [PLACEMENT_WORKSPACE_ARTIFACT_KIND, MEDICAL_TRAINING_WORKSPACE_ARTIFACT_KIND] },
    }),
    { limit: MAX_LEARNING_NOTEBOOKS_PER_USER },
  );
  if (count < MAX_LEARNING_NOTEBOOKS_PER_USER) return null;
  return {
    code: "LEARNING_NOTEBOOK_LIMIT_REACHED",
    error: `Save up to ${MAX_LEARNING_NOTEBOOKS_PER_USER} learning notebooks. Delete one before creating another.`,
  };
}

export function persistenceDocument(notebook, userId, academicProfileId, now, existingCreatedAt) {
  const bounded = { ...notebook };
  delete bounded.id;
  delete bounded.createdAt;
  delete bounded.updatedAt;
  // Learner requests shape generation but are intentionally not stored as raw fields.
  delete bounded.learningPrompt;
  delete bounded.requestedOutline;
  if (![PLACEMENT_WORKSPACE_ARTIFACT_KIND, MEDICAL_TRAINING_WORKSPACE_ARTIFACT_KIND]
    .includes(bounded.artifactKind)) {
    delete bounded.artifactKind;
  }
  return {
    ...bounded,
    userId,
    academicProfileId,
    createdAt: existingCreatedAt ? new Date(existingCreatedAt) : new Date(now),
    updatedAt: new Date(now),
  };
}
