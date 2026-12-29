import { CODE_MATRIX_LANGUAGES, CODE_MATRIX_MAX_CODE } from "./codeMatrixWorkspace.js";

const WEB_FILES = ["html", "css", "javascript"];

export function codeMatrixCompanions(language, drafts) {
  return Object.fromEntries(WEB_FILES.filter(id => id !== language).map(id => [id, drafts?.[id]]));
}

function validFile(text) {
  return typeof text === "string" && text.length <= CODE_MATRIX_MAX_CODE
    && new TextEncoder().encode(text).length <= CODE_MATRIX_MAX_CODE;
}

// The active file lives in note.details so edits and execution use the same text.
// A web preview also needs both companion files, even when one is deliberately empty.
export function normalizeCodeMatrixSnippet({ language, code, webFiles } = {}) {
  const file = CODE_MATRIX_LANGUAGES.find(item => item.id === language);
  if (!file || !validFile(code) || !code.trim()) return null;
  if (file.runtime !== "preview" && webFiles === undefined) return { language, code };
  if (!WEB_FILES.includes(language)) return null;
  const companions = codeMatrixCompanions(language, webFiles);
  if (!Object.values(companions).every(validFile)) return null;
  return { language, code, webFiles: companions };
}

export function buildNoteCodeMatrixLaunch(note) {
  if (note?.source !== "code-matrix" || note.collaboration
    || typeof note.sourceKey !== "string" || !/^code-matrix:[\w-]{1,128}$/u.test(note.sourceKey)) return null;
  const snippet = normalizeCodeMatrixSnippet({ ...note.codeMatrix, code: note.details });
  if (!snippet) return null;
  return {
    ...snippet,
    source: "note",
    id: note.sourceKey,
    title: note.topic || "Saved code",
    task: "Run the code saved in Notes.",
  };
}
