import { createHash } from "node:crypto";
import {
  MAX_LEARNING_ARTIFACT_HISTORY,
  MEDICAL_TRAINING_WORKSPACE_ARTIFACT_KIND,
  PLACEMENT_WORKSPACE_ARTIFACT_KIND,
  getLearningCareerEligibility,
  getLearningMedicalTrainingEligibility,
  normalizeLearningCareerTopicAnalysis,
  normalizeLearningMedicalTrainingAnalysis,
  normalizeLearningNotebook,
} from "../src/utils/learningNotebook.js";
import { sharedGuideDetail } from "../src/utils/studyContent.js";
import { learningNotebookRevisionFilter, nextLearningNotebookRevisionDate } from "./learningNotebookProgressMerge.js";
import { findOrCreatePreparationWorkspace, LEARNING_NOTEBOOKS_COLLECTION } from "./learningNotebookStorage.js";
import { hasUnsafeMedicalTrainingOutput, hasUnsafeMedicalTrainingChatOutput } from "./medicalTrainingChat.js";
import { academicProfileFilter } from "./profileDataScope.js";

function destination(share) {
  // Stable within a workspace, without storing the link that grants access.
  const historyId = "shared-" + createHash("sha256").update(share._id).digest("hex").slice(0, 24);
  if (share.type === "medical") return {
    historyId, artifactKind: MEDICAL_TRAINING_WORKSPACE_ARTIFACT_KIND, field: "medicalTraining",
    eligibility: getLearningMedicalTrainingEligibility,
  };
  return {
    historyId, artifactKind: PLACEMENT_WORKSPACE_ARTIFACT_KIND, field: "careerPreparation",
    eligibility: getLearningCareerEligibility,
  };
}

export async function savedPreparation(db, req, share) {
  const { historyId, artifactKind, field, eligibility } = destination(share);
  const access = eligibility(req.user);
  if (!access.enabled) return { saveUnavailable: access.reason };
  const existing = await db.collection(LEARNING_NOTEBOOKS_COLLECTION).findOne(
    academicProfileFilter(req, { artifactKind, [field + ".history.id"]: historyId }),
    { projection: { _id: 1 } },
  );
  return existing ? { notebookId: String(existing._id), historyId } : {};
}

function sectionKind(part, medical) {
  if (part.kind) return part.kind;
  if (part.group === "Study plan") return "phase";
  if (part.title === "Overview" && !part.group) return "overview";
  return medical ? "module" : "topic";
}

// Use structured exercises only when they reproduce the visible text even
// after the native guide's length and item limits have been applied.
function readDetail(part) {
  if (!part.detail) return null;
  const row = { ...part.detail, title: part.title };
  let normalized;
  if (part.kind === "phase") {
    normalized = normalizeLearningCareerTopicAnalysis({ preparationPlan: [row] }).preparationPlan[0];
  } else if (part.kind === "module") {
    normalized = normalizeLearningMedicalTrainingAnalysis({ modules: [row] }).modules[0];
  } else if (part.kind === "topic") {
    normalized = normalizeLearningCareerTopicAnalysis({ topics: [row] }).topics[0];
  }
  if (!normalized) return null;
  const content = sharedGuideDetail(part.kind, normalized);
  return content.text === part.text ? content.detail : null;
}

// Older links and edited sections have only the visible text. Split long
// passages at a line or word boundary when possible.
function textLessons({ title, text }, medical) {
  const lessons = [];
  while (text) {
    let end = Math.min(text.length, 3000);
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(" ", end));
      if (boundary > 2400) end = boundary;
      else if (/[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
    }
    lessons.push({
      title: lessons.length ? title.slice(0, 160) + " · " + (lessons.length + 1) : title,
      [medical ? "conceptOverview" : "explanation"]: text.slice(0, end),
    });
    text = text.slice(end).trimStart();
  }
  return lessons;
}

