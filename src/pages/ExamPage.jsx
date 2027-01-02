import StudyShare from "../components/StudyShare";
import { paperItem } from "../utils/studyContent";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useWorkspaceBack } from "../hooks/useWorkspaceHistory";
import { AnimatePresence, motion as Motion, useReducedMotion } from "motion/react";
import { toast } from "../utils/toast";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Code2,
  Download,
  Expand,
  Eye,
  FileCheck2,
  FilePlus2,
  Flag,
  Gauge,
  GraduationCap,
  Info,
  LayoutGrid,
  ListChecks,
  LoaderCircle,
  Maximize2,
  Pause,
  Play,
  RefreshCcw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import DistractionAwareFocusRoom from "../components/DistractionAwareFocusRoom";
import AnswerCoachPanel from "../components/AnswerCoachPanel";
import PaperPreview from "../components/PaperPreview";
import { previewKey } from "../utils/examPaperPreview";
import ExamResultMap from "../components/ExamResultMap";
import AnswerCoachInfo from "../components/AnswerCoachInfo";
import LatticeLoader from "../components/LatticeLoader";
import SquishSwitch from "../components/SquishSwitch";
import { speakFocusNudge } from "../utils/focusRoomNudge";
import api from "../utils/apiClient";
import {
  AI_FEATURES,
  createAiIdempotencyKey,
  getAiRequestErrorMessage,
  useAiQuota,
} from "../utils/aiQuota";
import { AiCreditCost } from "../components/AiQuotaProvider";
import { useBackgroundTasks } from "../utils/backgroundTaskContext";
import { getBackgroundTaskKey } from "../utils/backgroundTasks";
import {
  exportExamCertificatePdf,
  exportExamResultPdf,
  exportQuestionPaperPdf,
} from "../utils/examPaperPdf";
import {
  formatExamPercentage,
  getExamCertificate,
  getExamCertificateId,
} from "../utils/examCertificate";
import { EXAM_ELIGIBILITY_THRESHOLD } from "../utils/plannerMetrics";
import { hasRevisionTask } from "../utils/answerCoachPlanner";
import {
  getExamPaperScopeBlocks,
  getExamPaperScopePrefill,
  getExamSubjectPrefill,
  mergeExamPaperScope,
} from "../utils/examSubjectPrefill";
import { academicProfilePayload } from "../utils/academicProfile";
import { getAcademicProfileExamples } from "../utils/academicProfileExamples";
import {
  clearStoredActiveExamAttemptId,
  getExamMinimumSubmitRemainingSeconds,
  MINIMUM_EXAM_SUBMIT_MINUTES,
  readStoredActiveExamAttemptId,
  storeActiveExamAttemptId,
} from "../utils/examTiming";
import {
  academicProfileStorageKey,
  legacyAcademicProfileOwnerStorageKey,
} from "../utils/academicProfileScope";
import {
  clampExamTimerPosition,
  getExamTimerDefaultPosition,
} from "../utils/examTimerPosition";
import "./ExamPage.css";

const TOTAL_MARK_OPTIONS = [30, 40, 50, 60, 70, 80, 90, 100];
const MARK_TYPES = [1, 3, 4, 5, 10, 15];
const DEFAULT_MARK_BLUEPRINTS = {
  30: { 1: 5, 3: 2, 4: 1, 5: 1, 10: 1, 15: 0 },
  40: { 1: 5, 3: 2, 4: 1, 5: 1, 10: 2, 15: 0 },
  50: { 1: 5, 3: 2, 4: 1, 5: 2, 10: 1, 15: 1 },
  60: { 1: 5, 3: 2, 4: 1, 5: 2, 10: 2, 15: 1 },
  70: { 1: 5, 3: 2, 4: 1, 5: 2, 10: 3, 15: 1 },
  80: { 1: 5, 3: 2, 4: 1, 5: 2, 10: 4, 15: 1 },
  90: { 1: 5, 3: 2, 4: 1, 5: 2, 10: 5, 15: 1 },
  100: { 1: 5, 3: 2, 4: 1, 5: 2, 10: 6, 15: 1 },
};
const VISITED_QUESTIONS_KEY_PREFIX = "prepmatrix_exam_visited_";
const TIMER_STORAGE_KEY = "prepmatrix_exam_timer_v1";
const TIMER_POSITION_STORAGE_KEY = "prepmatrix_exam_timer_position_v1";
const PREPARATION_CENTER_SECONDS = 8;
const PREPARATION_ESTIMATE_MIN_SECONDS = 2 * 60;
const PREPARATION_ESTIMATE_MAX_SECONDS = 3 * 60;

function getId(resource) {
  return resource?.id || resource?._id || resource?.attemptId || resource?.examId || "";
}

function unwrapOne(payload, keys) {
  for (const key of keys) {
    if (payload?.[key]) return payload[key];
  }
  return payload || null;
}

function unwrapList(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

function safeDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function formatDate(value, includeTime = true) {
  const date = safeDate(value);
  if (!date) return "Not available";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    ...(includeTime ? { timeStyle: "short" } : {}),
  }).format(date);
}

function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours > 0) {
    return String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
  }
  return String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
}

function visitedQuestionsStorageKey(attemptId, academicProfileId = "") {
  return academicProfileStorageKey(academicProfileId, "exam-visited", attemptId)
    || VISITED_QUESTIONS_KEY_PREFIX + attemptId;
}

function readVisitedQuestions(resource, academicProfileId = "") {
  const attempt = normalizeAttempt(resource);
  const visited = new Set();
  if (typeof window !== "undefined" && attempt.id) {
    try {
      const saved = JSON.parse(localStorage.getItem(
        visitedQuestionsStorageKey(attempt.id, academicProfileId),
      ) || "[]");
      if (Array.isArray(saved)) saved.forEach((questionId) => visited.add(questionId));
    } catch {
      // Ignore invalid local navigation state and start with the visible question.
    }
  }
  if (attempt.questions[0]?.id) visited.add(attempt.questions[0].id);
  return visited;
}

function clearAttemptStorage(attemptId, academicProfileId = "") {
  clearStoredActiveExamAttemptId(localStorage, academicProfileId);
  if (attemptId) {
    localStorage.removeItem(visitedQuestionsStorageKey(attemptId, academicProfileId));
  }
}

function preparationEstimate(elapsedSeconds) {
  const earliest = Math.max(0, PREPARATION_ESTIMATE_MIN_SECONDS - elapsedSeconds);
  const latest = Math.max(0, PREPARATION_ESTIMATE_MAX_SECONDS - elapsedSeconds);
  if (latest === 0) return "Final checks - almost ready";
  if (earliest === 0) return "Estimated wait: under " + formatClock(latest);
  return "Estimated wait: " + formatClock(earliest) + " - " + formatClock(latest);
}

function normalizeExamStartLimit(resource = {}) {
  const limit = Math.max(1, Number(resource.limit) || 2);
  const attemptsUsed = Math.max(0, Math.min(limit, Number(resource.attemptsUsed) || 0));
  const remaining = Math.max(0, Math.min(limit, Number.isFinite(Number(resource.remaining))
    ? Number(resource.remaining)
    : limit - attemptsUsed));
  return {
    limit,
    windowHours: Math.max(1, Number(resource.windowHours) || 24),
    attemptsUsed,
    remaining,
    reached: typeof resource.reached === "boolean" ? resource.reached : remaining === 0,
    resetAt: resource.resetAt || null,
    retryAfterSeconds: Math.max(0, Number(resource.retryAfterSeconds) || 0),
  };
}

function examStartLimitFromError(error) {
  if (error?.code !== "EXAM_START_LIMIT_REACHED") return null;
  return normalizeExamStartLimit(error.details);
}

function formatCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days) return days + "d " + hours + "h " + minutes + "m";
  if (hours) return hours + "h " + minutes + "m " + seconds + "s";
  return minutes + "m " + seconds + "s";
}

function Countdown({ until, onReachZero }) {
  const [now, setNow] = useState(() => Date.now());
  const target = safeDate(until)?.getTime() || now;
  const remaining = Math.max(0, target - now);
  const reachedRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (remaining > 0 || reachedRef.current) return;
    reachedRef.current = true;
    onReachZero?.();
  }, [onReachZero, remaining]);

  return <span>{remaining > 0 ? formatCountdown(remaining) : "Available now"}</span>;
}

function normalizeQuestion(question, index) {
  const rawOptions = question?.options || question?.choices || [];
  return {
    ...question,
    id: getId(question) || "question-" + (index + 1),
    prompt: question?.question || question?.text || question?.prompt || "Question " + (index + 1),
    options: rawOptions.map((option) => option?.text ?? option?.label ?? option),
  };
}

function normalizeAttempt(resource) {
  const attempt = resource?.attempt || resource || {};
  const questions = attempt?.questions || attempt?.exam?.questions || [];
  return {
    ...attempt,
    id: getId(attempt),
    questions: questions.map(normalizeQuestion),
    answers: attempt?.answers || {},
    violationCount: Number(attempt?.violationCount || attempt?.violations?.length || 0),
  };
}

function subjectNames(subjects) {
  return (subjects || [])
    .map((subject) => (typeof subject === "string" ? subject : subject?.name))
    .filter(Boolean);
}

function defaultBlueprint(totalMarks) {
  const preset = DEFAULT_MARK_BLUEPRINTS[Number(totalMarks)] || DEFAULT_MARK_BLUEPRINTS[50];
  return { ...preset };
}

function recommendedDuration(totalMarks, codingHeavy) {
  const base = totalMarks * 1.5 * (codingHeavy ? 1.2 : 1);
  return Math.min(180, Math.ceil(base / 5) * 5);
}

function detectCoding(text) {
  const pattern = /\b(code|coding|program|programming|computer|software|algorithm|data structure|java|javascript|python|c\+\+|c sharp|web|database|sql|artificial intelligence|machine learning|operating system)\b/i;
  return pattern.test(text || "");
}

function isResultLocked(result) {
  if (result?.locked === true || result?.isLocked === true || result?.available === false) return true;
  const release = safeDate(result?.resultAvailableAt || result?.availableAt || result?.releaseAt);
  return Boolean(release && release.getTime() > Date.now());
}

function resultReleaseAt(result) {
  return result?.resultAvailableAt || result?.availableAt || result?.releaseAt;
}

function notifyTimer(title, body) {
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    new Notification(title, { body });
  }
}

