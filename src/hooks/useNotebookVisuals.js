import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../utils/apiClient";
import { AI_FEATURES, createAiIdempotencyKey, getAiRequestErrorMessage, useAiQuota } from "../utils/aiQuota";
import { LEARNING_PRIVACY_CONSENT_VERSION } from "../utils/learningPrivacyConsent.js";
import { topicsWithoutVisuals } from "../utils/studyVisual.js";

const TOPICS_PER_REQUEST = 3;
const REQUEST_TIMEOUT_MS = 100_000;
const NOTHING = Object.freeze([]);

function visualsErrorMessage(error) {
  if (!error?.status) {
    return "The server did not answer. Any visuals it finished will be here when you open this notebook again.";
  }
  if (error?.aiSource !== "personal" && ["AI_PROVIDER_RATE_LIMITED", "AI_PROVIDER_UNAVAILABLE"].includes(error?.code)) {
    return "The AI is busy right now. Nothing was charged, and you can draw the rest later.";
  }
  return getAiRequestErrorMessage(error, "These visuals could not be drawn.");
}

/**
 * The visuals of the open notebook, and the requests that draw them a few topics at a time.
 * They are kept beside the notebook, because every saved step of progress replaces the notebook.
 */
export default function useNotebookVisuals({ academicProfileDataId, hasConsent, notebook }) {
  const { hasInsufficientCredits, isSupported } = useAiQuota();
  const [workByNotebook, setWorkByNotebook] = useState({});
  const busyRef = useRef(new Set());
  const mountedRef = useRef(true);
  const notebookId = notebook?.id || "";
  const { drawing = NOTHING, error = "", topicVisuals: drawn, visualRequestsLeft } = workByNotebook[notebookId] || {};
  const byTopic = useMemo(() => ({ ...notebook?.topicVisuals, ...drawn }), [drawn, notebook?.topicVisuals]);
  const missing = useMemo(
    () => topicsWithoutVisuals({ chapters: notebook?.chapters, topicVisuals: byTopic }).map((topic) => topic.id),
    [byTopic, notebook?.chapters],
  );
  const included = (visualRequestsLeft ?? notebook?.visualRequestsLeft ?? 0) > 0;
  const unavailable = !isSupported(AI_FEATURES.NOTEBOOK_VISUALS);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  /** Draws the next missing topics, or one topic again. Resolves to an error message, or "". */
  const draw = useCallback(async ({ topicId = "", useCredit = false } = {}) => {
    if (!notebookId || busyRef.current.has(notebookId)) return "";
    const update = (changes) => {
      if (!mountedRef.current) return;
      setWorkByNotebook((current) => ({ ...current, [notebookId]: { ...current[notebookId], ...changes } }));
    };
    if (useCredit && hasInsufficientCredits(AI_FEATURES.NOTEBOOK_VISUALS)) {
      const message = getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" });
      if (!topicId) update({ error: message });
      return message;
    }
    busyRef.current.add(notebookId);
    update({ drawing: topicId ? [topicId] : missing.slice(0, TOPICS_PER_REQUEST), error: "" });
    try {
      const result = await api.post(`/api/learning-notebooks/${encodeURIComponent(notebookId)}/visuals`, {
        ...(topicId ? { topicId } : {}),
        useCredit,
        privacyConsent: { accepted: true, version: LEARNING_PRIVACY_CONSENT_VERSION },
      }, {
        academicProfileId: academicProfileDataId,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
        timeoutMs: REQUEST_TIMEOUT_MS,
      });
      update({
        drawing: NOTHING,
        topicVisuals: result?.topicVisuals || {},
        visualRequestsLeft: Number(result?.visualRequestsLeft) || 0,
      });
      return "";
    } catch (requestError) {
      const message = visualsErrorMessage(requestError);
      update({
        drawing: NOTHING,
        ...(topicId ? {} : { error: message }),
        ...(requestError?.code === "LEARNING_VISUALS_CREDIT_NEEDED" ? { visualRequestsLeft: 0 } : {}),
      });
      return message;
    } finally {
      busyRef.current.delete(notebookId);
    }
  }, [academicProfileDataId, hasInsufficientCredits, missing, notebookId]);

  // Requests that come with the notebook run by themselves, one after another, while it is open.
  const continues = included && !unavailable && missing.length > 0 && !drawing.length && !error && hasConsent();
  useEffect(() => {
    if (continues) void draw();
  }, [continues, draw]);

  return {
    byTopic, draw, drawing, error, included, missing, unavailable,
    working: continues || missing.some((id) => drawing.includes(id)),
  };
}