export function preparationFromShare(share) {
  const medical = share.type === "medical";
  const { historyId } = destination(share);
  const lessons = [];
  const plan = [];
  let overview = "";
  for (const part of share.sections) {
    const kind = sectionKind(part, medical);
    const detail = readDetail(part);
    if (kind === "overview" && !overview && part.text.length <= 3000) {
      overview = part.text;
    } else if (kind === "phase" && (detail || part.text.length <= 1800)) {
      plan.push({ title: part.title, ...(detail || { description: part.text }) });
    } else if (detail) {
      lessons.push({ title: part.title, ...detail });
    } else {
      lessons.push(...textLessons(part, medical));
    }
  }
  // A plan-only selection still needs a topic/module to open in the study view.
  if (!lessons.length) lessons.push(...share.sections.flatMap(part => textLessons(part, medical)));
  lessons.forEach((lesson, i) => { lesson.id = historyId + "-" + (i + 1); });
  if (medical) {
    const analysis = normalizeLearningMedicalTrainingAnalysis({
      trainingTitle: share.title, overview, modules: lessons, trainingPlan: plan,
    });
    return lessons.length && analysis.modules.length === lessons.length && analysis.trainingPlan.length === plan.length
      ? analysis : null;
  }
  const analysis = normalizeLearningCareerTopicAnalysis({
    targetRole: share.title, overview, topics: lessons, preparationPlan: plan,
  });
  return lessons.length && analysis.topics.length === lessons.length && analysis.preparationPlan.length === plan.length
    ? analysis : null;
}

// Called inside the recipient's profile write fence, after rechecking link access.
export async function saveSharedPreparation(db, req, share) {
  const existing = await savedPreparation(db, req, share);
  if (existing.saveUnavailable) return { status: 403, body: { error: existing.saveUnavailable } };
  if (existing.notebookId) return { status: 200, body: existing };
  const analysis = preparationFromShare(share);
  if (!analysis) return { status: 422, body: {
    error: "This selection is too large for one guide. Ask the owner to share fewer sections.",
  } };
  // Hashes generated above can contain phone-length runs of digits.
  // Check all shared text and the normalized content without those internal IDs.
  if (share.type === "medical" && (hasUnsafeMedicalTrainingOutput({
    ...analysis, modules: analysis.modules.map(module => ({ ...module, id: undefined })),
  }) || share.sections.some(part => hasUnsafeMedicalTrainingChatOutput(part.text)))) {
    return { status: 422, body: {
      code: "LEARNING_MEDICAL_TRAINING_UNSAFE",
      error: "Medical training must contain only fictional, de-identified educational cases. Ask the owner to review this guide.",
    } };
  }

  const { historyId, artifactKind, field } = destination(share);
  const collection = db.collection(LEARNING_NOTEBOOKS_COLLECTION);
  const now = new Date();
  const { document } = await findOrCreatePreparationWorkspace(collection, req, now, artifactKind);
  const body = { notebookId: String(document._id), historyId };
  // Keep existing entries untouched. Only older workspaces without a history
  // array need their original topicAnalysis converted into a history entry.
  const stored = document[field]?.history;
  const history = Array.isArray(stored) && stored.length ? stored
    : normalizeLearningNotebook(document, { profile: req.user, preserveLegacyMedicalCareer: true })[field].history;
  if (history.some(entry => entry?.id === historyId)) return { status: 200, body };
  if (history.length >= MAX_LEARNING_ARTIFACT_HISTORY) return { status: 409, body: {
    error: "Your preparation history is full. Delete a guide before saving another.",
  } };
  const updatedAt = nextLearningNotebookRevisionDate(now, document.updatedAt);
  const entry = {
    id: historyId, analysis, generatedAt: updatedAt.toISOString(), pinned: false, providerModel: "", source: "shared",
    ...(share.type === "placement" && { preparationSource: { type: "custom", label: "Shared preparation", context: share.title } }),
  };
  const change = { $set: { [field + ".topicAnalysis"]: analysis, updatedAt } };
  if (history === stored) {
    change.$push = { [field + ".history"]: { $each: [entry], $position: 0 } };
  } else {
    change.$set[field + ".history"] = [entry, ...history];
  }
  const update = await collection.updateOne(
    academicProfileFilter(req, { _id: document._id, artifactKind, ...learningNotebookRevisionFilter(document) }),
    change,
  );
  if (!update.matchedCount) return { status: 409, body: { error: "Your preparation history changed. Please save again." } };
  return { status: 201, body };
}
