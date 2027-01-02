import { createContext, useContext } from "react";

export const AI_FEATURES = Object.freeze({
  CHAT: "chat",
  CODE_REVIEW: "code_review",
  QUIZ: "quiz",
  CAREER_ANALYSIS: "career_analysis",
  LEARNING_NOTEBOOK: "learning_notebook",
  NOTEBOOK_VISUALS: "notebook_visuals",
  TEACH_BACK: "teach_back",
  SECURE_EXAM: "secure_exam",
  QUESTION_PAPER: "question_paper",
  ANSWER_COACH: "answer_coach",
  SUBJECT_SYLLABUS: "subject_syllabus",
});

export const AI_DEFAULT_COSTS = Object.freeze({
  [AI_FEATURES.CHAT]: 1,
  [AI_FEATURES.CODE_REVIEW]: 1,
  [AI_FEATURES.QUIZ]: 3,
  [AI_FEATURES.CAREER_ANALYSIS]: 5,
  [AI_FEATURES.LEARNING_NOTEBOOK]: 10,
  [AI_FEATURES.NOTEBOOK_VISUALS]: 1,
  [AI_FEATURES.TEACH_BACK]: 1,
  [AI_FEATURES.SECURE_EXAM]: 15,
  [AI_FEATURES.QUESTION_PAPER]: 15,
  [AI_FEATURES.ANSWER_COACH]: 8,
  [AI_FEATURES.SUBJECT_SYLLABUS]: 1,
});

export const AI_FEATURE_LABELS = Object.freeze({
  [AI_FEATURES.CHAT]: "Study chat or voice question",
  [AI_FEATURES.CODE_REVIEW]: "CodeMatrix error review",
  [AI_FEATURES.QUIZ]: "Quiz generation",
  [AI_FEATURES.CAREER_ANALYSIS]: "Professional-topic analysis",
  [AI_FEATURES.LEARNING_NOTEBOOK]: "Learning notebook",
  [AI_FEATURES.NOTEBOOK_VISUALS]: "Extra notebook visuals",
  [AI_FEATURES.TEACH_BACK]: "Teach-back review",
  [AI_FEATURES.SECURE_EXAM]: "Secure exam preparation",
  [AI_FEATURES.QUESTION_PAPER]: "Question paper",
  [AI_FEATURES.ANSWER_COACH]: "Answer coach review",
  [AI_FEATURES.SUBJECT_SYLLABUS]: "Syllabus extraction",
});

const FEATURE_ALIASES = Object.freeze({
  chat: AI_FEATURES.CHAT,
  study_chat: AI_FEATURES.CHAT,
  studyChat: AI_FEATURES.CHAT,
  voice: AI_FEATURES.CHAT,
  quiz: AI_FEATURES.QUIZ,
  quiz_generation: AI_FEATURES.QUIZ,
  quizGeneration: AI_FEATURES.QUIZ,
  career: AI_FEATURES.CAREER_ANALYSIS,
  career_analysis: AI_FEATURES.CAREER_ANALYSIS,
  careerAnalysis: AI_FEATURES.CAREER_ANALYSIS,
  notebook: AI_FEATURES.LEARNING_NOTEBOOK,
  learning_notebook: AI_FEATURES.LEARNING_NOTEBOOK,
  learningNotebook: AI_FEATURES.LEARNING_NOTEBOOK,
  notebook_visuals: AI_FEATURES.NOTEBOOK_VISUALS,
  secure_exam: AI_FEATURES.SECURE_EXAM,
  secureExam: AI_FEATURES.SECURE_EXAM,
  secureExamPreparation: AI_FEATURES.SECURE_EXAM,
  question_paper: AI_FEATURES.QUESTION_PAPER,
  questionPaper: AI_FEATURES.QUESTION_PAPER,
  questionPaperGeneration: AI_FEATURES.QUESTION_PAPER,
  answer_coach: AI_FEATURES.ANSWER_COACH,
  answerCoach: AI_FEATURES.ANSWER_COACH,
  subject_syllabus: AI_FEATURES.SUBJECT_SYLLABUS,
});

export const AiQuotaContext = createContext(null);

export function canonicalAiFeature(feature) {
  return FEATURE_ALIASES[feature] || feature;
}

// The monthly balance still belongs to PrepMatrix when a personal key is in use.
export function getAiCreditPolicy(quota) {
  const isPersonal = quota?.source === "personal";
  const isKnown = Number.isFinite(quota?.remaining);
  const getCost = (feature) => {
    if (isPersonal) return 0;
    const name = canonicalAiFeature(feature);
    return quota?.costs?.[name] ?? AI_DEFAULT_COSTS[name] ?? 0;
  };
  const hasInsufficientCredits = (feature) => !isPersonal && isKnown && quota.remaining < getCost(feature);
  // The website can be newer than the server it talks to. The server lists the features it has.
  const isSupported = (feature) => !quota?.features?.length || quota.features.includes(canonicalAiFeature(feature));
  return { isPersonal, isKnown, getCost, hasInsufficientCredits, isSupported };
}

export function getAiRequestErrorMessage(error, fallback = "The AI request could not be completed.") {
  const code = error?.code || error?.details?.code;
  const serverMessage = error instanceof Error && error.message ? error.message : fallback;

  // An error page instead of an answer: the server is older than this website, or it stopped part-way.
  if (error?.details && !error.details.error && !code) {
    if (error.status === 404) {
      return "PrepMatrix is still updating, so this isn't ready yet. Nothing was charged. Please try again later.";
    }
    if (error.status >= 500) return "The server stopped answering. Please try again in a moment.";
  }
  if (code === "AI_SOURCE_CHANGED") {
    return "Your AI source changed. Check the active source in Settings before trying again.";
  }
  if (error?.aiSource === "personal" || String(code || "").startsWith("AI_PERSONAL_")) {
    if (code === "AI_PROVIDER_RATE_LIMITED") {
      return "Your API key reached its provider limit. Try again later or choose PrepMatrix AI in Settings.";
    }
    if (code === "AI_PROVIDER_UNAVAILABLE") {
      return "Your API provider is unavailable. Try again later or check your key in Settings.";
    }
    return serverMessage;
  }
  if (code === "AI_USER_QUOTA_EXHAUSTED") {
    return "You do not have enough AI credits for this action. Your work is still here, and your balance will reset next month.";
  }
  if (code === "AI_PROVIDER_RATE_LIMITED") {
    return "The shared AI provider is busy right now. Your AI credits were refunded, and your work is still here to retry.";
  }
  if (code === "AI_PROVIDER_UNAVAILABLE") {
    return "The AI provider is temporarily unavailable. Your AI credits were refunded, and your work is still here to retry.";
  }
  if (code === "AI_QUOTA_UNAVAILABLE") {
    return "Your AI balance could not be verified safely. Your work is still here; retry this same request shortly.";
  }
  if (code === "AI_REQUEST_IN_PROGRESS") {
    return "This AI request is already in progress. Please wait for it to finish; it will not be charged twice.";
  }
  if (error?.details?.creditsRefunded) {
    return /credits were refunded/iu.test(serverMessage)
      ? serverMessage
      : serverMessage + " Your AI credits were refunded.";
  }
  return serverMessage;
}

export function createAiIdempotencyKey() {
  return crypto.randomUUID();
}

export function useAiQuota() {
  const value = useContext(AiQuotaContext);
  if (!value) throw new Error("useAiQuota must be used within AiQuotaProvider.");
  return value;
}