function ExamRunner({ academicProfileDataId = "", initialAttempt, onFinished, userProfile = {} }) {
  const [attempt, setAttempt] = useState(() => normalizeAttempt(initialAttempt));
  const [answers, setAnswers] = useState(() => normalizeAttempt(initialAttempt).answers);
  const [flagged, setFlagged] = useState(() => new Set());
  const [visited, setVisited] = useState(() => readVisitedQuestions(
    initialAttempt,
    academicProfileDataId,
  ));
  const [questionIndex, setQuestionIndex] = useState(0);
  const [remaining, setRemaining] = useState(3600);
  const [minimumSubmitRemaining, setMinimumSubmitRemaining] = useState(() => (
    getExamMinimumSubmitRemainingSeconds(normalizeAttempt(initialAttempt))
  ));
  const [fullscreenActive, setFullscreenActive] = useState(() => Boolean(document.fullscreenElement));
  const [warning, setWarning] = useState("");
  const [saveState, setSaveState] = useState("saved");
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const runnerRef = useRef(null);
  const hasEnteredFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const lastViolationRef = useRef(0);
  const autosaveReadyRef = useRef(false);
  const saveQueueRef = useRef(Promise.resolve());
  const handleFocusNudge = useCallback(({ message }) => {
    const announced = typeof window !== "undefined"
      && window.studyVoiceAssistant?.announce?.(message);
    if (!announced) speakFocusNudge(message);
  }, []);

  const timedSubmitRef = useRef(false);
  const submittingRef = useRef(false);
  const questions = attempt.questions || [];
  const current = questions[questionIndex];
  const attemptId = getId(attempt);

  useEffect(() => {
    if (!current?.id) return;
    setVisited((currentVisited) => {
      if (currentVisited.has(current.id)) return currentVisited;
      const next = new Set(currentVisited);
      next.add(current.id);
      return next;
    });
  }, [current?.id]);

  useEffect(() => {
    if (!attemptId) return;
    localStorage.setItem(
      visitedQuestionsStorageKey(attemptId, academicProfileDataId),
      JSON.stringify([...visited]),
    );
  }, [academicProfileDataId, attemptId, visited]);

  const submitExam = useCallback(async (reason = "manual") => {
    const submitWaitSeconds = getExamMinimumSubmitRemainingSeconds(attempt);
    if (reason === "manual" && submitWaitSeconds > 0) {
      toast.info(`Submit unlocks in ${formatClock(submitWaitSeconds)}. The minimum attempt time is ${MINIMUM_EXAM_SUBMIT_MINUTES} minutes.`);
      return;
    }
    if (!attemptId || submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const payload = await api.post("/api/exam-attempts/" + attemptId + "/submit", { answers, reason });
      const submitted = normalizeAttempt(unwrapOne(payload, ["attempt", "result"]));
      clearAttemptStorage(attemptId, academicProfileDataId);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      toast.success(reason === "manual" ? "Exam submitted successfully." : "Exam submitted automatically.");
      onFinished(submitted, reason);
    } catch (error) {
      submittingRef.current = false;
      toast.error(error instanceof Error ? error.message : "Could not submit the exam.");
    } finally {
      setIsSubmitting(false);
      setConfirmSubmit(false);
    }
  }, [academicProfileDataId, answers, attempt, attemptId, onFinished]);

  const registerViolation = useCallback(async (type) => {
    const now = Date.now();
    if (!attemptId || submittingRef.current || now - lastViolationRef.current < 1100) return;
    lastViolationRef.current = now;
    const eventId = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : attemptId + "-" + now + "-" + Math.random().toString(36).slice(2);
    try {
      const payload = await api.post("/api/exam-attempts/" + attemptId + "/violations", { answers, eventId, type });
      const count = Number(payload?.violationCount ?? payload?.attempt?.violationCount ?? attempt.violationCount + 1);
      setAttempt((currentAttempt) => ({ ...currentAttempt, violationCount: count }));
      setWarning(payload?.warning || "Exam focus violation " + count + " of 3. A fourth violation submits the exam.");
      if (payload?.autoSubmitted) {
        const submitted = normalizeAttempt(payload?.attempt || attempt);
        clearAttemptStorage(attemptId, academicProfileDataId);
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
        onFinished(submitted, "violation_limit");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the exam warning.");
    }
  }, [academicProfileDataId, answers, attempt, attemptId, onFinished]);

  const enterFullscreen = useCallback(async () => {
    if (!runnerRef.current || document.fullscreenElement) return;
    try {
      await runnerRef.current.requestFullscreen();
      hasEnteredFullscreenRef.current = true;
      setFullscreenActive(true);
    } catch {
      setWarning("Fullscreen permission is required. Select Enter fullscreen to continue securely.");
    }
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") registerViolation("tab_hidden");
    };
    const handleFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      setFullscreenActive(active);
      if (active) hasEnteredFullscreenRef.current = true;
      if (!active && hasEnteredFullscreenRef.current) registerViolation("fullscreen_exit");
    };
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("fullscreenchange", handleFullscreen);
    };
  }, [registerViolation]);

  useEffect(() => {
    const expiry = safeDate(attempt.expiresAt || attempt.expiryAt || attempt.endsAt)?.getTime()
      || Date.now() + Number(attempt.remainingSeconds || 3600) * 1000;
    const update = () => {
      const next = Math.max(0, Math.ceil((expiry - Date.now()) / 1000));
      setRemaining(next);
      setMinimumSubmitRemaining(getExamMinimumSubmitRemainingSeconds(attempt));
      if (next === 0 && !timedSubmitRef.current) {
        timedSubmitRef.current = true;
        submitExam("time_expired");
      }
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [attempt, submitExam]);

  useEffect(() => {
    if (!autosaveReadyRef.current) {
      autosaveReadyRef.current = true;
      return undefined;
    }
    setSaveState("saving");
    const snapshot = { ...answers };
    const timer = window.setTimeout(() => {
      const queued = saveQueueRef.current
        .catch(() => undefined)
        .then(() => api.put("/api/exam-attempts/" + attemptId + "/answers", { answers: snapshot }));
      saveQueueRef.current = queued;
      queued
        .then(() => {
          if (saveQueueRef.current === queued) setSaveState("saved");
        })
        .catch(() => {
          if (saveQueueRef.current === queued) setSaveState("error");
        });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [answers, attemptId]);

  const answeredCount = questions.filter((question) => answers[question.id] !== undefined).length;
  const manualSubmissionLocked = minimumSubmitRemaining > 0;
  const manualSubmissionTitle = manualSubmissionLocked ? `Submit unlocks in ${formatClock(minimumSubmitRemaining)}` : "Submit exam";

  return createPortal(
    <div className="exam-runner" ref={runnerRef} role="dialog" aria-modal="true" aria-label="Online exam">
      <header className="exam-runner__header">
        <div className="exam-runner__identity">
          <div className="exam-runner__brand"><GraduationCap size={22} /></div>
          <div>
            <span>PrepMatrix secure exam</span>
            <strong>{attempt.subjectName || attempt.exam?.subjectName || "Online examination"}</strong>
          </div>
        </div>
        <div className="exam-runner__status">
          <span className={"exam-save-state is-" + saveState}><CheckCircle2 size={14} /> {saveState === "saving" ? "Saving" : saveState === "error" ? "Save failed" : "Autosaved"}</span>
          <span className="exam-violation-pill"><ShieldAlert size={14} /> Warnings {attempt.violationCount}/3</span>
          <strong className={remaining < 300 ? "is-urgent" : ""}><Clock3 size={17} /> {formatClock(remaining)}</strong>
          {!fullscreenActive && <button className="exam-compact-btn" onClick={enterFullscreen} type="button"><Maximize2 size={15} /> Enter fullscreen</button>}
        </div>
      </header>

      {warning && (
        <div className="exam-runner__warning" role="alert">
          <AlertTriangle size={18} />
          <span>{warning}</span>
          <button aria-label="Dismiss warning" onClick={() => setWarning("")} type="button"><X size={15} /></button>
        </div>
      )}

      {!fullscreenActive && (
        <div className="exam-fullscreen-gate">
          <div className="exam-fullscreen-gate__card">
            <div className="exam-dialog-icon"><Maximize2 size={22} /></div>
            <span className="section-tag">Fullscreen required</span>
            <h2>Enter the secure exam frame</h2>
            <p>The 60-minute timer is already server-authoritative. Enter fullscreen to view and answer the questions.</p>
            <button className="exam-primary-btn" onClick={enterFullscreen} type="button"><Expand size={16} /> Enter fullscreen</button>
          </div>
        </div>
      )}

      <div className="exam-runner__body">
        <aside className="exam-runner__rail">
          <div className="exam-progress-copy">
            <span>Exam progress</span>
            <strong>{answeredCount} / {questions.length || 40} answered</strong>
          </div>
          <div className="exam-progress-track"><i style={{ width: ((answeredCount / Math.max(questions.length, 1)) * 100) + "%" }} /></div>
          <DistractionAwareFocusRoom
            className="focus-room-panel--exam"
            onNudge={handleFocusNudge}
            showPreview={false}
            subject={attempt.subjectName || attempt.exam?.subjectName || "this exam"}
            title="Advisory focus monitor"
            userName={userProfile.username || userProfile.email}
            visionConfig={{
              faceLandmarkerModelPath: "/models/face_landmarker.task",
              phoneDetectorModelPath: "/models/efficientdet_lite0.tflite",
            }}
          />

          <div className="exam-question-map" aria-label="Question navigation">
            {questions.map((question, index) => {
              const isAnswered = answers[question.id] !== undefined;
              const visitLabel = isAnswered
                ? ", answered"
                : visited.has(question.id)
                  ? ", visited and unanswered"
                  : ", not visited";
              return (
                <button
                  aria-label={"Question " + (index + 1) + visitLabel}
                  className={[
                    index === questionIndex ? "is-current" : "",
                    isAnswered ? "is-answered" : "",
                    visited.has(question.id) && !isAnswered ? "is-visited-unanswered" : "",
                    flagged.has(question.id) ? "is-flagged" : "",
                  ].filter(Boolean).join(" ")}
                  key={question.id}
                  onClick={() => setQuestionIndex(index)}
                  type="button"
                >
                  {index + 1}
                  {flagged.has(question.id) && <Flag size={8} fill="currentColor" />}
                </button>
              );
            })}
          </div>
          <div className="exam-runner__legend">
            <span><i className="is-answered" /> Answered</span>
            <span><i className="is-visited-unanswered" /> Visited, unanswered</span>
            <span><i className="is-current" /> Current</span>
            <span><i className="is-flagged" /> Flagged</span>
          </div>
          <button className="exam-submit-btn" disabled={manualSubmissionLocked} onClick={() => setConfirmSubmit(true)} title={manualSubmissionTitle} type="button">
            <FileCheck2 size={17} /> {manualSubmissionLocked ? `Submit in ${formatClock(minimumSubmitRemaining)}` : "Submit exam"}
          </button>
          <p className={manualSubmissionLocked ? "exam-submit-lock" : "exam-submit-lock is-ready"} role="status">
            {manualSubmissionLocked
              ? `${MINIMUM_EXAM_SUBMIT_MINUTES}-minute minimum · ${formatClock(minimumSubmitRemaining)} remaining`
              : "Minimum attempt time completed"}
          </p>
        </aside>

        <main className="exam-runner__question">
          {current ? (
            <>
              <div className="exam-question-heading">
                <div><span>Question {questionIndex + 1} of {questions.length}</span><b>1 mark</b></div>
                <button
                  className={flagged.has(current.id) ? "is-active" : ""}
                  onClick={() => setFlagged((currentFlags) => {
                    const next = new Set(currentFlags);
                    if (next.has(current.id)) next.delete(current.id); else next.add(current.id);
                    return next;
                  })}
                  type="button"
                ><Flag size={16} /> {flagged.has(current.id) ? "Flagged" : "Review later"}</button>
              </div>
              <h1>{current.prompt}</h1>
              <div className="exam-answer-options">
                {current.options.map((option, optionIndex) => (
                  <button
                    className={answers[current.id] === optionIndex ? "is-selected" : ""}
                    key={current.id + "-" + optionIndex}
                    onClick={() => setAnswers((currentAnswers) => ({ ...currentAnswers, [current.id]: optionIndex }))}
                    type="button"
                  >
                    <span>{String.fromCharCode(65 + optionIndex)}</span>
                    <p>{option}</p>
                    {answers[current.id] === optionIndex && <Check size={18} />}
                  </button>
                ))}
              </div>
              <footer className="exam-question-actions">
                <button disabled={questionIndex === 0} onClick={() => setQuestionIndex((index) => index - 1)} type="button"><ChevronLeft size={17} /> Previous</button>
                {questionIndex < questions.length - 1 ? (
                  <button className="is-primary" onClick={() => setQuestionIndex((index) => index + 1)} type="button">Next question <ChevronRight size={17} /></button>
                ) : (
                  <button
                    className="is-primary"
                    disabled={manualSubmissionLocked}
                    onClick={() => setConfirmSubmit(true)}
                    title={manualSubmissionTitle}
                    type="button"
                  >{manualSubmissionLocked ? `Submit in ${formatClock(minimumSubmitRemaining)}` : "Review & submit"} <FileCheck2 size={17} /></button>
                )}
              </footer>
            </>
          ) : (
            <div className="exam-empty-state"><AlertTriangle size={28} /><h2>No questions available</h2><p>This attempt could not load its question set.</p></div>
          )}
        </main>
      </div>

      {confirmSubmit && (
        <div className="exam-confirm-layer">
          <div className="exam-confirm-dialog">
            <div className="exam-dialog-icon"><FileCheck2 size={22} /></div>
            <h2>Submit this exam?</h2>
            <p>You answered {answeredCount} of {questions.length} questions. Unanswered questions will be recorded as incorrect.</p>
            <div><button onClick={() => setConfirmSubmit(false)} type="button">Continue exam</button><button className="is-primary" disabled={isSubmitting || manualSubmissionLocked} onClick={() => submitExam("manual")} type="button">{isSubmitting ? "Submitting..." : manualSubmissionLocked ? `Submit in ${formatClock(minimumSubmitRemaining)}` : "Submit now"}</button></div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

function readTimerState(academicProfileDataId = "", migrateLegacy = false) {
  try {
    const timerKey = academicProfileStorageKey(academicProfileDataId, "exam-timer")
      || TIMER_STORAGE_KEY;
    let raw = localStorage.getItem(timerKey);
    if (!raw && migrateLegacy && academicProfileDataId && timerKey !== TIMER_STORAGE_KEY) {
      raw = localStorage.getItem(TIMER_STORAGE_KEY);
      if (raw) {
        localStorage.setItem(timerKey, raw);
        localStorage.removeItem(TIMER_STORAGE_KEY);
      }
    }
    const saved = JSON.parse(raw || "null");
    if (saved && typeof saved === "object") return saved;
  } catch {
    // Ignore invalid local timer state.
  }
  return {
    preset: "pomodoro",
    phase: "focus",
    remainingSeconds: 25 * 60,
    running: false,
    endsAt: null,
    cycles: 0,
    paperMinutes: 60,
  };
}

function AnimatedTimerClock({ value }) {
  const reducedMotion = useReducedMotion();
  return (
    <strong aria-hidden="true" className="exam-compact-timer-clock">
      {value.split("").map((character, index) => (
        <span className={`exam-compact-timer-digit${character === ":" ? " is-separator" : ""}`} key={index}>
          <AnimatePresence initial={false} mode="popLayout">
            <Motion.span
              key={character}
              initial={reducedMotion ? false : { opacity: 0, y: 7, filter: "blur(2px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -7, filter: "blur(2px)" }}
              transition={{ duration: reducedMotion ? 0 : 0.18, ease: "easeOut" }}
            >
              {character}
            </Motion.span>
          </AnimatePresence>
        </span>
      ))}
    </strong>
  );
}

function readCompactTimerPosition(storageKey) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) {
      return { left: saved.left, top: saved.top };
    }
  } catch {
    // Ignore unavailable storage or invalid saved coordinates.
  }
  return null;
}

function getCompactTimerViewport() {
  return {
    width: document.documentElement.clientWidth || window.innerWidth,
    height: document.documentElement.clientHeight || window.innerHeight,
  };
}

function getCompactTimerSize(element) {
  if (!element) return undefined;
  const { width, height } = element.getBoundingClientRect();
  return { width, height };
}

function clampCompactTimerPosition(position, timerSize) {
  const { width, height } = getCompactTimerViewport();
  return clampExamTimerPosition(position, width, height, timerSize);
}

const TIMER_COMPANION_SELECTOR = ".sidebar-companion-row:not(.sidebar-kids-launchers) .sidebar-study-pet";

function getCompactTimerPosition(timerElement) {
  const shell = document.querySelector(".app-shell-layout");
  const sidebar = document.querySelector(".app-sidebar");
  const companion = document.querySelector(TIMER_COMPANION_SELECTOR);
  const sidebarVisible = window.innerWidth >= 992 || sidebar?.classList.contains("open");
  const collapsed = shell?.classList.contains("is-sidebar-collapsed");
  const { width, height } = getCompactTimerViewport();
  return getExamTimerDefaultPosition({
    viewportWidth: width,
    viewportHeight: height,
    sidebarCollapsed: collapsed,
    sidebarVisible: Boolean(shell && sidebar && sidebarVisible),
    companionBounds: companion?.getBoundingClientRect(),
    timerSize: getCompactTimerSize(timerElement),
  });
}

function OfflineExamTimer({ academicProfileDataId = "", migrateLegacy = false, paperMinutes = 60 }) {
  const reducedMotion = useReducedMotion();
  const timerStorageKey = academicProfileStorageKey(academicProfileDataId, "exam-timer")
    || TIMER_STORAGE_KEY;
  const positionStorageKey = academicProfileStorageKey(academicProfileDataId, "exam-timer-position")
    || TIMER_POSITION_STORAGE_KEY;
  const [timer, setTimer] = useState(() => readTimerState(
    academicProfileDataId,
    migrateLegacy,
  ));
  const presets = useMemo(() => ({
    pomodoro: { label: "25 / 5 Pomodoro", focus: 25 * 60, break: 5 * 60 },
    extended: { label: "50 / 10 Focus", focus: 50 * 60, break: 10 * 60 },
    paper: { label: "Paper time (" + paperMinutes + " min)", focus: paperMinutes * 60, break: 0 },
  }), [paperMinutes]);
  const preset = presets[timer.preset] || presets.pomodoro;
  const [modeOpen, setModeOpen] = useState(false);
  const [defaultPosition, setDefaultPosition] = useState(() => (
    typeof window === "undefined" ? { left: 16, top: 16, docked: false } : getCompactTimerPosition()
  ));
  const [customPosition, setCustomPosition] = useState(() => (
    typeof window === "undefined" ? null : readCompactTimerPosition(positionStorageKey)
  ));
  const [viewportSize, setViewportSize] = useState(() => (
    typeof window === "undefined" ? { width: 0, height: 0 } : getCompactTimerViewport()
  ));
  const [timerSize, setTimerSize] = useState(undefined);
  const [isDragging, setIsDragging] = useState(false);
  const dockRef = useRef(null);
  const dragRef = useRef(null);
  const positionStorageKeyRef = useRef(positionStorageKey);
  const position = customPosition
    ? { ...clampExamTimerPosition(customPosition, viewportSize.width, viewportSize.height, timerSize), docked: false }
    : defaultPosition;

  useEffect(() => {
    const updatePosition = () => {
      const nextViewport = getCompactTimerViewport();
      setViewportSize((current) => current.width === nextViewport.width && current.height === nextViewport.height
        ? current
        : nextViewport);
      const nextSize = getCompactTimerSize(dockRef.current);
      setTimerSize((current) => current?.width === nextSize?.width && current?.height === nextSize?.height
        ? current
        : nextSize);
      const next = getCompactTimerPosition(dockRef.current);
      setDefaultPosition((current) => current.left === next.left && current.top === next.top && current.docked === next.docked
        ? current
        : next);
    };
    const shell = document.querySelector(".app-shell-layout");
    const sidebar = document.querySelector(".app-sidebar");
    const companion = document.querySelector(TIMER_COMPANION_SELECTOR);
    const mutationObserver = new MutationObserver(updatePosition);
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updatePosition);
    if (shell) mutationObserver.observe(shell, { attributes: true, attributeFilter: ["class"] });
    if (sidebar) mutationObserver.observe(sidebar, { attributes: true, attributeFilter: ["class"] });
    if (sidebar) resizeObserver?.observe(sidebar);
    if (companion) resizeObserver?.observe(companion);
    if (dockRef.current) resizeObserver?.observe(dockRef.current);
    window.addEventListener("resize", updatePosition);
    const frame = window.requestAnimationFrame(updatePosition);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (positionStorageKeyRef.current === positionStorageKey) return;
    positionStorageKeyRef.current = positionStorageKey;
    setCustomPosition(readCompactTimerPosition(positionStorageKey));
  }, [positionStorageKey]);

  useEffect(() => {
    if (!modeOpen) return undefined;
    const closeOnOutsidePress = (event) => {
      if (!dockRef.current?.contains(event.target)) setModeOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setModeOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [modeOpen]);

  useEffect(() => {
    localStorage.setItem(timerStorageKey, JSON.stringify(timer));
  }, [timer, timerStorageKey]);

  useEffect(() => {
    if (!timer.running || !timer.endsAt) return undefined;
    const tick = () => {
      const remainingSeconds = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
      if (remainingSeconds > 0) {
        setTimer((current) => ({ ...current, remainingSeconds }));
        return;
      }
      setTimer((current) => {
        const currentPreset = presets[current.preset] || presets.pomodoro;
        const completedFocus = current.phase === "focus";
        const nextPhase = completedFocus && currentPreset.break > 0 ? "break" : "focus";
        const nextSeconds = nextPhase === "break" ? currentPreset.break : currentPreset.focus;
        notifyTimer(
          completedFocus ? "Focus session complete" : "Break complete",
          completedFocus ? "Take a short reset before the next session." : "Ready for the next study block.",
        );
        return {
          ...current,
          phase: nextPhase,
          remainingSeconds: nextSeconds,
          running: false,
          endsAt: null,
          cycles: current.cycles + (completedFocus ? 1 : 0),
        };
      });
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [presets, timer.endsAt, timer.running]);

  useEffect(() => {
    if (timer.preset !== "paper" || timer.running) return;
    setTimer((current) => ({ ...current, paperMinutes, remainingSeconds: paperMinutes * 60 }));
  }, [paperMinutes, timer.preset, timer.running]);

  const choosePreset = (event) => {
    const nextPreset = event;
    const next = presets[nextPreset];
    setTimer((current) => ({
      ...current,
      preset: nextPreset,
      phase: "focus",
      remainingSeconds: next.focus,
      running: false,
      endsAt: null,
      paperMinutes,
    }));
    setModeOpen(false);
  };

  const start = () => {
    setTimer((current) => ({ ...current, running: true, endsAt: Date.now() + Math.max(1, current.remainingSeconds) * 1000 }));
  };

  const pause = () => {
    setTimer((current) => {
      const remainingSeconds = current.endsAt ? Math.max(0, Math.ceil((current.endsAt - Date.now()) / 1000)) : current.remainingSeconds;
      return { ...current, running: false, endsAt: null, remainingSeconds };
    });
  };

  const reset = () => {
    setTimer((current) => ({
      ...current,
      phase: "focus",
      running: false,
      endsAt: null,
      remainingSeconds: (presets[current.preset] || presets.pomodoro).focus,
    }));
  };

  const skip = () => {
    const nextPhase = timer.phase === "focus" && preset.break > 0 ? "break" : "focus";
    setTimer((current) => ({
      ...current,
      phase: nextPhase,
      running: false,
      endsAt: null,
      remainingSeconds: nextPhase === "break" ? preset.break : preset.focus,
      cycles: current.cycles + (current.phase === "focus" ? 1 : 0),
    }));
  };

  const saveCustomPosition = (next) => {
    setCustomPosition(next);
    try {
      localStorage.setItem(positionStorageKey, JSON.stringify(next));
    } catch {
      // The timer remains movable when browser storage is unavailable.
    }
  };

  const startDrag = (event) => {
    if (event.button !== 0 || event.target.closest("button, a, input, select, textarea, .exam-compact-timer-modes")) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - bounds.left,
      offsetY: event.clientY - bounds.top,
      size: { width: bounds.width, height: bounds.height },
      latest: { left: bounds.left, top: bounds.top },
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    setIsDragging(true);
  };

  const moveDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 3) return;
    drag.moved = true;
    drag.latest = clampCompactTimerPosition({
      left: event.clientX - drag.offsetX,
      top: event.clientY - drag.offsetY,
    }, drag.size);
    setCustomPosition(drag.latest);
    event.preventDefault();
  };

  const finishDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.moved) saveCustomPosition(drag.latest);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDragging(false);
  };

  const moveWithKeyboard = (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Home") {
      event.preventDefault();
      setCustomPosition(null);
      try { localStorage.removeItem(positionStorageKey); } catch { /* Storage is optional. */ }
      return;
    }
    const step = event.shiftKey ? 20 : 10;
    const offset = {
      ArrowLeft: { left: -step, top: 0 },
      ArrowRight: { left: step, top: 0 },
      ArrowUp: { left: 0, top: -step },
      ArrowDown: { left: 0, top: step },
    }[event.key];
    if (!offset) return;
    event.preventDefault();
    saveCustomPosition(clampCompactTimerPosition({
      left: position.left + offset.left,
      top: position.top + offset.top,
    }, getCompactTimerSize(dockRef.current)));
  };

  const phaseLabel = timer.phase === "break" ? "Recovery break" : timer.preset === "paper" ? "Paper time" : "Focus session";
  const timeLabel = formatClock(timer.remainingSeconds);
  const dock = (
    <section
      aria-label={`${phaseLabel} timer, ${timeLabel} remaining`}
      aria-description="Drag to move the timer. Use arrow keys when focused; press Home to reset its position."
      className={`exam-compact-timer${position.docked ? " is-sidebar-docked" : " is-floating"}${isDragging ? " is-dragging" : ""}${timer.phase === "break" ? " is-break" : ""}`}
      onKeyDown={moveWithKeyboard}
      onLostPointerCapture={finishDrag}
      onPointerCancel={finishDrag}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      ref={dockRef}
      role="group"
      style={{
        left: `calc(${position.left}px * var(--app-ui-scale-inverse, 1))`,
        top: `calc(${position.top}px * var(--app-ui-scale-inverse, 1))`,
      }}
      tabIndex={0}
      title="Drag to move timer; press Home to reset its position"
    >
      <AnimatedTimerClock value={timeLabel} />
      <div className="exam-compact-timer-actions">
        <button
          aria-expanded={modeOpen}
          aria-label={`Timer mode: ${preset.label}`}
          className="exam-compact-timer-action"
          onClick={() => setModeOpen((open) => !open)}
          title={preset.label}
          type="button"
        ><Clock3 aria-hidden="true" size={14} /></button>
        <button
          aria-label={timer.running ? "Pause timer" : "Start timer"}
          className="exam-compact-timer-action is-play"
          onClick={timer.running ? pause : start}
          title={timer.running ? "Pause" : "Start"}
          type="button"
        >
          <AnimatePresence initial={false} mode="wait">
            <Motion.span
              key={timer.running ? "pause" : "play"}
              initial={reducedMotion ? false : { opacity: 0, scale: 0.6, filter: "blur(3px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={reducedMotion ? undefined : { opacity: 0, scale: 0.6, filter: "blur(3px)" }}
              transition={{ duration: reducedMotion ? 0 : 0.12 }}
            >{timer.running ? <Pause aria-hidden="true" size={14} /> : <Play aria-hidden="true" size={14} />}</Motion.span>
          </AnimatePresence>
        </button>
        <button aria-label="Skip timer phase" className="exam-compact-timer-action" onClick={skip} title="Skip phase" type="button"><ArrowRight aria-hidden="true" size={14} /></button>
        <button aria-label="Reset timer" className="exam-compact-timer-action" onClick={reset} title="Reset timer" type="button"><RotateCcw aria-hidden="true" size={13} /></button>
      </div>
      {modeOpen && (
        <div
          aria-label="Timer mode"
          className={`exam-compact-timer-modes${position.top < 120 ? " is-below" : ""}${position.left + 172 > viewportSize.width ? " is-right-aligned" : ""}`}
          role="group"
        >
          {Object.entries(presets).map(([id, item]) => (
            <button
              aria-pressed={timer.preset === id}
              key={id}
              onClick={() => choosePreset(id)}
              type="button"
            >{item.label}</button>
          ))}
        </div>
      )}
    </section>
  );
  return typeof document === "undefined" ? dock : createPortal(dock, document.body);
}

function PaperBuilder({
  allowSharing,
  academicProfileDataId,
  subjects,
  schedule,
  academicLevel,
  academicTrack,
  userProfile,
  onGenerated,
  recentPaper,
}) {
  const { hasInsufficientCredits } = useAiQuota();
  const { acknowledgeTask, runTask, tasks } = useBackgroundTasks();
  const backgroundProfileId = String(
    academicProfileDataId || userProfile?.id || "default-profile",
  ).trim();
  const paperTaskKey = useMemo(
    () => getBackgroundTaskKey("question-paper", backgroundProfileId),
    [backgroundProfileId],
  );
  const paperTask = tasks[paperTaskKey] || null;
  const consumedTaskRunRef = useRef("");
  const names = useMemo(() => subjectNames(subjects), [subjects]);
  const curriculumExamples = useMemo(
    () => getAcademicProfileExamples({ ...userProfile, academicLevel, academicTrack }),
    [academicLevel, academicTrack, userProfile],
  );
  const [selectedSubjects, setSelectedSubjects] = useState(() => names.slice(0, 1));
  const selectionInitializedRef = useRef(names.length > 0);
  const suggestedScopeBlocks = useMemo(
    () => getExamPaperScopeBlocks(selectedSubjects, subjects, schedule),
    [selectedSubjects, subjects, schedule],
  );
  const [totalMarks, setTotalMarks] = useState(50);
  const [blueprint, setBlueprint] = useState(() => defaultBlueprint(50));
  const [scopeText, setScopeText] = useState(() => (
    suggestedScopeBlocks.map((block) => block.text).join("\n\n")
  ));
  const previousScopeBlocksRef = useRef(suggestedScopeBlocks);
  const [difficulty, setDifficulty] = useState("balanced");
  const [codingMode, setCodingMode] = useState("auto");
  const [questionStyle, setQuestionStyle] = useState("mixed");
  const [programmingLanguage, setProgrammingLanguage] = useState("");
  const [paperTitle, setPaperTitle] = useState("");
  const [institutionName, setInstitutionName] = useState(userProfile?.institutionName || "");
  const [instructions, setInstructions] = useState("Answer every required question. Show working where appropriate.");
  const [internalChoice, setInternalChoice] = useState(false);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [generatedPaper, setGeneratedPaper] = useState(() => recentPaper);
  const [preview, setPreview] = useState(null);
  const isGenerating = paperTask?.status === "running";

  useEffect(() => {
    setGeneratedPaper(recentPaper);
  }, [recentPaper]);

  useEffect(() => {
    const shouldInitialize = !selectionInitializedRef.current && names.length > 0;
    if (shouldInitialize) selectionInitializedRef.current = true;
    setSelectedSubjects((current) => {
      const retained = current.filter((name) => names.includes(name));
      const next = shouldInitialize && !retained.length ? names.slice(0, 1) : retained;
      return next.length === current.length && next.every((name, index) => name === current[index])
        ? current
        : next;
    });
  }, [names]);

  useEffect(() => {
    const previousBlocks = previousScopeBlocksRef.current;
    previousScopeBlocksRef.current = suggestedScopeBlocks;
    setScopeText((current) => mergeExamPaperScope(current, previousBlocks, suggestedScopeBlocks));
  }, [suggestedScopeBlocks]);

  useEffect(() => {
    if (!paperTask || paperTask.status === "running") return;
    if (consumedTaskRunRef.current === paperTask.runId) return;
    consumedTaskRunRef.current = paperTask.runId;

    if (paperTask.status === "completed") {
      const paper = unwrapOne(paperTask.result, ["paper"]);
      if (paper) {
        setGeneratedPaper(paper);
        onGenerated?.(paper);
        toast.success("Question paper generated and saved.");
      } else {
        toast.error("The paper finished generating, but its saved result could not be loaded.");
      }
    } else {
      toast.error(paperTask.error || "Could not generate the question paper.");
    }

    acknowledgeTask(paperTaskKey, paperTask.runId);
  }, [acknowledgeTask, onGenerated, paperTask, paperTaskKey]);

  const allocatedMarks = MARK_TYPES.reduce((sum, marks) => sum + marks * Number(blueprint[marks] || 0), 0);
  const remainingMarks = totalMarks - allocatedMarks;
  const codingDetected = detectCoding([
    ...selectedSubjects,
    scopeText,
    userProfile?.department,
    academicTrack,
  ].filter(Boolean).join(" "));
  const codingRelevant = curriculumExamples.domain === "computing" || codingDetected;
  useEffect(() => {
    if (codingRelevant) return;
    setProgrammingLanguage("");
    setQuestionStyle((current) => current === "coding" ? "mixed" : current);
  }, [codingRelevant]);
  const effectiveQuestionStyle = !codingRelevant && questionStyle === "coding"
    ? "mixed"
    : questionStyle;
  const codingHeavy = codingRelevant && (codingMode === "high" || (codingMode === "auto" && codingDetected));
  const suggestedMinutes = recommendedDuration(totalMarks, codingHeavy);
  const canGenerate = selectedSubjects.length > 0 && allocatedMarks === totalMarks && !isGenerating
    && !hasInsufficientCredits(AI_FEATURES.QUESTION_PAPER);

  const toggleSubject = (name) => {
    setSelectedSubjects((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  };

  const changeTotal = (event) => {
    const next = Number(event.target.value);
    setTotalMarks(next);
    setBlueprint(defaultBlueprint(next));
  };

  const generate = () => {
    if (!canGenerate) return;
    const requestBody = {
      subjectNames: selectedSubjects,
      totalMarks,
      markDistribution: MARK_TYPES.map((marks) => ({ marks, count: Number(blueprint[marks] || 0) })),
      scopeText,
      difficulty,
      codingEmphasis: codingRelevant ? codingMode : "standard",
      questionStyle: effectiveQuestionStyle,
      programmingLanguage: codingRelevant ? programmingLanguage : "",
      paperTitle,
      ...academicProfilePayload({ ...userProfile, academicLevel, academicTrack }),
      institutionName,
      instructions,
      internalChoice,
      shuffleQuestions,
      includeAnswerKey,
    };

    runTask({
      academicProfileId: backgroundProfileId,
      execute: () => api.post("/api/question-papers/generate", requestBody, {
        academicProfileId: academicProfileDataId,
        timeoutMs: 240000,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
      }),
      feature: "question-paper",
      key: paperTaskKey,
      label: paperTitle.trim() || "Generating question paper",
      meta: { paperTitle: paperTitle.trim(), subjectNames: [...selectedSubjects] },
      route: "/exam",
    }).catch(() => {
      // The provider retains the failure so it remains visible after navigation.
    });
  };

  return (
    <div className="exam-paper-layout">
      <section className="card exam-paper-form">
        <div className="exam-section-title">
          <div><h2>Design the exact paper blueprint</h2><p>Allocation must match the selected total before generation.</p></div>
          <div className={remainingMarks === 0 ? "exam-allocation-status is-complete" : "exam-allocation-status"}>
            <span>{allocatedMarks} / {totalMarks}</span>
            <small>{remainingMarks === 0 ? "Allocation complete" : remainingMarks + " marks remaining"}</small>
          </div>
        </div>

        <div className="exam-form-grid">
          <label className="field-stack">
            Total marks
            <select onChange={changeTotal} value={totalMarks}>
              {TOTAL_MARK_OPTIONS.map((marks) => <option key={marks} value={marks}>{marks} marks</option>)}
            </select>
          </label>
          <label className="field-stack">
            Difficulty
            <select onChange={(event) => setDifficulty(event.target.value)} value={difficulty}>
              <option value="balanced">Balanced</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>
          <label className="field-stack">
            Question style
            <select onChange={(event) => setQuestionStyle(event.target.value)} value={effectiveQuestionStyle}>
              <option value="mixed">Mixed</option>
              <option value="theory">Theory</option>
              <option value="application">Application</option>
              <option value="numerical">Numerical</option>
              {codingRelevant && <option value="coding">Coding</option>}
            </select>
          </label>
          {codingRelevant && (
            <label className="field-stack">
              Coding emphasis
              <select onChange={(event) => setCodingMode(event.target.value)} value={codingMode}>
                <option value="auto">Automatic detection</option>
                <option value="standard">Standard paper</option>
                <option value="high">Coding-heavy</option>
              </select>
            </label>
          )}
        </div>

        <fieldset className="exam-subject-picker">
          <legend>Subjects</legend>
          {names.length ? names.map((name) => (
            <label className={selectedSubjects.includes(name) ? "is-selected" : ""} key={name}>
              <input checked={selectedSubjects.includes(name)} onChange={() => toggleSubject(name)} type="checkbox" />
              <BookOpenCheck size={15} />
              <span>{name}</span>
            </label>
          )) : <p>Add subjects before generating a paper.</p>}
        </fieldset>

        <label className="field-stack exam-field-wide">
          Chapters, topics, or syllabus scope
          <textarea onChange={(event) => setScopeText(event.target.value)} placeholder={curriculumExamples.examScopePlaceholder} rows={3} value={scopeText} />
        </label>

        <div className="exam-blueprint">
          <div className="exam-blueprint-heading"><div><h3>Marks split-up</h3><p>Choose how many questions appear at each mark value.</p></div><Gauge size={19} /></div>
          <div className="exam-blueprint-grid">
            {MARK_TYPES.map((marks) => (
              <label key={marks}>
                <span><strong>{marks}</strong> mark{marks === 1 ? "" : "s"}</span>
                <input
                  max={Math.floor(totalMarks / marks)}
                  min="0"
                  onChange={(event) => setBlueprint((current) => ({ ...current, [marks]: Math.min(Math.floor(totalMarks / marks), Math.max(0, Math.floor(Number(event.target.value) || 0))) }))}
                  step="1"
                  type="number"
                  value={blueprint[marks] || 0}
                />
                <small>{marks * Number(blueprint[marks] || 0)} marks</small>
              </label>
            ))}
          </div>
        </div>

        <div className="exam-form-grid">
          <label className="field-stack">
            Paper title
            <input onChange={(event) => setPaperTitle(event.target.value)} placeholder="Semester practice paper" value={paperTitle} />
          </label>
          <label className="field-stack">
            Institution
            <input onChange={(event) => setInstitutionName(event.target.value)} placeholder="Institution name" value={institutionName} />
          </label>
          {codingRelevant && (codingHeavy || effectiveQuestionStyle === "coding") && (
            <label className="field-stack">
              Programming language
              <input onChange={(event) => setProgrammingLanguage(event.target.value)} placeholder="Java, Python, C++..." value={programmingLanguage} />
            </label>
          )}
          <label className="field-stack exam-field-wide">
            Instructions
            <textarea onChange={(event) => setInstructions(event.target.value)} rows={2} value={instructions} />
          </label>
        </div>

        <div className="exam-toggle-grid">
          <div className="exam-toggle-option">
            <label className="exam-toggle-copy" htmlFor="exam-internal-choice-switch">
              Allow internal choices
            </label>
            <SquishSwitch
              ariaLabel="Allow internal choices"
              checked={internalChoice}
              className="exam-squish-switch"
              height={24}
              id="exam-internal-choice-switch"
              onChange={setInternalChoice}
              radius={12}
              speed={55}
              stretch={70}
              width={42}
            />
          </div>
          <div className="exam-toggle-option">
            <label className="exam-toggle-copy" htmlFor="exam-shuffle-questions-switch">
              Shuffle questions
            </label>
            <SquishSwitch
              ariaLabel="Shuffle questions"
              checked={shuffleQuestions}
              className="exam-squish-switch"
              height={24}
              id="exam-shuffle-questions-switch"
              onChange={setShuffleQuestions}
              radius={12}
              speed={55}
              stretch={70}
              width={42}
            />
          </div>
          <div className="exam-toggle-option">
            <label className="exam-toggle-copy" htmlFor="exam-answer-key-switch">
              Include answer key
            </label>
            <SquishSwitch
              ariaLabel="Include answer key"
              checked={includeAnswerKey}
              className="exam-squish-switch"
              height={24}
              id="exam-answer-key-switch"
              onChange={setIncludeAnswerKey}
              radius={12}
              speed={55}
              stretch={70}
              width={42}
            />
          </div>
        </div>

        <div className="exam-paper-summary">
          <div><Clock3 size={17} /><span>Recommended maximum time</span><strong>{suggestedMinutes} minutes</strong></div>
          <div><Code2 size={17} /><span>Subject mode</span><strong>{codingHeavy ? "Coding-heavy" : "Standard"}</strong></div>
          {isGenerating ? (
            <LatticeLoader className="generation-lattice-loader" label="Generating question paper" />
          ) : (
            <button className="exam-primary-btn" disabled={!canGenerate} onClick={generate} type="button">
              <Sparkles size={17} /> Generate question paper
              <AiCreditCost feature={AI_FEATURES.QUESTION_PAPER} />
            </button>
          )}
        </div>
      </section>

      {generatedPaper && (
        <section className="card exam-paper-ready">
          <div className="exam-ready-mark"><FileCheck2 size={25} /></div>
          <span className="section-tag">Paper ready</span>
          <h3>{generatedPaper.paperTitle || generatedPaper.title}</h3>
          <p>{generatedPaper.totalMarks} marks | {generatedPaper.recommendedTimeMinutes || generatedPaper.durationMinutes} minutes | {(generatedPaper.questions || []).length} questions</p>
          <div>
            <button className="exam-compact-btn" onClick={() => setPreview(generatedPaper)} type="button"><Eye size={15} /> Preview</button>
            {allowSharing && <StudyShare label="Share practice paper" item={() => paperItem(generatedPaper)}/>}
            <button className="exam-compact-btn is-primary" onClick={() => exportQuestionPaperPdf(generatedPaper)} type="button"><Download size={15} /> Export paper</button>
            {generatedPaper.includeAnswerKey !== false && (
              <button className="exam-compact-btn" onClick={() => exportQuestionPaperPdf(generatedPaper, { answerKey: true })} type="button"><FileCheck2 size={15} /> Answer key</button>
            )}
          </div>
        </section>
      )}
      {preview && <PaperPreview paper={preview} academicProfileDataId={academicProfileDataId} onClose={() => setPreview(null)} />}
    </div>
  );
}

function certificateStudentName(userProfile) {
  const profileName = userProfile?.username || userProfile?.fullName || userProfile?.name;
  if (String(profileName || "").trim()) return String(profileName).trim();
  const emailName = String(userProfile?.email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  if (!emailName) return "PrepMatrix Student";
  return emailName.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function CertificateModal({ result, userProfile, onClose }) {
  const certificate = getExamCertificate(result);
  const studentName = certificateStudentName(userProfile);
  const institutionName = userProfile?.institutionName || "PrepMatrix AI";

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  if (!certificate) return null;

  const subject = result?.subjectName || result?.subject || "Online Exam";
  const examTitle = result?.title || result?.examTitle || `${subject} Online Exam`;
  const score = result?.score ?? result?.correctCount ?? 0;
  const total = result?.total ?? result?.totalQuestions ?? 40;
  const percentage = formatExamPercentage(result);
  const certificateId = getExamCertificateId(result);

  const exportCertificate = () => {
    try {
      const exported = exportExamCertificatePdf(result, { studentName, institutionName });
      if (exported) toast.success(`${certificate.label} certificate exported.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export the certificate.");
    }
  };

  return createPortal(
    <div className="exam-certificate-modal" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className={`exam-certificate-dialog is-${certificate.key}`} role="dialog" aria-modal="true" aria-labelledby="exam-certificate-title">
        <header>
          <div>
            <span className="section-tag">Achievement unlocked</span>
            <h2 id="exam-certificate-title">{certificate.label} certificate</h2>
          </div>
          <button className="exam-close-btn" aria-label="Close certificate" onClick={onClose} type="button"><X size={17} /></button>
        </header>

        <div className="exam-certificate-scroll">
          <article className="exam-certificate-sheet">
            <span className="exam-certificate-corner is-top" aria-hidden="true" />
            <span className="exam-certificate-corner is-bottom" aria-hidden="true" />

            <div className="exam-certificate-brand">
              <span><Award size={23} /></span>
              <div><strong>PrepMatrix AI</strong></div>
            </div>

            <div className="exam-certificate-copy">
              <span>{certificate.label} distinction</span>
              <h2>Certificate <small>of Achievement</small></h2>
              <p>This certificate is proudly presented to</p>
              <h3>{studentName}</h3>
              <p className="exam-certificate-institution"><strong>Institution:</strong> {institutionName}</p>
              <p>for successfully completing the assessment</p>
              <h4>{examTitle}</h4>
              <p>with a score of <strong>{score}/{total} ({percentage}%)</strong>, earning the {certificate.label} achievement badge.</p>
            </div>

            <div className="exam-certificate-badge" aria-label={`${certificate.label} achievement badge`}>
              <Award size={36} strokeWidth={1.5} />
              <strong>{certificate.label}</strong>
              <small>Achievement</small>
            </div>

            <dl className="exam-certificate-details">
              <div><dt>Awarded for</dt><dd>{subject}</dd></div>
              <div><dt>Completion date</dt><dd>{formatDate(result?.submittedAt, false)}</dd></div>
              <div><dt>Certificate ID</dt><dd>{certificateId}</dd></div>
            </dl>
          </article>
        </div>

        <footer>
          <span>The {certificate.label} badge is embedded in the exported PDF.</span>
          <button className="exam-compact-btn is-primary" onClick={exportCertificate} type="button"><Download size={15} /> Export certificate</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}

function ResultsPanel({ onAddRevisionTask, results, onRefresh, schedule, userProfile }) {
  const [selectedResult, setSelectedResult] = useState(null);
  const [showMap, setShowMap] = useState(true);
  const [selectedCertificate, setSelectedCertificate] = useState(null);
  const [loadingId, setLoadingId] = useState("");
  const selectedResultCertificate = getExamCertificate(selectedResult);
  const hasMap = selectedResult?.questions?.length > 0;
  const revisionTask = (topic) => ({
    paperId: getId(selectedResult),
    paperTitle: selectedResult.title || selectedResult.subjectName,
    questionId: `topic:${topic.key}`,
    subjectName: selectedResult.subjectName,
    topic: topic.name,
  });

  const openResult = async (item) => {
    const id = getId(item);
    if (!id || isResultLocked(item)) return;
    setLoadingId(id);
    try {
      const payload = await api.get("/api/exam-results/" + id);
      setSelectedResult(unwrapOne(payload, ["result"]));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the result.");
    } finally {
      setLoadingId("");
    }
  };

  return (
    <section className="exam-results-section">
      <div className="exam-results-grid">
        {results.length ? results.map((result) => {
          const locked = isResultLocked(result);
          const id = getId(result);
          const cardClass = "card exam-result-card " + (locked ? "is-locked" : "is-released");
          return (
            <article className={cardClass} key={id}>
              <div className="exam-result-top">
                <div className="exam-heading-icon">{locked ? <Clock3 size={16} /> : <Trophy size={16} />}</div>
                <h3>{result.title || result.subjectName}</h3>
              </div>
              <p>{result.subjectName} | Submitted {formatDate(result.submittedAt)}</p>
              {locked ? (
                <div className="exam-result-countdown">
                  <small>Unlocks in</small>
                  <strong><Countdown onReachZero={onRefresh} until={resultReleaseAt(result)} /></strong>
                  <span>{formatDate(resultReleaseAt(result))}</span>
                </div>
              ) : (
                <div className="exam-result-score"><strong>{result.score}/{result.total || 40}</strong><span>{result.percentage}%</span></div>
              )}
              <button className="exam-compact-btn" disabled={locked || loadingId === id} onClick={() => openResult(result)} type="button">
                {locked ? <><Clock3 size={14} /> Await release</> : loadingId === id ? <><LoaderCircle className="spin" size={14} /> Loading...</> : <><Eye size={14} /> View result</>}
              </button>
            </article>
          );
        }) : (
          <div className="exam-empty-state"><Award size={28} /><h3>No submitted exams yet</h3><p>Complete an online exam and its release countdown will appear here.</p></div>
        )}
      </div>

      {selectedResult && createPortal(
        <div className="exam-result-modal" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedResult(null);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="exam-result-title">
            <header>
              <div><span className="section-tag">Released result</span><h2 id="exam-result-title">{selectedResult.title || selectedResult.subjectName}</h2></div>
              <button className="exam-close-btn" aria-label="Close result" onClick={() => setSelectedResult(null)} type="button"><X size={17} /></button>
            </header>
            <div className="exam-result-metrics">
              <div><span>Score</span><strong>{selectedResult.score}/{selectedResult.total || 40}</strong></div>
              <div><span>Percentage</span><strong>{selectedResult.percentage}%</strong></div>
              <div><span>Correct</span><strong>{selectedResult.correctCount}</strong></div>
              <div><span>Unanswered</span><strong>{selectedResult.unansweredCount}</strong></div>
            </div>
            <div aria-label="Result views" className="exam-result-views" hidden={!hasMap} role="group">
              <button aria-pressed={showMap} onClick={() => setShowMap(true)} type="button"><LayoutGrid aria-hidden="true" size={14} /> Result map</button>
              <button aria-pressed={!showMap} onClick={() => setShowMap(false)} type="button"><ListChecks aria-hidden="true" size={14} /> All answers</button>
            </div>
            {hasMap && showMap ? (
              <ExamResultMap
                isPlanned={(topic) => hasRevisionTask(schedule, revisionTask(topic))}
                onPlan={(topic) => onAddRevisionTask?.(revisionTask(topic))}
                questions={selectedResult.questions}
              />
            ) : (
              <div className="exam-result-review">
                {(selectedResult.questions || []).map((question, index) => (
                  <article className={question.isCorrect ? "is-correct" : "is-wrong"} key={question.id || index}>
                    <h4>{index + 1}. {question.question}</h4>
                    <p><span>Your answer</span>{question.selectedAnswer || "Not answered"}</p>
                    <p><span>Correct answer</span>{question.correctAnswer}</p>
                    <small>{question.explanation}</small>
                  </article>
                ))}
              </div>
            )}
            <footer>
              <span>Submission: {String(selectedResult.submissionReason || "manual").replaceAll("_", " ")}</span>
              <div className="exam-result-footer-actions">
                {selectedResultCertificate && (
                  <button className={`exam-compact-btn is-certificate is-${selectedResultCertificate.key}`} onClick={() => setSelectedCertificate(selectedResult)} type="button"><Award size={15} /> View certificate</button>
                )}
                <button className="exam-compact-btn is-primary" onClick={() => exportExamResultPdf(selectedResult)} type="button"><Download size={15} /> Export result</button>
              </div>
            </footer>
          </section>
        </div>,
        document.body,
      )}

      {selectedCertificate && (
        <CertificateModal onClose={() => setSelectedCertificate(null)} result={selectedCertificate} userProfile={userProfile} />
      )}
    </section>
  );
}

function PaperHistory({ academicProfileDataId, papers, status, onRefresh, onPaperLoaded, onPaperDeleted, allowSharing }) {
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState(null);
  const [loadingId, setLoadingId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const filtered = papers.filter((paper) =>
    [paper.title, paper.paperTitle, ...(paper.subjectNames || [])].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );

  if (papers.length === 0) {
    if (status === "ready") {
      return (
        <section className="exam-paper-history-empty" role="status">
          <p>Your generated question paper appears here.</p>
        </section>
      );
    }

    const message = status === "loading"
      ? "Loading your saved question papers…"
      : "Could not load your saved question papers. Please try again.";
    return (
      <section className="card exam-paper-history exam-paper-history-state" role={status === "error" ? "alert" : "status"}>
        <h2>Generated question papers</h2>
        <p>{message}</p>
        {status === "error" && <button className="exam-about-btn" onClick={onRefresh} type="button">Try again</button>}
      </section>
    );
  }

  const loadPaper = async (paper, mode) => {
    const id = getId(paper);
    setLoadingId(id);
    try {
      const payload = await api.get("/api/question-papers/" + id, { academicProfileId: academicProfileDataId });
      const fullPaper = unwrapOne(payload, ["paper"]);
      if (mode === "preview") setPreview(fullPaper);
      else onPaperLoaded?.(fullPaper);
      if (mode === "paper") exportQuestionPaperPdf(fullPaper);
      if (mode === "answer") exportQuestionPaperPdf(fullPaper, { answerKey: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the paper.");
    } finally {
      setLoadingId("");
    }
  };

  const removePaper = async (paper) => {
    const id = getId(paper);
    setDeletingId(id);
    try {
      await api.delete("/api/question-papers/" + id, { academicProfileId: academicProfileDataId });
      const key = previewKey(academicProfileDataId, id);
      try { if (key) localStorage.removeItem(key); } catch { /* Storage may be disabled. */ }
      setConfirmDeleteId("");
      toast.success("Question paper deleted.");
      onPaperDeleted?.(id);
      onRefresh?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the paper.");
    } finally {
      setDeletingId("");
    }
  };

  return (
    <section className="card exam-paper-history">
      <div className="exam-section-title">
        <div><h2>Generated question papers</h2></div>
        <label className="exam-search"><Search size={15} /><input onChange={(event) => setSearch(event.target.value)} placeholder="Search papers" type="search" value={search} /></label>
      </div>
      {status === "error" && (
        <div className="exam-paper-history-alert" role="alert">
          <span>Could not refresh saved question papers. Your current papers are still shown.</span>
          <button className="exam-about-btn" onClick={onRefresh} type="button">Try again</button>
        </div>
      )}
      <div className="exam-paper-history-grid">
        {filtered.length ? filtered.map((paper) => {
          const paperId = getId(paper);
          const paperLabel = paper.paperTitle || paper.title || "question paper";
          const isDeleting = deletingId === paperId;
          return (
            <article key={paperId}>
              <button aria-label={`Preview ${paperLabel}`} aria-haspopup="dialog" className="exam-paper-open" disabled={Boolean(loadingId) || isDeleting} onClick={() => loadPaper(paper, "preview")} title="Preview paper" type="button">
                <span className="exam-heading-icon">{loadingId === paperId ? <LoaderCircle className="spin" size={17} /> : <Eye size={17} />}</span>
                <span><strong>{paperLabel}</strong><span>{(paper.subjectNames || []).join(", ")}</span><small>{paper.totalMarks} marks | {paper.recommendedTimeMinutes || paper.durationMinutes} min | {formatDate(paper.createdAt, false)}</small></span>
              </button>
              <div>
                {allowSharing && <StudyShare compact className="exam-paper-share" iconSize={14} label={"Share " + paperLabel} item={async () => {
                  const data = await api.get("/api/question-papers/" + paperId, { academicProfileId: academicProfileDataId });
                  return paperItem(unwrapOne(data, ["paper"]));
                }}/>}
                <button aria-label="Export paper" disabled={loadingId === paperId || isDeleting} onClick={() => loadPaper(paper, "paper")} title="Export paper" type="button"><Download size={14} /></button>
                {paper.includeAnswerKey !== false && (
                  <button aria-label="Export answer key" disabled={loadingId === paperId || isDeleting} onClick={() => loadPaper(paper, "answer")} title="Export answer key" type="button"><FileCheck2 size={14} /></button>
                )}
                {confirmDeleteId === paperId ? (
                  <div aria-label={`Confirm deleting ${paperLabel}`} className="exam-paper-delete-confirm" role="group">
                    <button aria-label={`Confirm delete ${paperLabel}`} className="is-delete-confirm" disabled={isDeleting} onClick={() => removePaper(paper)} title="Confirm delete" type="button">
                      {isDeleting ? <LoaderCircle className="spin" size={14} /> : <Check size={14} strokeWidth={3} />}
                    </button>
                    <button aria-label={`Cancel deleting ${paperLabel}`} className="is-delete-cancel" disabled={isDeleting} onClick={() => setConfirmDeleteId("")} title="Cancel delete" type="button"><X size={14} strokeWidth={3} /></button>
                  </div>
                ) : (
                  <button aria-label={`Delete ${paperLabel}`} className="is-danger" disabled={Boolean(deletingId) || loadingId === paperId} onClick={() => setConfirmDeleteId(paperId)} title="Delete paper" type="button"><Trash2 size={14} /></button>
                )}
              </div>
            </article>
          );
        }) : <div className="exam-empty-inline">No saved question papers match this search.</div>}
      </div>
      {preview && <PaperPreview paper={preview} academicProfileDataId={academicProfileDataId} onClose={() => setPreview(null)} />}
    </section>
  );
}

function ExamPreparationNotice({ subjectName }) {
  const [startedAt] = useState(Date.now);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isDocked, setIsDocked] = useState(false);

  useEffect(() => {
    const updateElapsed = () => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    };
    const elapsedTimer = window.setInterval(updateElapsed, 1000);
    const dockTimer = window.setTimeout(() => setIsDocked(true), PREPARATION_CENTER_SECONDS * 1000);
    return () => {
      window.clearInterval(elapsedTimer);
      window.clearTimeout(dockTimer);
    };
  }, [startedAt]);

  return createPortal(
    <div className={"exam-generation-layer " + (isDocked ? "is-docked" : "is-centered")}>
      <p className="exam-generation-sr-only" role="status">
        Preparing your secure exam. This usually takes two to three minutes. Keep this page open.
      </p>
      <section aria-label="Exam preparation progress" className="exam-generation-notice">
        <div className="exam-generation-notice__icon"><LoaderCircle className="spin" size={23} /></div>
        <div className="exam-generation-notice__copy">
          <span>Secure exam preparation</span>
          <strong>Creating your 40-question exam</strong>
          <p>Generating and validating unique questions for {subjectName || "your subject"}.</p>
        </div>
        <div className="exam-generation-progress" aria-hidden="true"><i /></div>
        <div aria-hidden="true" className="exam-generation-notice__timing">
          <span><Clock3 size={14} /> {formatClock(elapsedSeconds)} elapsed</span>
          <b>{preparationEstimate(elapsedSeconds)}</b>
        </div>
        <small>
          {elapsedSeconds >= PREPARATION_ESTIMATE_MAX_SECONDS
            ? "Still working - complex generations can take a little longer. Keep this page open."
            : isDocked
              ? "Keep this page open. The fullscreen entry button will appear as soon as the exam is ready."
              : "Keep this page open. This notice moves aside in " + Math.max(0, PREPARATION_CENTER_SECONDS - elapsedSeconds) + " seconds."}
        </small>
      </section>
    </div>,
    document.body,
  );
}

function ExamPage({
  academicProfileDataId = "",
  activeAttemptId: persistedActiveAttemptId = "",
  subjects = [],
  schedule = [],
  academicLevel = "College",
  academicTrack = "General",
  userProfile = {},
  examReadiness = 0,
  isExamEligible: examEligibilityOverride,
  onAddRevisionTask,
  onActiveAttemptChange,
  parentAccessGranted = true,
  tasksToExamEligibility = 0,
  youngKidsMode = false,
}) {
  const { hasInsufficientCredits } = useAiQuota();
  const { tasks: backgroundTasks } = useBackgroundTasks();
  const navigate = useNavigate();
  const backToExam = useWorkspaceBack("/exam");
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const requestedSection = searchParams.get("section");
  const requestedSubject = requestedSection === "attend" ? searchParams.get("subject") : "";
  const subjectPrefill = useMemo(
    () => getExamSubjectPrefill(requestedSubject, subjects, schedule, {
      includeGeneratedChapters: false,
      requireSavedCurriculum: true,
    }),
    [requestedSubject, subjects, schedule],
  );
  const names = useMemo(() => [...new Set([
    ...subjectNames(subjects),
    ...(subjectPrefill ? [subjectPrefill.subjectName] : []),
  ])], [subjects, subjectPrefill]);
  const readinessPercent = Math.max(0, Math.min(100, Math.round(Number(examReadiness) || 0)));
  const isOnlineExamEligible = typeof examEligibilityOverride === "boolean"
    ? examEligibilityOverride
    : readinessPercent >= EXAM_ELIGIBILITY_THRESHOLD;
  const canOpenAttendSetup = isOnlineExamEligible || Boolean(subjectPrefill);
  const subjectPrefillKey = `${location.key}:${academicProfileDataId}:${requestedSubject || ""}`;
  const appliedSubjectPrefillRef = useRef(subjectPrefill ? subjectPrefillKey : "");
  const requestedAttendHandledRef = useRef(false);
  const preparingRef = useRef(false);
  const backgroundProfileId = String(
    academicProfileDataId || userProfile?.id || "default-profile",
  ).trim();
  const paperTaskKey = getBackgroundTaskKey("question-paper", backgroundProfileId);
  const retainedPaperTask = backgroundTasks[paperTaskKey] || null;
  const previousRequestedSectionRef = useRef(requestedSection);
  const [section, setSection] = useState(() => (
    requestedSection === "attend" && canOpenAttendSetup
      ? "attend"
      : ["paper", "coach", "results"].includes(requestedSection)
        ? requestedSection
        : retainedPaperTask
        ? "paper"
        : "overview"
  ));
  const openExamSection = (nextSection) => {
    setSection(nextSection);
    const params = new URLSearchParams(location.search);
    params.set("section", nextSection);
    if (nextSection !== "attend") params.delete("subject");
    navigate({ pathname: "/exam", search: `?${params}` }, {
      replace: Boolean(requestedSection),
      state: { ...location.state, workspaceParent: "/exam" },
    });
  };
  const [subjectName, setSubjectName] = useState(() => subjectPrefill?.subjectName || names[0] || "");
  const [scopeText, setScopeText] = useState(() => (
    subjectPrefill?.scopeText ?? getExamPaperScopePrefill(names.slice(0, 1), subjects, schedule)
  ));
  const suggestedScope = useMemo(
    () => getExamPaperScopePrefill(subjectName ? [subjectName] : [], subjects, schedule),
    [subjectName, subjects, schedule],
  );
  const previousSuggestedScopeRef = useRef(suggestedScope);
  const [difficulty, setDifficulty] = useState("medium");
  const [preparedExam, setPreparedExam] = useState(null);
  const [activeAttempt, setActiveAttempt] = useState(null);
  const [attemptRecoveryPending, setAttemptRecoveryPending] = useState(() => Boolean(
    persistedActiveAttemptId
      || (typeof window !== "undefined" && readStoredActiveExamAttemptId(
        window.localStorage,
        academicProfileDataId,
      )),
  ));
  const [isPreparing, setIsPreparing] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [results, setResults] = useState([]);
  const [papers, setPapers] = useState([]);
  const [paperHistoryStatus, setPaperHistoryStatus] = useState("loading");
  const [recentPaper, setRecentPaper] = useState(null);
  const paperHistoryRequestRef = useRef(0);
  const [examStartLimit, setExamStartLimit] = useState(null);
  const [paperMinutes, setPaperMinutes] = useState(60);
  const continuationOnly = youngKidsMode && !parentAccessGranted;
  const mayMigrateLegacyState = typeof window !== "undefined"
    && window.localStorage.getItem(legacyAcademicProfileOwnerStorageKey(userProfile))
      === academicProfileDataId;

  useEffect(() => {
    if (previousRequestedSectionRef.current === requestedSection) return;
    previousRequestedSectionRef.current = requestedSection;
    if (["paper", "coach", "results"].includes(requestedSection)) setSection(requestedSection);
    else if (!requestedSection) setSection("overview");
  }, [requestedSection]);

  useEffect(() => {
    if (!subjectName && names.length) {
      setSubjectName(names[0]);
      setScopeText(getExamPaperScopePrefill([names[0]], subjects, schedule));
    }
  }, [names, schedule, subjectName, subjects]);

  useEffect(() => {
    const previousSuggestion = previousSuggestedScopeRef.current;
    previousSuggestedScopeRef.current = suggestedScope;
    setScopeText((current) => current === previousSuggestion ? suggestedScope : current);
  }, [suggestedScope]);

  useEffect(() => {
    if (!requestedSubject) {
      appliedSubjectPrefillRef.current = "";
      return;
    }
    if (!subjectPrefill || appliedSubjectPrefillRef.current === subjectPrefillKey
      || activeAttempt || isPreparing || isStarting) return;
    appliedSubjectPrefillRef.current = subjectPrefillKey;
    setSubjectName(subjectPrefill.subjectName);
    setScopeText(subjectPrefill.scopeText);
    setPreparedExam(null);
  }, [activeAttempt, isPreparing, isStarting, requestedSubject, subjectPrefill, subjectPrefillKey]);

  useEffect(() => {
    if (requestedSection !== "attend") {
      requestedAttendHandledRef.current = false;
    } else if (canOpenAttendSetup && requestedAttendHandledRef.current !== subjectPrefillKey) {
      requestedAttendHandledRef.current = subjectPrefillKey;
      setSection("attend");
    }

    if (!canOpenAttendSetup && section === "attend" && !activeAttempt) {
      setSection("overview");
    }
  }, [activeAttempt, canOpenAttendSetup, requestedSection, section, subjectPrefillKey]);

  const loadResults = useCallback(async () => {
    try {
      const payload = await api.get("/api/exam-results");
      setResults(unwrapList(payload, ["results", "attempts"]));
    } catch {
      setResults([]);
    }
  }, []);

  const loadPapers = useCallback(async () => {
    const requestId = ++paperHistoryRequestRef.current;
    setPaperHistoryStatus("loading");
    try {
      const payload = await api.get("/api/question-papers", {
        academicProfileId: academicProfileDataId,
        timeoutMs: 45000,
      });
      if (!Array.isArray(payload?.papers)) throw new Error("Invalid question paper history response.");
      if (requestId !== paperHistoryRequestRef.current) return;
      setPapers(payload.papers);
      setPaperHistoryStatus("ready");
    } catch {
      if (requestId === paperHistoryRequestRef.current) setPaperHistoryStatus("error");
    }
  }, [academicProfileDataId]);

  const loadExamStartLimit = useCallback(async () => {
    try {
      const payload = await api.get("/api/exams/start-limit");
      setExamStartLimit(normalizeExamStartLimit(payload));
    } catch {
      // Keep the last server-confirmed allowance when a refresh fails.
    }
  }, []);

  useEffect(() => {
    if (continuationOnly) return;
    loadResults();
    loadPapers();
    loadExamStartLimit();
  }, [continuationOnly, loadExamStartLimit, loadPapers, loadResults]);

  useEffect(() => {
    const attemptId = persistedActiveAttemptId
      || readStoredActiveExamAttemptId(window.localStorage, academicProfileDataId);
    if (!attemptId) {
      setAttemptRecoveryPending(false);
      return;
    }
    if (activeAttempt && getId(activeAttempt) === attemptId) {
      setAttemptRecoveryPending(false);
      return;
    }
    setAttemptRecoveryPending(true);
    api.get("/api/exam-attempts/" + attemptId)
      .then((payload) => {
        const attempt = normalizeAttempt(unwrapOne(payload, ["attempt"]));
        if (attempt.status === "in_progress") {
          setActiveAttempt(attempt);
          onActiveAttemptChange?.(attempt.id);
        } else {
          clearStoredActiveExamAttemptId(window.localStorage, academicProfileDataId);
          onActiveAttemptChange?.("");
          setSection("results");
          if (!continuationOnly) loadResults();
        }
      })
      .catch(() => {
        clearStoredActiveExamAttemptId(window.localStorage, academicProfileDataId);
        onActiveAttemptChange?.("");
      })
      .finally(() => setAttemptRecoveryPending(false));
  }, [
    activeAttempt,
    academicProfileDataId,
    continuationOnly,
    loadResults,
    onActiveAttemptChange,
    persistedActiveAttemptId,
  ]);

  const prepareExam = async () => {
    if (preparingRef.current) return;
    if (examStartLimit?.reached) {
      toast.info("You have used both exam starts in the current 24-hour window.");
      return;
    }
    if (!isOnlineExamEligible) {
      toast.error(`Complete at least ${EXAM_ELIGIBILITY_THRESHOLD}% of your planner before attending an exam. Current readiness: ${readinessPercent}%.`);
      return;
    }
    if (!subjectName) {
      toast.error("Add and select a subject before preparing an exam.");
      return;
    }
    if (hasInsufficientCredits(AI_FEATURES.SECURE_EXAM)) {
      toast.info(getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" }));
      return;
    }

    preparingRef.current = true;
    setPreparedExam(null);
    setIsPreparing(true);
    try {
      const payload = await api.post("/api/exams/generate", {
        subjectName,
        scopeText,
        difficulty,
        ...academicProfilePayload({ ...userProfile, academicLevel, academicTrack }),
      }, {
        timeoutMs: 240000,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
      });
      setPreparedExam(unwrapOne(payload, ["exam"]));
      toast.success("Your secure 40-question exam is ready.");
    } catch (error) {
      const limitState = examStartLimitFromError(error);
      if (limitState) setExamStartLimit(limitState);
      const message = error?.name === "AbortError"
        ? "Exam generation took longer than four minutes. Please try again."
        : getAiRequestErrorMessage(error, "Could not prepare the exam.");
      toast.error(message);
    } finally {
      preparingRef.current = false;
      setIsPreparing(false);
    }
  };

  const startExam = async () => {
    if (examStartLimit?.reached) {
      toast.info("You have used both exam starts in the current 24-hour window.");
      return;
    }
    if (!isOnlineExamEligible) {
      toast.error(`Attend Exam unlocks at ${EXAM_ELIGIBILITY_THRESHOLD}% planner completion. Current readiness: ${readinessPercent}%.`);
      return;
    }
    const examId = getId(preparedExam);
    if (!examId) return;
    setIsStarting(true);
    let enteredForStart = false;
    try {
      if (!document.fullscreenElement) {
        if (typeof document.documentElement.requestFullscreen !== "function") {
          throw new Error("Fullscreen is not supported by this browser.");
        }
        await document.documentElement.requestFullscreen();
        enteredForStart = true;
      }
      const payload = await api.post("/api/exams/" + examId + "/start", {});
      const attempt = normalizeAttempt(unwrapOne(payload, ["attempt"]));
      storeActiveExamAttemptId(window.localStorage, academicProfileDataId, attempt.id);
      setActiveAttempt(attempt);
      onActiveAttemptChange?.(attempt.id);
      loadExamStartLimit();
    } catch (error) {
      if (enteredForStart && document.fullscreenElement) {
        await document.exitFullscreen().catch(() => undefined);
      }
      const limitState = examStartLimitFromError(error);
      if (limitState) setExamStartLimit(limitState);
      toast.error(error instanceof Error ? error.message : "Could not start the exam.");
    } finally {
      setIsStarting(false);
    }
  };

  const finishExam = useCallback(() => {
    setActiveAttempt(null);
    onActiveAttemptChange?.("");
    setPreparedExam(null);
    if (!continuationOnly) {
      setSection("results");
      loadResults();
      loadExamStartLimit();
    }
  }, [continuationOnly, loadExamStartLimit, loadResults, onActiveAttemptChange]);

  const handlePaperLoaded = (paper) => {
    const minutes = Number(paper?.recommendedTimeMinutes || paper?.durationMinutes || 60);
    setPaperMinutes(minutes);
  };

  if (activeAttempt) {
    return <ExamRunner academicProfileDataId={academicProfileDataId} initialAttempt={activeAttempt} onFinished={finishExam} userProfile={userProfile} />;
  }

  if (continuationOnly) {
    return (
      <section className="card loading-card route-loading-card" role="status" aria-live="polite">
        <span className="section-tag">Secure exam</span>
        <h2>{attemptRecoveryPending ? "Restoring the active attempt..." : "Parent Corner access required"}</h2>
        <p className="card-subtext">
          {attemptRecoveryPending
            ? "Checking the server-authorized exam session without interrupting its timer."
            : "This saved attempt is no longer active. Return to Parent Corner to use Exam again."}
        </p>
      </section>
    );
  }

  const pendingResults = results.filter(isResultLocked).length;
  const releasedResults = results.length - pendingResults;
  const overviewBackControl = section !== "overview" ? (
    <button
      aria-label="Back to Exam overview"
      className="exam-overview-back"
      onClick={() => { setSection("overview"); backToExam(); }}
      title="Back to Exam overview"
      type="button"
    >
      <ChevronLeft aria-hidden="true" size={18} />
    </button>
  ) : null;

  return (
    <section className="page-stack exam-page">
      <header className="exam-page__header">
        <div className="exam-page__title">
          <h2>{section === "results" ? "Released and pending exams" : section === "coach" ? "Answer coach" : "Exam workspace"}</h2>
          {section === "coach" && <AnswerCoachInfo />}
        </div>
        <div className="exam-page__header-actions">
          {section !== "overview" && overviewBackControl}
          {section === "paper" && (
            <button className="exam-about-btn" onClick={() => openExamSection("coach")} type="button">Answer coach</button>
          )}
          {section === "coach" && (
            <button className="exam-about-btn" onClick={() => openExamSection("paper")} type="button">Question papers</button>
          )}
          {section === "results" && (
            <button
              aria-label="Refresh results"
              className="exam-icon-btn"
              onClick={loadResults}
              title="Refresh results"
              type="button"
            >
              <RefreshCcw size={16} />
            </button>
          )}
          <button className="exam-about-btn" onClick={() => navigate("/exam/about")} title="How the Exam workspace works" type="button"><Info size={16} /><span>About</span></button>
        </div>
      </header>

      {section !== "results" && section !== "coach" && (
        <div className="exam-eligibility-row">
          <section className={`exam-eligibility-banner ${isOnlineExamEligible ? "is-eligible" : "is-locked"}`} aria-live="polite">
            <div className="exam-eligibility-icon" aria-hidden="true">
              {isOnlineExamEligible ? <CheckCircle2 size={20} /> : <ShieldAlert size={20} />}
            </div>
            <div className="exam-eligibility-copy">
              <strong>{isOnlineExamEligible ? "Attend Exam is unlocked" : `${readinessPercent}% planner completion`}</strong>
              <p>
                {isOnlineExamEligible
                  ? "You are now eligible to attend the exam."
                  : tasksToExamEligibility > 0
                    ? `Complete ${tasksToExamEligibility} more planner task${tasksToExamEligibility === 1 ? "" : "s"} to reach the ${EXAM_ELIGIBILITY_THRESHOLD}% requirement.`
                    : `Complete at least ${EXAM_ELIGIBILITY_THRESHOLD}% of your scheduled planner tasks to unlock Attend Exam.`}
              </p>
            </div>
            <div className="exam-eligibility-progress">
              <progress aria-label={`${readinessPercent}% complete`} max={100} value={readinessPercent}>{readinessPercent}%</progress>
              <strong>{readinessPercent}% <small>/ {EXAM_ELIGIBILITY_THRESHOLD}%</small></strong>
            </div>
          </section>
        </div>
      )}


      {section === "overview" && (
        <nav aria-label="Exam destinations" className="exam-feature-grid">
          <button
            aria-label={isOnlineExamEligible ? "Open Attend Exam" : `Attend Exam is locked until planner completion reaches ${EXAM_ELIGIBILITY_THRESHOLD}%`}
            className={`exam-feature-card is-attend${isOnlineExamEligible ? "" : " is-locked"}`}
            disabled={!isOnlineExamEligible}
            onClick={() => openExamSection("attend")}
            title={!isOnlineExamEligible ? `Complete ${EXAM_ELIGIBILITY_THRESHOLD}% of your planner to unlock Attend Exam` : undefined}
            type="button"
          >
            <span aria-hidden="true" className="exam-feature-card__icon"><ListChecks size={23} strokeWidth={1.9} /></span>
            <span className="exam-feature-card__copy">
              <strong>Attend Exam</strong>
              <span>{isOnlineExamEligible ? "Fullscreen MCQ exam with autosave, warnings, and server-side grading." : `Locked until your planner reaches ${EXAM_ELIGIBILITY_THRESHOLD}% completion. You are currently at ${readinessPercent}%.`}</span>
            </span>
            <span className="exam-feature-card__footer">
              <span>{isOnlineExamEligible ? "Start setup" : "Planner progress required"}</span>
              {isOnlineExamEligible && <ChevronRight aria-hidden="true" size={18} />}
            </span>
          </button>
          <button
            aria-label="Open Generate Question Paper"
            className="exam-feature-card is-paper"
            onClick={() => openExamSection("paper")}
            type="button"
          >
            <span aria-hidden="true" className="exam-feature-card__icon"><FilePlus2 size={23} strokeWidth={1.9} /></span>
            <span className="exam-feature-card__copy">
              <strong>Generate Question Paper</strong>
              <span>Build a precise mark split, coding emphasis, answer key, and exportable PDF.</span>
            </span>
            <span className="exam-feature-card__footer"><span>Design paper</span><ChevronRight aria-hidden="true" size={18} /></span>
          </button>
          <button
            aria-label="Open View Results"
            className="exam-feature-card is-results"
            onClick={() => openExamSection("results")}
            type="button"
          >
            <span aria-hidden="true" className="exam-feature-card__icon"><Trophy size={23} strokeWidth={1.9} /></span>
            <span className="exam-feature-card__copy">
              <strong>View Results</strong>
              <span>{pendingResults} pending and {releasedResults} released result{releasedResults === 1 ? "" : "s"}.</span>
            </span>
            <span className="exam-feature-card__footer"><span>Open results</span><ChevronRight aria-hidden="true" size={18} /></span>
          </button>
        </nav>
      )}

      {section === "attend" && (
        <div className="exam-attend-layout">
          <section className="card exam-attend-form">
            <div className="exam-section-title"><div><h2>Prepare a secure online exam</h2></div><div className="exam-heading-icon"><GraduationCap size={21} /></div></div>
            <div className="exam-form-grid">
              <label className="field-stack">
                Subject
                <select disabled={isPreparing} onChange={(event) => {
                  const nextSubject = event.target.value;
                  setSubjectName(nextSubject);
                  setScopeText(getExamPaperScopePrefill(nextSubject ? [nextSubject] : [], subjects, schedule));
                }} value={subjectName}>
                  <option value="">Choose subject</option>
                  {names.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="field-stack">
                Difficulty
                <select disabled={isPreparing} onChange={(event) => setDifficulty(event.target.value)} value={difficulty}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </label>
              <label className="field-stack exam-field-wide">
                Topic or chapter focus (optional)
                <textarea disabled={isPreparing} onChange={(event) => setScopeText(event.target.value)} placeholder="Leave blank for broad subject coverage" rows={3} value={scopeText} />
              </label>
            </div>
            {examStartLimit && (
              <div className={"exam-start-limit " + (examStartLimit.reached ? "is-reached" : "is-available")}>
                <div className="exam-start-limit__icon">
                  {examStartLimit.reached ? <ShieldAlert size={19} /> : <Clock3 size={19} />}
                </div>
                <div className="exam-start-limit__copy">
                  <span>Rolling 24-hour exam limit</span>
                  <strong>
                    {examStartLimit.reached
                      ? "Two-exam limit reached"
                      : examStartLimit.remaining + " exam start" + (examStartLimit.remaining === 1 ? "" : "s") + " available"}
                  </strong>
                  <p>
                    {examStartLimit.reached
                      ? examStartLimit.resetAt
                        ? <>Next start unlocks in <Countdown onReachZero={loadExamStartLimit} until={examStartLimit.resetAt} /> ({formatDate(examStartLimit.resetAt)}).</>
                        : "The next start unlocks when your rolling 24-hour window resets."
                      : "You can start at most " + examStartLimit.limit + " exams in any rolling " + examStartLimit.windowHours + "-hour period."}
                  </p>
                </div>
                <b className="exam-start-limit__count">{examStartLimit.attemptsUsed} / {examStartLimit.limit} used</b>
              </div>
            )}
            <div className="exam-rule-strip"><span><Clock3 size={15} /> 60 minutes</span><span><ListChecks size={15} /> 40 MCQs</span><span><ShieldAlert size={15} /> 3 warnings allowed</span></div>
            <button
              className="exam-primary-btn"
              disabled={!isOnlineExamEligible || isPreparing || !subjectName || examStartLimit?.reached || hasInsufficientCredits(AI_FEATURES.SECURE_EXAM)}
              onClick={prepareExam}
              title={examStartLimit?.reached ? "Two exams have already been started in the current 24-hour window." : undefined}
              type="button"
            >
              {isPreparing
                ? <><LoaderCircle className="spin" size={17} /> Generating 4 secure batches...</>
                : examStartLimit?.reached
                  ? <><Clock3 size={17} /> Exam limit reached</>
                  : <><Sparkles size={17} /> Prepare exam</>}
              <AiCreditCost feature={AI_FEATURES.SECURE_EXAM} />
            </button>

            {preparedExam && (
              <div className="exam-prepared-card">
                <div className="exam-ready-mark"><CheckCircle2 size={22} /></div>
                <div><span>Exam ready</span><strong>{preparedExam.title}</strong><p>{preparedExam.questionCount || 40} questions | {preparedExam.durationMinutes || 60} minutes | {preparedExam.difficulty}</p></div>
                <button className="exam-primary-btn" disabled={!isOnlineExamEligible || isStarting || examStartLimit?.reached} onClick={startExam} type="button">{isStarting ? "Starting..." : examStartLimit?.reached ? "Exam limit reached" : <><Expand size={16} /> Enter fullscreen exam</>}</button>
              </div>
            )}
          </section>

          <aside className="card exam-integrity-card">
            <div className="exam-integrity-heading">
              <ShieldAlert size={25} />
              <h3>Stay inside the exam</h3>
            </div>
            <ol><li>Fullscreen is required throughout the attempt.</li><li>Tab changes and fullscreen exits count as violations.</li><li>The first three violations show warnings.</li><li>The fourth violation submits automatically.</li><li>The timer continues after refresh or connection loss.</li></ol>
          </aside>
        </div>
      )}

      {section === "paper" && (
        <>
          <PaperBuilder
            allowSharing={!youngKidsMode}
            key={academicProfileDataId || userProfile?.id || "default-profile"}
            academicProfileDataId={academicProfileDataId}
            academicLevel={academicLevel}
            academicTrack={academicTrack}
            onGenerated={(paper) => {
              handlePaperLoaded(paper);
              setRecentPaper(paper);
              setPapers((current) => [paper, ...current.filter((saved) => getId(saved) !== getId(paper))]);
              loadPapers();
            }}
            recentPaper={recentPaper}
            subjects={subjects}
            schedule={schedule}
            userProfile={userProfile}
          />
          <PaperHistory
            key={academicProfileDataId}
            allowSharing={!youngKidsMode}
            academicProfileDataId={academicProfileDataId}
            onPaperDeleted={(id) => {
              setPapers((current) => current.filter((paper) => getId(paper) !== id));
              setRecentPaper((current) => getId(current) === id ? null : current);
            }}
            onPaperLoaded={handlePaperLoaded}
            onRefresh={loadPapers}
            papers={papers}
            status={paperHistoryStatus}
          />
        </>
      )}

      {section === "results" && <ResultsPanel onAddRevisionTask={onAddRevisionTask} onRefresh={loadResults} results={results} schedule={schedule} userProfile={userProfile} />}

      {section === "coach" && <AnswerCoachPanel key={academicProfileDataId || userProfile?.id || "default-profile"} onAddRevisionTask={onAddRevisionTask} papers={papers} />}

      {section === "paper" && papers.length > 0 && (
        <OfflineExamTimer
          academicProfileDataId={academicProfileDataId}
          migrateLegacy={mayMigrateLegacyState}
          paperMinutes={paperMinutes}
        />
      )}

      {isPreparing && <ExamPreparationNotice subjectName={subjectName} />}
    </section>
  );
}

export default ExamPage;
