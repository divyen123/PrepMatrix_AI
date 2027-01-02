import { academicProfileStorageKey } from "./academicProfileScope.js";
import { quizSessionAnsweredCount, readQuizSession } from "./quizSession.js";

export const LEARNING_CHECKPOINT_EVENT = "prepmatrix:learning-checkpoint";
const keyFor = (profile, kind) => academicProfileStorageKey(profile, "continue-learning", kind);
const label = (text) => typeof text === "string" ? text.trim().slice(0, 180) : "";

// Store navigation details only. The notebook, compiler and quiz own the actual work.
function checkpoint(kind, data) {
  const title = label(data?.title);
  if (!title || !Number.isFinite(data.updatedAt)) return null;
  const base = { title, detail: label(data.detail), updatedAt: data.updatedAt };
  if (kind === "code") return {
    ...base, language: label(data.language), questionId: label(data.questionId), file: label(data.file),
  };
  if (kind !== "notebook" || !label(data.notebookId)) return null;
  return {
    ...base, notebookId: label(data.notebookId), topicId: label(data.topicId),
    tab: ["recall", "teach-back", "map"].includes(data.tab) ? data.tab : "notes",
  };
}

function readCheckpoint(profile, kind) {
  try {
    return checkpoint(kind, JSON.parse(window.localStorage.getItem(keyFor(profile, kind))));
  } catch {
    return null;
  }
}

export function saveLearningCheckpoint(profile, kind, data) {
  const key = keyFor(profile, kind);
  const entry = checkpoint(kind, { ...data, updatedAt: Date.now() });
  if (!key || !entry) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(entry));
    window.dispatchEvent(new Event(LEARNING_CHECKPOINT_EVENT));
  } catch {
    // Private browsing or storage limits must not interrupt study.
  }
}

export function clearLearningCheckpoint(profile, kind, notebookId) {
  const key = keyFor(profile, kind);
  if (!key || (notebookId && readCheckpoint(profile, kind)?.notebookId !== notebookId)) return;
  try {
    window.localStorage.removeItem(key);
    window.dispatchEvent(new Event(LEARNING_CHECKPOINT_EVENT));
  } catch {
    // Storage is optional.
  }
}

export function getLearningCheckpoints(profile, availableRoutes) {
  if (!profile || typeof window === "undefined") return [];
  const routes = availableRoutes?.map(item => typeof item === "string" ? item : item.to);
  const allowed = route => !routes || routes.includes(route);
  const items = [];
  const notebook = allowed("/learn") && readCheckpoint(profile, "notebook");
  if (notebook) {
    const query = new URLSearchParams({ resume: notebook.notebookId });
    if (notebook.topicId) query.set("topic", notebook.topicId);
    if (notebook.tab === "recall") query.set("recall", "1");
    else if (notebook.tab !== "notes") query.set("tab", notebook.tab);
    items.push({ ...notebook, kind: "notebook", to: "/learn?" + query });
  }
  const code = allowed("/learn/code-matrix") && readCheckpoint(profile, "code");
  if (code) items.push({ ...code, kind: "code", to: "/learn/code-matrix", state: { resumeCode: code } });
  if (allowed("/quiz")) {
    try {
      const quiz = readQuizSession(window.localStorage, profile);
      if (quiz) items.push({
        kind: "quiz",
        title: label(quiz.topic),
        detail: quizSessionAnsweredCount(quiz) + " of " + quiz.questions.length + " answered · " + quiz.subjectName,
        updatedAt: Date.parse(quiz.updatedAt),
        to: "/quiz?tab=solo",
        state: { resumeQuizId: quiz.sessionId },
      });
    } catch {
      // Accessing localStorage itself can throw.
    }
  }
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}
