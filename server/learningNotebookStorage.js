import { ObjectId } from "mongodb";
import {
  MAX_LEARNING_NOTEBOOKS_PER_USER,
  normalizeLearningNotebook,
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

export async function findOrCreatePreparationWorkspace(collection, req, timestamp, artifactKind) {
  const medical = artifactKind === MEDICAL_TRAINING_WORKSPACE_ARTIFACT_KIND;
  if (!medical && artifactKind !== PLACEMENT_WORKSPACE_ARTIFACT_KIND) throw new TypeError("Unknown preparation workspace.");
  const filter = academicProfileFilter(req, { artifactKind });
  const existing = await collection.findOne(filter);
  if (existing) return { created: false, document: existing };

  const workspaceId = new ObjectId();
  const normalized = normalizeLearningNotebook({
    artifactKind,
    title: medical ? "Medical training workspace" : "Placement preparation workspace",
    subjectName: medical ? "Custom medical training context" : "Custom placement context",
    overview: "",
    chapters: [],
    importantQuestions: [],
    revisedNotes: [],
    sources: [],
  }, {
    id: String(workspaceId),
    profile: req.user,
    sources: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    model: "",
    preserveLegacyMedicalCareer: true,
  });
  const document = {
    _id: workspaceId,
    ...persistenceDocument(
      normalized,
      req.user._id,
      filter.academicProfileId,
      timestamp,
    ),
  };

  try {
    await collection.insertOne(document);
    return { created: true, document };
  } catch (error) {
    if (Number(error?.code) !== 11000) throw error;
    const racedWorkspace = await collection.findOne(filter);
    if (racedWorkspace) return { created: false, document: racedWorkspace };
    throw error;
  }
}
