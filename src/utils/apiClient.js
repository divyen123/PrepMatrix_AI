import { clearExplicitLogout, wasExplicitlyLoggedOut } from "./authPersistence.js";

export const API_BASE = (import.meta.env?.VITE_API_URL || "").trim().replace(/\/+$/, "");
export const HAS_CONFIGURED_API = Boolean(API_BASE);
export const AUTH_RECOVERY_TIMEOUT_MS = 65000;
export const ACADEMIC_PROFILE_DELETE_TIMEOUT_MS = 90000;
export const AI_QUOTA_UPDATED_EVENT = "prepmatrixAiQuotaUpdated";
export const AI_SETTINGS_CHANGED_EVENT = "prepmatrix-ai-settings-change";
export const AI_PERSONAL_REQUEST_FAILED_EVENT = "prepmatrix-ai-personal-request-failed";
export const AI_AUTH_READY_EVENT = "prepmatrixAiAuthReady";
export const AI_AUTH_CLEARED_EVENT = "prepmatrixAiAuthCleared";
const AUTH_NOTICE_KEY = "prepmatrix_auth_notice";
const AI_IDEMPOTENCY_RECOVERY_TTL_MS = 30 * 60 * 1000;
const pendingAiIdempotencyKeys = new Map();
let activeAcademicProfileId = "";
let aiSource = "";

// Only the account's confirmed billing choice is needed on generation requests.
// Credentials stay on the server and are never copied into this state.
export function setApiAiSource(source) {
  aiSource = source === "personal" || source === "app" ? source : "";
}

function normalizeAcademicProfileId(value) {
  if (typeof value === "string") return value.trim();
  return String(value?.academicProfileId || value?.dataId || "").trim();
}

export function setApiAcademicProfileScope(value) {
  const nextId = normalizeAcademicProfileId(value);
  if (nextId !== activeAcademicProfileId) pendingAiIdempotencyKeys.clear();
  activeAcademicProfileId = nextId;
  return activeAcademicProfileId;
}

export function getApiAcademicProfileScope() {
  return activeAcademicProfileId;
}

async function createAiRequestFingerprint(path, method, body, academicProfileId = "") {
  const input = String(body || "");
  const prefix = `${String(method || "GET").toUpperCase()}:${path}:${academicProfileId}:`;
  if (globalThis.crypto?.subtle && typeof TextEncoder !== "undefined") {
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(prefix + input),
    );
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  let hash = 2166136261;
  const fallbackInput = prefix + input;
  for (let index = 0; index < fallbackInput.length; index += 1) {
    hash ^= fallbackInput.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${fallbackInput.length}:${(hash >>> 0).toString(16)}`;
}
function rememberAiIdempotencyKey(fingerprint, requestedKey) {
  if (!fingerprint || !requestedKey) return requestedKey;

  const now = Date.now();
  for (const [key, entry] of pendingAiIdempotencyKeys) {
    if (entry.expiresAt <= now) pendingAiIdempotencyKeys.delete(key);
  }

  const existing = pendingAiIdempotencyKeys.get(fingerprint);
  if (existing?.expiresAt > now) return existing.key;

  if (pendingAiIdempotencyKeys.size >= 100) {
    pendingAiIdempotencyKeys.delete(pendingAiIdempotencyKeys.keys().next().value);
  }
  pendingAiIdempotencyKeys.set(fingerprint, {
    key: requestedKey,
    expiresAt: now + AI_IDEMPOTENCY_RECOVERY_TTL_MS,
  });
  return requestedKey;
}

function finishAiIdempotencyRequest(fingerprint, responsePayload) {
  if (!fingerprint) return;
  const code = responsePayload?.code;
  if (code === "AI_REQUEST_IN_PROGRESS" || code === "AI_QUOTA_UNAVAILABLE") return;
  pendingAiIdempotencyKeys.delete(fingerprint);
}

export function clearStoredAuthState() {
  localStorage.removeItem("prepmatrix_auth_token");
  pendingAiIdempotencyKeys.clear();
  activeAcademicProfileId = "";
  setApiAiSource("");
  dispatchWindowEvent(AI_AUTH_CLEARED_EVENT);
}

export function responseEndsAuthSession(path, response, payload = {}) {
  if (response?.status !== 401) return false;
  if (path === "/api/auth/login" || path === "/api/auth/register") return false;

  return payload?.code === "AUTH_SESSION_INVALID"
    || payload?.code === "PASSWORD_CHANGED"
    // Keep compatibility with an older backend while the frontend and API
    // are rolling out independently. Validation failures use different copy.
    || payload?.error === "Login required.";
}

function dispatchWindowEvent(name, detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function notifySessionEnded(message, reason = "invalid") {
  if (typeof window === "undefined") return;
  const notice = message || "Your saved sign-in could not be confirmed.";
  window.sessionStorage.setItem(AUTH_NOTICE_KEY, notice);
  window.dispatchEvent(new CustomEvent("prepmatrixAuthSessionEnded", {
    detail: { message: notice, reason },
  }));
}

function numberHeader(response, name) {
  const value = response.headers.get(name);
  if (value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function extractAiQuotaUpdate(response, path = "") {
  // Account-balance reads are applied by AiQuotaProvider's request-sequenced
  // refresh. Publishing them here as well would let an older overlapping read
  // bypass that sequence guard and overwrite a newer confirmed balance.
  if (path === "/api/ai/quota") return null;

  const limit = numberHeader(response, "X-AI-Credit-Limit");
  const remaining = numberHeader(response, "X-AI-Credit-Remaining");
  const cost = numberHeader(response, "X-AI-Credit-Cost");
  const resetAt = response.headers.get("X-AI-Credit-Reset-At");
  const source = response.headers.get("X-AI-Source");
  const hasAiCreditHeaders = limit !== null || remaining !== null || cost !== null || Boolean(resetAt);

  // Other modules can expose their own `quota` payloads (for example the
  // Resume Builder's weekly generation allowance). Only explicit
  // X-AI-Credit headers from an AI action may update the live balance here.
  if (!hasAiCreditHeaders) return null;

  return {
    partial: true,
    ...(source === "app" || source === "personal" ? { source } : {}),
    ...(limit !== null ? { limit } : {}),
    ...(remaining !== null ? { remaining } : {}),
    ...(resetAt ? { resetAt } : {}),
    ...(cost !== null ? { requestCost: cost } : {}),
  };
}

function publishQuota(response, path) {
  const update = extractAiQuotaUpdate(response, path);
  if (update) dispatchWindowEvent(AI_QUOTA_UPDATED_EVENT, update);
}

async function request(path, options = {}) {
  const requestedAcademicProfileId = options.academicProfileId === null
    ? ""
    : normalizeAcademicProfileId(options.academicProfileId) || activeAcademicProfileId;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 15000;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const {
    timeoutMs: _timeoutMs,
    academicProfileId: _academicProfileId,
    suppressAuthNotice = false,
    headers: optionHeaders,
    ...fetchOptions
  } = options;
  const token = localStorage.getItem("prepmatrix_auth_token");
  const requestedIdempotencyKey = optionHeaders?.["Idempotency-Key"]
    ?? optionHeaders?.["idempotency-key"];
  // The UI defaults to PrepMatrix AI until the account's selection is known.
  // An early request must also check that assumption with the server.
  const requestedSource = requestedIdempotencyKey && (aiSource || "app");
  const idempotencyFingerprint = requestedIdempotencyKey
    ? await createAiRequestFingerprint(
      path,
      fetchOptions.method,
      fetchOptions.body,
      requestedAcademicProfileId,
    )
    : "";
  const stableIdempotencyKey = rememberAiIdempotencyKey(idempotencyFingerprint, requestedIdempotencyKey);
  const headers = {
    "Content-Type": "application/json",
    ...(optionHeaders || {}),
  };
  if (stableIdempotencyKey) {
    headers["Idempotency-Key"] = stableIdempotencyKey;
    headers["X-AI-Source"] = requestedSource;
  }
  if (requestedAcademicProfileId && !headers["X-Academic-Profile-Id"] && !headers["x-academic-profile-id"]) {
    headers["X-Academic-Profile-Id"] = requestedAcademicProfileId;
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      credentials: "include",
      signal: controller.signal,
      ...fetchOptions,
      headers,
    });

    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      // Keep an aborted body read as a timeout. A sleeping host may return an
      // HTML wake page, but that must never count as a restored session.
      if (controller.signal.aborted) throw error;
      payload = {};
    }
    const isAiSettings = path === "/api/ai/settings" || path === "/api/ai/settings/verify";
    const accountChanged = token !== localStorage.getItem("prepmatrix_auth_token");
    if (
      (path === "/api/auth/me" && (wasExplicitlyLoggedOut() || accountChanged))
      || ((isAiSettings || path === "/api/ai/quota") && accountChanged)
    ) {
      const error = new Error("Sign-in changed while the session was loading.");
      error.code = "STALE_AUTH_REQUEST";
      throw error;
    }
    if (response.ok && isAiSettings && (
      !Array.isArray(payload?.models)
      || (path === "/api/ai/settings" && !["app", "personal"].includes(payload.source))
    )) {
      const error = new Error("AI settings could not be confirmed. Please retry.");
      error.code = "AI_SETTINGS_RESPONSE_INVALID";
      throw error;
    }
    if (
      response.ok
      && (
        path === "/api/auth/me"
        || path === "/api/auth/login"
        || path === "/api/auth/register"
      )
      && (
        typeof payload?.token !== "string"
        || !payload.token
        || !payload.user
        || typeof payload.user !== "object"
        || typeof payload.user.id !== "string"
        || !payload.user.id
      )
    ) {
      const error = new Error("The server did not finish loading your sign-in. Please try again.");
      error.code = "AUTH_RESPONSE_INVALID";
      throw error;
    }
    if (token && token === localStorage.getItem("prepmatrix_auth_token")) {
      publishQuota(response, path);
    }
    finishAiIdempotencyRequest(idempotencyFingerprint, payload);

    const currentToken = localStorage.getItem("prepmatrix_auth_token");
    if (responseEndsAuthSession(path, response, payload) && token === currentToken) {
      // Keep a saved credential available for recovery after a failed session
      // lookup. Only a password change or an explicit logout revokes it here.
      if (payload.code === "PASSWORD_CHANGED") clearStoredAuthState();
      if (!suppressAuthNotice && (token || payload.code === "PASSWORD_CHANGED")) {
        notifySessionEnded(
          payload.error || "Your saved sign-in could not be confirmed.",
          payload.code === "PASSWORD_CHANGED" ? "password_changed" : "invalid",
        );
      }
    }

    if (
      (path === "/api/auth/logout" || (path === "/api/auth/account" && response.ok))
      && token === localStorage.getItem("prepmatrix_auth_token")
    ) {
      clearStoredAuthState();
    }

    if (
      response.ok
      && payload.token
      && (
        path === "/api/auth/login"
        || path === "/api/auth/register"
        || !wasExplicitlyLoggedOut()
      )
    ) {
      localStorage.setItem("prepmatrix_auth_token", payload.token);
      clearExplicitLogout();
    }

    if (!response.ok) {
      const error = new Error(payload.error || "Request failed.");
      error.status = response.status;
      error.code = payload.code;
      error.details = payload;
      if (requestedIdempotencyKey) {
        error.aiSource = response.headers.get("X-AI-Source") || payload.quota?.source || requestedSource;
        const personalFailure = String(error.code || "").startsWith("AI_PERSONAL_")
          || (error.aiSource === "personal" && (
            response.status === 429 || response.status >= 500 || String(error.code || "").startsWith("AI_PROVIDER_")
          ));
        if (token && token === currentToken) {
          if (error.code === "AI_SOURCE_CHANGED") dispatchWindowEvent(AI_SETTINGS_CHANGED_EVENT);
          else if (personalFailure && aiSource === "personal") dispatchWindowEvent(AI_PERSONAL_REQUEST_FAILED_EVENT);
        }
      }
      throw error;
    }

    if (
      path === "/api/auth/me"
      || path === "/api/auth/login"
      || path === "/api/auth/register"
    ) {
      dispatchWindowEvent(AI_AUTH_READY_EVENT, { path });
    }

    return payload;
  } finally {
    clearTimeout(timeoutId);
  }
}

const api = {
  me: (options = {}) => request("/api/auth/me", { timeoutMs: AUTH_RECOVERY_TIMEOUT_MS, ...options }),
  login: (body) => request("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  register: (body) => request("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
  logout: () => request("/api/auth/logout", { method: "POST", body: JSON.stringify({}) }),
  deleteAccount: (password) => request("/api/auth/account", { method: "DELETE", body: JSON.stringify({ password }) }),
  saveAppPreferences: (preferences) => request("/api/auth/preferences", {
    academicProfileId: null,
    method: "PUT",
    body: JSON.stringify({ preferences }),
  }),
  saveWorkspace: (body, options = {}) => request("/api/workspace", { ...options, method: "PUT", body: JSON.stringify(body) }),
  importWorkspace: (body, options = {}) => request("/api/workspace/import", { ...options, method: "POST", body: JSON.stringify(body) }),
  importSubjectSyllabus: async (file, { target, subjectName, chapterCount } = {}, options = {}) => {
    const extension = String(file?.name || "").toLowerCase().split(".").pop();
    const types = {
      pdf: "application/pdf", txt: "text/plain",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
    };
    const type = types[extension];
    if (!type || !file || typeof file.arrayBuffer !== "function") throw new Error("Choose a PDF, JPG, PNG, WebP, TXT, or DOCX syllabus.");
    if (!file.size) throw new Error("The syllabus file is empty.");
    if (file.size > 10 * 1024 * 1024) throw new Error("The syllabus must be 10 MB or smaller.");
    options.signal?.throwIfAborted();
    let attachment;
    if (type.startsWith("image/")) {
      const { prepareChatAttachment } = await import("./chatAttachments.js");
      const typedFile = file.type === type ? file : Object.assign(file.slice(0, file.size, type), { name: file.name });
      attachment = await prepareChatAttachment(typedFile);
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
      attachment = { name: file.name, type, dataUrl: `data:${type};base64,${btoa(binary)}` };
    }
    options.signal?.throwIfAborted();
    const timeoutMs = options.timeoutMs || 110_000;
    return request("/api/subjects/import-syllabus", {
      ...options,
      method: "POST",
      timeoutMs,
      ...(options.signal ? { signal: AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)]) } : {}),
      headers: { "Idempotency-Key": globalThis.crypto.randomUUID(), ...options.headers },
      body: JSON.stringify({ file: { name: attachment.name, type: attachment.type, dataUrl: attachment.dataUrl }, target, subjectName, chapterCount }),
    });
  },
  syncAppUsage: (body, options = {}) => request("/api/app-usage/sync", {
    ...options,
    academicProfileId: null,
    method: "POST",
    body: JSON.stringify(body),
  }),
  getResumeBuilderStatus: (options = {}) => request("/api/resume-builder/status", options),
  listSharedResumes: options => request("/api/resume-builder/shared", options),
  shareResume: (body, options) => request("/api/resume-builder/shared", { ...options, method: "POST", body: JSON.stringify(body) }),
  syncSharedResume: (id, body, options) => request(`/api/resume-builder/shared/${encodeURIComponent(id)}/sync`, { ...options, method: "POST", body: JSON.stringify(body) }),
  revokeResumeEditor: (id, options) => request(`/api/resume-builder/shared/${encodeURIComponent(id)}/editor`, { ...options, method: "DELETE" }),
  inviteResumeEditor: (id, account, options) => request(`/api/resume-builder/shared/${encodeURIComponent(id)}/editor`, { ...options, method: "PUT", body: JSON.stringify({account}) }),
  generateResume: (body = {}, options = {}) => request("/api/resume-builder/generate", {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  }),
  extractResumeText: async (file, options = {}) => {
    const extension = String(file?.name || "").toLowerCase();
    const type = /\.pdf$/u.test(extension)
      ? "application/pdf"
      : /\.txt$/u.test(extension)
        ? "text/plain"
        : "";
    if (!file || !["application/pdf", "text/plain"].includes(type)) {
      throw new Error("Upload a PDF or plain-text resume.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("The resume file must be 5 MB or smaller.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 32768) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
    }
    return request("/api/resume-builder/extract-text", {
      ...options,
      method: "POST",
      timeoutMs: options.timeoutMs || 30000,
      body: JSON.stringify({
        name: file.name,
        type,
        dataUrl: `data:${type};base64,${btoa(binary)}`,
      }),
    });
  },
  getResumeHistory: (options = {}) => request("/api/resume-builder/history", options),
  getResumeVersions: (id, options = {}) => request(
    `/api/resume-builder/history/${encodeURIComponent(id)}/versions`, options,
  ),
  getResumeHistoryItem: (id, options = {}) => request(
    `/api/resume-builder/history/${encodeURIComponent(id)}`,
    options,
  ),
  createResumeHistory: (body, options = {}) => request("/api/resume-builder/history", {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  }),
  updateResumeHistory: (id, body, options = {}) => request(
    `/api/resume-builder/history/${encodeURIComponent(id)}`,
    { ...options, method: "PUT", body: JSON.stringify(body) },
  ),
  deleteResumeHistory: (id, options = {}) => request(
    `/api/resume-builder/history/${encodeURIComponent(id)}`,
    { ...options, method: "DELETE" },
  ),
  clearResumeHistory: (options = {}) => request("/api/resume-builder/history", {
    ...options,
    method: "DELETE",
  }),
  getNotes: (options = {}) => request("/api/notes", options),
  createNote: (note, options = {}) => request("/api/notes", { ...options, method: "POST", body: JSON.stringify({ note }) }),
  saveNotes: (notes, { removedIds = [], ...options } = {}) => request("/api/notes", {
    ...options, method: "PUT", body: JSON.stringify({ notes, removedIds }),
  }),
  getQuizzes: (options = {}) => request("/api/quizzes", options),
  clearQuizHistory: (options = {}) => request("/api/quizzes", { ...options, method: "DELETE" }),
  deleteQuizAttempt: (id, options = {}) => request(`/api/quizzes/${encodeURIComponent(id)}`, { ...options, method: "DELETE" }),
  generateQuiz: (body, options = {}) => request("/api/quizzes/generate", {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  }),
  saveQuizAttempt: (body, options = {}) => request("/api/quizzes", { ...options, method: "POST", body: JSON.stringify(body) }),
  getQuizBattles: (options = {}) => request("/api/quiz-battles", options),
  getQuizBattle: (id, options = {}) => request(`/api/quiz-battles/${encodeURIComponent(id)}`, options),
  getQuizBattleStats: (options = {}) => request("/api/quiz-battles/stats", options),
  previewQuizBattleInvite: (code, options = {}) => request(
    `/api/quiz-battles/invites/${encodeURIComponent(code)}/preview`,
    { ...options, method: "POST", body: JSON.stringify({}) },
  ),
  createQuizBattle: (body, options = {}) => request("/api/quiz-battles", {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  }),
  acceptQuizBattleInvite: (code, options = {}) => request(
    `/api/quiz-battles/invites/${encodeURIComponent(code)}/accept`,
    { ...options, method: "POST", body: JSON.stringify({}) },
  ),
  cancelQuizBattle: (id, options = {}) => request(
    `/api/quiz-battles/${encodeURIComponent(id)}/cancel`,
    { ...options, method: "POST", body: JSON.stringify({}) },
  ),
  startQuizBattle: (id, options = {}) => request(
    `/api/quiz-battles/${encodeURIComponent(id)}/start`,
    { ...options, method: "POST", body: JSON.stringify({}) },
  ),
  saveQuizBattleAnswers: (id, answers, options = {}) => request(
    `/api/quiz-battles/${encodeURIComponent(id)}/answers`,
    { ...options, method: "PUT", body: JSON.stringify({ answers }) },
  ),
  submitQuizBattle: (id, answers, options = {}) => request(
    `/api/quiz-battles/${encodeURIComponent(id)}/submit`,
    { ...options, method: "POST", body: JSON.stringify({ answers }) },
  ),
  updateProfile: (body, options = {}) => request("/api/auth/profile", { ...options, method: "PUT", body: JSON.stringify(body) }),
  getChatSessions: (query = "", options = {}) => {
    const normalizedQuery = typeof query === "string" ? query.trim() : "";
    const search = normalizedQuery ? `?q=${encodeURIComponent(normalizedQuery)}` : "";
    return request(`/api/chat-sessions${search}`, options);
  },
  getChatSession: (id, options = {}) => request(`/api/chat-sessions/${id}`, options),
  branchChatSession: (id, messageId, options = {}) => request(`/api/chat-sessions/${id}/branch`, {
    ...options, method: "POST", body: JSON.stringify({ messageId }),
  }),
  createChatSession: (body, options = {}) => request("/api/chat-sessions", { ...options, method: "POST", body: JSON.stringify(body) }),
  deleteChatSession: (id, options = {}) => request(`/api/chat-sessions/${id}`, { ...options, method: "DELETE" }),
  clearChatSessions: (options = {}) => request("/api/chat-sessions", { ...options, method: "DELETE" }),
  renameChatSession: (id, title, options = {}) => request(`/api/chat-sessions/${id}`, { ...options, method: "PUT", body: JSON.stringify({ title }) }),
  setChatSessionPinned: (id, pinned, options = {}) => request(`/api/chat-sessions/${id}/pin`, {
    ...options,
    method: "PATCH",
    body: JSON.stringify({ pinned }),
  }),
  getAiQuota: () => request("/api/ai/quota", { academicProfileId: null, cache: "no-store" }),
  getAiSettings: () => request("/api/ai/settings", { cache: "no-store" }),
  verifyAiKey: ({ provider, apiKey }) => request("/api/ai/settings/verify", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify({ provider, apiKey }),
  }),
  saveAiSettings: ({ source, provider, model, apiKey, revision }) => request("/api/ai/settings", {
    method: "PUT",
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify({ source, provider, model, revision, ...(source === "personal" && apiKey ? { apiKey } : {}) }),
  }),
  removeAiKey: revision => request("/api/ai/settings", {
    method: "DELETE", cache: "no-store", redirect: "error", body: JSON.stringify({ revision }),
  }),
  get: (path, options = {}) => request(path, options),
  post: (path, body, options = {}) => request(path, { ...options, method: "POST", body: JSON.stringify(body) }),
  put: (path, body, options = {}) => request(path, { ...options, method: "PUT", body: JSON.stringify(body) }),
  patch: (path, body, options = {}) => request(path, {
    ...options,
    method: "PATCH",
    body: body === undefined ? undefined : JSON.stringify(body),
  }),
  delete: (path, options = {}) => request(path, { ...options, method: "DELETE" }),
};

export default api;
