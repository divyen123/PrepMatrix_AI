import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspaceBack } from "../hooks/useWorkspaceHistory";
import {
  useBeforeUnload,
  useBlocker,
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams,
} from "react-router-dom";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { toast } from "../utils/toast";
import { ArrowRight, ChevronLeft, Download, Search, Trash2, Check, X, Swords, Flag, ListChecks } from "lucide-react";
import api from "../utils/apiClient";
import QuizBattlesPanel from "../components/quiz-battles/QuizBattlesPanel";
import QuizExitDialog from "../components/QuizExitDialog";
import LatticeLoader from "../components/LatticeLoader";
import {
  AI_FEATURES,
  createAiIdempotencyKey,
  getAiRequestErrorMessage,
  useAiQuota,
} from "../utils/aiQuota";
import { AiCreditCost } from "../components/AiQuotaProvider";
import {
  academicProfilePayload,
  buildLearnerAcademicContext,
} from "../utils/academicProfile";
import { getAcademicProfileExamples } from "../utils/academicProfileExamples";
import { getSubjectQuizEligibility, QUIZ_ELIGIBILITY_THRESHOLD } from "../utils/plannerMetrics";
import { getRankedQuizSubjects } from "../utils/quizSubjectOptions";
import { getQuizSubjectContent, syncQuizSubjectTopic } from "../utils/quizSubjectContent";
import { getLearnerRoutePolicy } from "../utils/learnerRouting";
import { quizBattleInviteCodeFromHash } from "../utils/quizBattleUi";
import { resolveQuizPageView } from "../utils/quizPageView";
import { isEditableShortcutTarget } from "../utils/appKeyboardShortcuts";
import useSoloQuizHistory from "../hooks/useSoloQuizHistory";
import "./QuizPage.css";
import {
  QUIZ_SESSION_STATUSES,
  clearQuizSession,
  createQuizSession,
  getQuizSessionEntry,
  quizSessionAnsweredCount,
  readQuizSession,
  writeQuizSession,
} from "../utils/quizSession";

const QUIZ_HISTORY_PER_PAGE = 6;

function rankSearchMatch(fields, query) {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) return 0;

  return fields.reduce((best, field) => {
    const value = String(field || "").toLowerCase();
    if (!value.includes(cleanQuery)) return best;
    if (value === cleanQuery) return Math.max(best, 4);
    if (value.startsWith(cleanQuery)) return Math.max(best, 3);
    return Math.max(best, 2);
  }, 0);
}

function QuizPage({ academicProfileDataId = "", academicLevel, academicTrack, userProfile, subjects = [], schedule = [], completed = [] }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const resumeRequest = useRef(navigationType === "PUSH" ? location.state?.resumeQuizId : null);
  const navigate = useNavigate();
  const backToQuiz = useWorkspaceBack("/quiz?tab=hub");
  const { hasInsufficientCredits } = useAiQuota();
  const [topic, setTopic] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [questionLimit, setQuestionLimit] = useState(5);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [saveError, setSaveError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quizMeta, setQuizMeta] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [pendingDeleteAttemptId, setPendingDeleteAttemptId] = useState(null);
  const [deletingAttemptId, setDeletingAttemptId] = useState(null);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [soloView, setSoloView] = useState("create");
  const [quizSession, setQuizSession] = useState(() => readQuizSession(window.localStorage, academicProfileDataId));
  const [deferredQuizSession, setDeferredQuizSession] = useState(null);
  const [focusedQuestionIndex, setFocusedQuestionIndex] = useState(0);
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState({});
  const [multiplayerAttempt, setMultiplayerAttempt] = useState(null);
  const [exitActionBusy, setExitActionBusy] = useState(false);
  const [exitActionError, setExitActionError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSubject = searchParams.get("subject")?.trim() || "";
  const [pendingInviteCode, setPendingInviteCode] = useState(
    () => searchParams.get("join") || quizBattleInviteCodeFromHash(window.location.hash),
  );
  const hasInitializedSubject = useRef(false);
  const subjectsRef = useRef(subjects);
  const topicPrefillRef = useRef({ subjectName: "", prefill: "" });
  const quizSessionRef = useRef(null);
  const isYoungKidsLearner = getLearnerRoutePolicy({
    ...userProfile,
    academicLevel,
    academicTrack,
  }).isYoungKidsLearner;
  const quizView = resolveQuizPageView({
    isYoungKidsLearner,
    tab: searchParams.get("tab"),
    hasBattleInvite: Boolean(searchParams.get("join") || quizBattleInviteCodeFromHash(location.hash)),
    hasBattleId: Boolean(searchParams.get("battle")),
    hasSubject: Boolean(requestedSubject),
    hasQuizSession: Boolean(quizSession),
    hasDeferredQuizSession: Boolean(deferredQuizSession),
    hasQuestions: questions.length > 0 && !result,
  });
  const battleTabActive = quizView === "battles";
  const quizHubActive = quizView === "hub";
  const soloHistoryActive = quizView === "solo" && soloView === "history";
  const { attempts, setAttempts, isHistoryLoading, historyError, reloadHistory } = useSoloQuizHistory({
    academicProfileDataId,
    enabled: soloHistoryActive,
  });
  const [battleHomeActive, setBattleHomeActive] = useState(false);
  const updateQuizRoute = (mode, battleId = "") => {
    if (mode === "hub") {
      backToQuiz();
      return;
    }
    setSoloView("create");
    const next = new URLSearchParams(searchParams);
    if (mode === "battles") next.set("tab", "battles");
    else next.set("tab", mode === "hub" ? "hub" : "solo");
    if (battleId) next.set("battle", battleId);
    else next.delete("battle");
    if (mode !== "battles") {
      next.delete("join");
      setPendingInviteCode("");
    }
    if (quizView === "hub") {
      void (async () => {
        if (location.search !== "?tab=hub") await navigate("/quiz?tab=hub", { replace: true });
        await navigate({ pathname: "/quiz", search: `?${next}` }, {
          state: { workspaceParent: "/quiz?tab=hub" },
        });
      })();
      return;
    }
    setSearchParams(next, {
      replace: true,
      state: { ...location.state, workspaceParent: "/quiz?tab=hub" },
    });
  };

  useEffect(() => {
    const inviteCode = searchParams.get("join") || quizBattleInviteCodeFromHash(location.hash);
    if (!inviteCode) return;
    setPendingInviteCode(inviteCode);
    const next = new URLSearchParams(searchParams);
    next.set("tab", "battles");
    next.delete("join");
    navigate({
      pathname: location.pathname,
      search: next.toString() ? `?${next.toString()}` : "",
      hash: "",
    }, { replace: true });
  }, [location.hash, location.pathname, navigate, searchParams]);

  useEffect(() => {
    subjectsRef.current = subjects;
  }, [subjects]);

  useEffect(() => {
    hasInitializedSubject.current = false;
    setSoloView("create");
    const stored = readQuizSession(window.localStorage, academicProfileDataId);
    const resume = stored && stored.sessionId === resumeRequest.current && !requestedSubject;
    const status = resume ? QUIZ_SESSION_STATUSES.ACTIVE : QUIZ_SESSION_STATUSES.PAUSED;
    const savedSession = stored && (stored.status === status ? stored
      : writeQuizSession(window.localStorage, academicProfileDataId, { ...stored, status })
        || { ...stored, status: QUIZ_SESSION_STATUSES.PAUSED });

    const entry = getQuizSessionEntry(requestedSubject, savedSession);
    const restoredSession = entry.session;
    const initialSubjectName = restoredSession?.subjectName || entry.subjectName;
    const initialPrefill = getQuizSubjectContent(subjectsRef.current, initialSubjectName).topicText;
    topicPrefillRef.current = { subjectName: initialSubjectName, prefill: initialPrefill };
    quizSessionRef.current = restoredSession;
    setQuizSession(restoredSession);
    setDeferredQuizSession(entry.deferredSession);
    setResult(null);
    setFlaggedQuestionIds({});
    setFocusedQuestionIndex(0);

    if (restoredSession) {
      hasInitializedSubject.current = true;
      setTopic(restoredSession.topic);
      setSubjectName(restoredSession.subjectName);
      setSearchQuery(restoredSession.subjectName);
      setQuestionLimit(restoredSession.questionLimit);
      setQuestions(restoredSession.questions);
      setAnswers(restoredSession.answers);
      setQuizMeta(restoredSession.quizMeta);
      return;
    }

    hasInitializedSubject.current = Boolean(entry.subjectName);
    setTopic(initialPrefill);
    setSubjectName(entry.subjectName);
    setSearchQuery(entry.subjectName);
    setQuestionLimit(5);
    setQuestions([]);
    setAnswers({});
    setQuizMeta(null);
  }, [academicProfileDataId, requestedSubject]);

  useEffect(() => {
    if (hasInitializedSubject.current) return;

    const initialSubject = searchParams.get("subject")?.trim() || subjects[0]?.name?.trim() || "";
    if (!initialSubject) return;

    hasInitializedSubject.current = true;
    setSubjectName(initialSubject);
    setSearchQuery(initialSubject);
  }, [academicProfileDataId, searchParams, subjects]);

  const filteredSubjects = getRankedQuizSubjects(subjects, searchQuery);



  const selectedSubject = subjectName.trim() || "General study";
  const quizEligibility = getSubjectQuizEligibility(selectedSubject, schedule, completed);
  const quizEligibilityMessage = quizEligibility.isEligible
    ? `${selectedSubject} is ${quizEligibility.completionRate}% complete. Quiz unlocked.`
    : quizEligibility.totalTasks === 0
      ? `Schedule ${selectedSubject} and complete at least ${QUIZ_ELIGIBILITY_THRESHOLD}% to unlock its quiz.`
      : `${quizEligibility.completedTasks}/${quizEligibility.totalTasks} scheduled tasks complete. Complete ${quizEligibility.tasksToEligibility} more scheduled ${quizEligibility.tasksToEligibility === 1 ? "task" : "tasks"} to reach ${QUIZ_ELIGIBILITY_THRESHOLD}%.`;
  const cleanTopic = topic.trim();
  const subjectContent = getQuizSubjectContent(subjects, subjectName);
  const learnerContext = buildLearnerAcademicContext({
    ...userProfile,
    academicLevel,
    academicTrack,
  });
  const curriculumExamples = getAcademicProfileExamples(learnerContext);
  const hasUnfinishedSoloQuiz = Boolean(
    quizSession
    && questions.length > 0
    && !result,
  );
  const soloQuizPaused = hasUnfinishedSoloQuiz
    && quizSession.status === QUIZ_SESSION_STATUSES.PAUSED;
  const soloQuizActive = hasUnfinishedSoloQuiz
    && quizSession.status === QUIZ_SESSION_STATUSES.ACTIVE;
  const multiplayerQuizActive = Boolean(multiplayerAttempt?.active);

  useEffect(() => {
    if (!soloQuizActive || quizView !== "solo" || quizSession.sessionId !== resumeRequest.current) return;
    const frame = window.requestAnimationFrame(() => {
      const next = questions.findIndex(q => answers[q.id] === undefined);
      const target = document.querySelector(next < 0 ? "[data-quiz-submit]" : `[data-quiz-question-index="${next}"]`);
      if (!target) return;
      resumeRequest.current = null;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [answers, questions, quizSession, quizView, soloQuizActive]);

  useEffect(() => {
    const previous = topicPrefillRef.current;
    const prefill = subjectContent.topicText;
    topicPrefillRef.current = { subjectName, prefill };
    if (hasUnfinishedSoloQuiz || quizSessionRef.current || isGenerating) return;

    setTopic((currentTopic) => syncQuizSubjectTopic({
      currentTopic,
      previousSubjectName: previous.subjectName,
      previousPrefill: previous.prefill,
      subjectName,
      prefill,
    }));
  }, [academicProfileDataId, hasUnfinishedSoloQuiz, isGenerating, requestedSubject, subjectContent.topicText, subjectName]);

  const persistCurrentQuizSession = useCallback((status) => {
    if (questions.length === 0 || result) return null;
    const current = quizSessionRef.current || createQuizSession({
      answers,
      questions,
      quizMeta,
      status,
      subjectName: quizMeta?.subjectName || selectedSubject,
      topic: quizMeta?.topic || cleanTopic,
    });
    if (!current) return null;

    const persisted = writeQuizSession(window.localStorage, academicProfileDataId, {
      ...current,
      answers,
      questions,
      quizMeta,
      status,
      subjectName: quizMeta?.subjectName || current.subjectName || selectedSubject,
      topic: quizMeta?.topic || current.topic || cleanTopic,
    });
    if (!persisted) return null;
    quizSessionRef.current = persisted;
    setQuizSession(persisted);
    return persisted;
  }, [
    academicProfileDataId,
    answers,
    cleanTopic,
    questions,
    quizMeta,
    result,
    selectedSubject,
  ]);

  useEffect(() => {
    const current = quizSessionRef.current;
    // Viewing the hub should not make a paused quiz the latest dashboard activity.
    if (current?.status !== QUIZ_SESSION_STATUSES.ACTIVE || questions.length === 0 || result) return;
    const persisted = writeQuizSession(window.localStorage, academicProfileDataId, {
      ...current,
      answers,
      questions,
      quizMeta,
      subjectName: quizMeta?.subjectName || current.subjectName || selectedSubject,
      topic: quizMeta?.topic || current.topic || cleanTopic,
    });
    if (persisted) quizSessionRef.current = persisted;
  }, [
    academicProfileDataId,
    answers,
    cleanTopic,
    questions,
    quizMeta,
    result,
    selectedSubject,
  ]);

  const handleMultiplayerAttemptChange = useCallback((nextAttempt) => {
    setMultiplayerAttempt(nextAttempt?.active ? nextAttempt : null);
  }, []);

  const shouldBlockQuizNavigation = useCallback(({ currentLocation, nextLocation }) => {
    const destinationChanged = currentLocation.pathname !== nextLocation.pathname
      || currentLocation.search !== nextLocation.search
      || currentLocation.hash !== nextLocation.hash;
    return destinationChanged && (soloQuizActive || multiplayerQuizActive);
  }, [multiplayerQuizActive, soloQuizActive]);
  const navigationBlocker = useBlocker(shouldBlockQuizNavigation);

  useBeforeUnload(useCallback((event) => {
    if (!soloQuizActive && !multiplayerQuizActive) return;
    event.preventDefault();
    event.returnValue = "";
  }, [multiplayerQuizActive, soloQuizActive]));

  useEffect(() => {
    if (navigationBlocker.state !== "blocked") {
      setExitActionBusy(false);
      setExitActionError("");
    }
  }, [navigationBlocker.state]);

  const filteredAttempts = historySearchQuery.trim()
    ? attempts
      .map((attempt, index) => ({
        attempt,
        index,
        rank: rankSearchMatch(
          [attempt.topic, attempt.subjectName, attempt.score, attempt.total, attempt.status],
          historySearchQuery
        ),
      }))
      .filter((item) => item.rank > 0)
      .sort((a, b) => b.rank - a.rank || a.index - b.index)
      .map((item) => item.attempt)
    : attempts;

  const historyTotalPages = Math.max(1, Math.ceil(filteredAttempts.length / QUIZ_HISTORY_PER_PAGE));
  const historyStart = (historyPage - 1) * QUIZ_HISTORY_PER_PAGE;
  const paginatedAttempts = filteredAttempts.slice(historyStart, historyStart + QUIZ_HISTORY_PER_PAGE);

  useEffect(() => {
    setHistoryPage((current) => Math.min(current, historyTotalPages));
  }, [historyTotalPages]);

  useEffect(() => {
    setHistoryPage(1);
  }, [historySearchQuery]);

  const downloadQuizPDF = async () => {
    const element = document.getElementById("quiz-export-container");
    if (!element) return;

    try {
      const canvas = await html2canvas(element, {
        backgroundColor: "#0d151c",
        scale: 2
      });
      const imageData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const imageWidth = 190;
      const imageHeight = (canvas.height * imageWidth) / canvas.width;

      pdf.addImage(imageData, "PNG", 10, 10, imageWidth, imageHeight);
      pdf.save(`Quiz_${cleanTopic.replace(/\s+/g, "_")}.pdf`);
      toast.success("Quiz PDF exported.");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export PDF.");
    }
  };

  const exportOldQuizPDF = async (attempt) => {
    if (!attempt.questions || attempt.questions.length === 0) {
      toast.info("Questions were not saved for this older attempt.");
      return;
    }

    const tempContainer = document.createElement("div");
    tempContainer.style.position = "absolute";
    tempContainer.style.left = "-9999px";
    tempContainer.style.width = "800px";
    tempContainer.style.padding = "24px";
    tempContainer.style.backgroundColor = "#0d151c";
    tempContainer.style.color = "#f8fafc";
    tempContainer.style.fontFamily = "sans-serif";

    tempContainer.innerHTML = `
      <div style="margin-bottom: 24px; border-bottom: 2px solid rgba(255, 255, 255, 0.1); padding-bottom: 12px;">
        <span style="font-size: 0.75rem; text-transform: uppercase; color: #38bdf8; font-weight: bold;">Quiz History Export</span>
        <h2 style="margin: 6px 0 2px; font-size: 1.5rem;">${attempt.topic}</h2>
        <p style="margin: 0; font-size: 0.85rem; color: #94a3b8;">Subject: ${attempt.subjectName} | ${attempt.status === "aborted" ? "Status: Aborted" : `Score: ${attempt.score}/${attempt.total}`}</p>
      </div>
      <div id="temp-questions-list"></div>
    `;

    const listContainer = tempContainer.querySelector("#temp-questions-list");

    attempt.questions.forEach((q, idx) => {
      const selectedOpt = attempt.answers[q.id];
      const isCorrect = q.answerIndex === selectedOpt;

      const questionBlock = document.createElement("div");
      questionBlock.style.marginBottom = "20px";
      questionBlock.style.padding = "14px";
      questionBlock.style.backgroundColor = "rgba(255, 255, 255, 0.03)";
      questionBlock.style.borderRadius = "12px";
      questionBlock.style.border = "1px solid rgba(255, 255, 255, 0.05)";

      let optionsHtml = "";
      q.options.forEach((opt, optIdx) => {
        let optStyle = "padding: 8px 12px; margin: 4px 0; border-radius: 6px; font-size: 0.9rem; border: 1px solid rgba(255, 255, 255, 0.05);";
        if (optIdx === q.answerIndex) {
          optStyle += " background-color: rgba(34, 197, 94, 0.15); border-color: rgba(34, 197, 94, 0.3); color: #4ade80;";
        } else if (optIdx === selectedOpt && !isCorrect) {
          optStyle += " background-color: rgba(239, 68, 68, 0.15); border-color: rgba(239, 68, 68, 0.3); color: #f87171;";
        }

        optionsHtml += `
          <div style="${optStyle}">
            ${opt} ${optIdx === q.answerIndex ? "✓" : (optIdx === selectedOpt ? "✕" : "")}
          </div>
        `;
      });

      questionBlock.innerHTML = `
        <h4 style="margin: 0 0 10px; font-size: 1rem;">${idx + 1}. ${q.question}</h4>
        <div>${optionsHtml}</div>
        <div style="margin-top: 8px; font-size: 0.85rem; color: #94a3b8;">
          <p style="margin: 0;"><strong>Explanation:</strong> ${q.explanation}</p>
        </div>
      `;

      listContainer.appendChild(questionBlock);
    });

    document.body.appendChild(tempContainer);

    try {
      const canvas = await html2canvas(tempContainer, {
        backgroundColor: "#0d151c",
        scale: 2
      });
      const imageData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const imageWidth = 190;
      const imageHeight = (canvas.height * imageWidth) / canvas.width;

      pdf.addImage(imageData, "PNG", 10, 10, imageWidth, imageHeight);
      pdf.save(`Quiz_Attempt_${attempt.topic.replace(/\s+/g, "_")}.pdf`);
      toast.success("Attempt PDF exported.");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export PDF.");
    } finally {
      document.body.removeChild(tempContainer);
    }
  };

  const resetGeneratedQuiz = () => {
    if (questions.length === 0 && Object.keys(answers).length === 0 && !result && !quizMeta) return;
    clearQuizSession(window.localStorage, academicProfileDataId);
    quizSessionRef.current = null;
    setQuizSession(null);
    setQuestions([]);
    setAnswers({});
    setFlaggedQuestionIds({});
    setFocusedQuestionIndex(0);
    setResult(null);
    setQuizMeta(null);
  };

  const startQuiz = async () => {
    if (deferredQuizSession || hasUnfinishedSoloQuiz) return;
    if (!quizEligibility.isEligible) {
      setSaveError(quizEligibilityMessage);
      return;
    }
    if (!cleanTopic) {
      setSaveError(`Enter the exact topic first, for example: ${curriculumExamples.topic}.`);
      return;
    }
    if (hasInsufficientCredits(AI_FEATURES.QUIZ)) {
      setSaveError(getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" }));
      return;
    }

    try {
      setIsGenerating(true);
      setSaveError("");
      setQuestions([]);
      setAnswers({});
      setResult(null);
      setQuizMeta(null);
      clearQuizSession(window.localStorage, academicProfileDataId);
      quizSessionRef.current = null;
      setQuizSession(null);

      const payload = await api.generateQuiz({
        ...academicProfilePayload(learnerContext),
        subjectName: selectedSubject,
        subjectContent: {
          chapterNames: subjectContent.chapterNames,
          topics: subjectContent.topics,
        },
        topic: cleanTopic,
        limit: questionLimit,
      }, {
        academicProfileId: academicProfileDataId,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
        timeoutMs: 120000,
      });

      const nextQuestions = payload.questions || [];
      const nextQuizMeta = {
        model: payload.model,
        limit: payload.limit,
        subjectName: selectedSubject,
        topic: payload.topic,
      };
      const nextSession = createQuizSession({
        questions: nextQuestions,
        quizMeta: nextQuizMeta,
        status: QUIZ_SESSION_STATUSES.ACTIVE,
        subjectName: selectedSubject,
        topic: payload.topic || cleanTopic,
      });
      const persistedSession = nextSession
        ? writeQuizSession(window.localStorage, academicProfileDataId, nextSession)
        : null;

      setQuestions(nextQuestions);
      setFocusedQuestionIndex(0);
      setFlaggedQuestionIds({});
      setQuizMeta(nextQuizMeta);
      quizSessionRef.current = persistedSession || nextSession;
      setQuizSession(persistedSession || nextSession);
    } catch (error) {
      setSaveError(getAiRequestErrorMessage(error, "Could not generate quiz."));
    } finally {
      setIsGenerating(false);
    }
  };

  const submitQuiz = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    const score = questions.reduce(
      (total, question) => total + (answers[question.id] === question.answerIndex ? 1 : 0),
      0
    );

    try {
      setSaveError("");
      const payload = await api.saveQuizAttempt({
        ...academicProfilePayload(learnerContext),
        answeredCount: Object.keys(answers).length,
        subjectName: quizMeta?.subjectName || selectedSubject,
        topic: quizMeta?.topic || cleanTopic,
        total: questions.length,
        score,
        questions,
        answers,
        sessionId: quizSessionRef.current?.sessionId || "",
        status: "completed",
      }, { academicProfileId: academicProfileDataId });

      clearQuizSession(window.localStorage, academicProfileDataId);
      quizSessionRef.current = null;
      setQuizSession(null);
      setResult(payload.attempt);
      setAttempts((current) => [payload.attempt, ...current]);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save quiz attempt.");
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const handleQuizKeyboardShortcut = (event) => {
      if (
        event.defaultPrevented
        || event.repeat
        || event.altKey
        || event.ctrlKey
        || event.metaKey
        || event.shiftKey
        || isEditableShortcutTarget(event.target)
        || event.target?.closest?.("button, a")
        || quizView !== "solo"
        || soloHistoryActive
        || soloQuizPaused
        || questions.length === 0
        || document.querySelector('[aria-modal="true"]')
      ) return;

      const questionIndex = Math.min(Math.max(focusedQuestionIndex, 0), questions.length - 1);
      const question = questions[questionIndex];
      const key = event.key.toLowerCase();

      if (!result && ["1", "2", "3", "4"].includes(key)) {
        const optionIndex = Number.parseInt(key, 10) - 1;
        if (optionIndex >= question.options.length) return;
        event.preventDefault();
        setAnswers((current) => ({ ...current, [question.id]: optionIndex }));
        return;
      }

      if (key === "f") {
        event.preventDefault();
        setFlaggedQuestionIds((current) => ({
          ...current,
          [question.id]: !current[question.id],
        }));
        return;
      }

      if (key === "enter" && !result) {
        event.preventDefault();
        const nextUnansweredIndex = questions.findIndex((candidate) => answers[candidate.id] === undefined);
        if (nextUnansweredIndex === -1) {
          document.querySelector("[data-quiz-submit]")?.click();
          return;
        }
        setFocusedQuestionIndex(nextUnansweredIndex);
        window.requestAnimationFrame(() => {
          document.querySelector(`[data-quiz-question-index="${nextUnansweredIndex}"]`)?.focus({
            preventScroll: true,
          });
          document.querySelector(`[data-quiz-question-index="${nextUnansweredIndex}"]`)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        });
      }
    };

    document.addEventListener("keydown", handleQuizKeyboardShortcut);
    return () => document.removeEventListener("keydown", handleQuizKeyboardShortcut);
  }, [answers, focusedQuestionIndex, questions, quizView, result, soloHistoryActive, soloQuizPaused]);

  const resumeQuiz = () => {
    setSaveError("");
    const resumed = persistCurrentQuizSession(QUIZ_SESSION_STATUSES.ACTIVE);
    if (!resumed) {
      setSaveError("This paused quiz could not be restored. Refresh and try again.");
    }
  };

  const resumeDeferredQuiz = () => {
    if (!deferredQuizSession) return;
    const resumed = writeQuizSession(window.localStorage, academicProfileDataId, {
      ...deferredQuizSession,
      status: QUIZ_SESSION_STATUSES.ACTIVE,
    });
    if (!resumed) {
      setSaveError("This paused quiz could not be restored. Refresh and try again.");
      return;
    }

    setSaveError("");
    quizSessionRef.current = resumed;
    setQuizSession(resumed);
    setDeferredQuizSession(null);
    setSubjectName(resumed.subjectName);
    setSearchQuery(resumed.subjectName);
    setTopic(resumed.topic);
    setQuestionLimit(resumed.questionLimit);
    setQuestions(resumed.questions);
    setAnswers(resumed.answers);
    setQuizMeta(resumed.quizMeta);
  };

  const stayOnQuiz = useCallback(() => {
    if (exitActionBusy) return;
    setExitActionError("");
    navigationBlocker.reset?.();
  }, [exitActionBusy, navigationBlocker]);

  const pauseAndLeaveQuiz = async () => {
    if (exitActionBusy || navigationBlocker.state !== "blocked") return;
    setExitActionBusy(true);
    setExitActionError("");
    const paused = persistCurrentQuizSession(QUIZ_SESSION_STATUSES.PAUSED);
    if (!paused) {
      setExitActionBusy(false);
      setExitActionError("The quiz draft could not be saved. Stay here and try again.");
      return;
    }
    navigationBlocker.proceed?.();
  };

  const abortAndLeaveQuiz = async () => {
    if (exitActionBusy || navigationBlocker.state !== "blocked") return;
    const session = quizSessionRef.current;
    if (!session) {
      setExitActionError("The active quiz session could not be found.");
      return;
    }

    setExitActionBusy(true);
    setExitActionError("");
    const answeredCount = quizSessionAnsweredCount({ ...session, answers });
    const score = questions.reduce(
      (total, question) => total + (answers[question.id] === question.answerIndex ? 1 : 0),
      0,
    );

    try {
      const payload = await api.saveQuizAttempt({
        ...academicProfilePayload(learnerContext),
        answeredCount,
        answers,
        questions,
        score,
        sessionId: session.sessionId,
        status: "aborted",
        subjectName: quizMeta?.subjectName || session.subjectName || selectedSubject,
        topic: quizMeta?.topic || session.topic || cleanTopic,
        total: questions.length,
      }, { academicProfileId: academicProfileDataId });

      clearQuizSession(window.localStorage, academicProfileDataId);
      quizSessionRef.current = null;
      setQuizSession(null);
      setAttempts((current) => [payload.attempt, ...current.filter((item) => item.id !== payload.attempt?.id)]);
      navigationBlocker.proceed?.();
    } catch (error) {
      setExitActionBusy(false);
      setExitActionError(error instanceof Error
        ? error.message
        : "The aborted attempt could not be saved. Stay here and try again.");
    }
  };

  const clearHistory = async () => {
    if (attempts.length === 0) return;

    try {
      setSaveError("");
      await api.clearQuizHistory({ academicProfileId: academicProfileDataId });
      setAttempts([]);
      setHistoryPage(1);
      setPendingDeleteAttemptId(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not clear quiz history.");
    }
  };

  const deleteQuizAttempt = async (attemptId) => {
    if (!attemptId || deletingAttemptId === attemptId) return;

    try {
      setSaveError("");
      setDeletingAttemptId(attemptId);
      await api.deleteQuizAttempt(attemptId, { academicProfileId: academicProfileDataId });
      setAttempts((current) => current.filter((attempt) => attempt.id !== attemptId));
      setPendingDeleteAttemptId((current) => current === attemptId ? null : current);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not delete this quiz attempt.");
    } finally {
      setDeletingAttemptId((current) => current === attemptId ? null : current);
    }
  };

  const toggleSoloView = () => {
    if (isGenerating || isSubmitting) return;
    if (!soloHistoryActive && soloQuizActive) {
      const paused = persistCurrentQuizSession(QUIZ_SESSION_STATUSES.PAUSED);
      if (!paused) {
        setSaveError("The quiz draft could not be saved. Stay here and try again.");
        return;
      }
    }
    setSaveError("");
    setShowDropdown(false);
    setShowClearConfirm(false);
    setPendingDeleteAttemptId(null);
    setSoloView(soloHistoryActive ? "create" : "history");
  };

  return (
    <section className={`page-stack quiz-page${quizView === "solo" ? " quiz-page--solo" : ""}`}>
      {(!battleTabActive || battleHomeActive) && <div className="section-intro quiz-section-intro">
        {!quizHubActive && !isYoungKidsLearner ? (
          <button
            aria-label="Back to Quiz choices"
            className="page-back-control quiz-subpage-back"
            onClick={() => updateQuizRoute("hub")}
            type="button"
          ><ChevronLeft aria-hidden="true" size={19} /></button>
        ) : null}
        <h2>{quizHubActive ? "Practice solo or challenge a friend" : battleTabActive ? "Quiz Battles" : "Solo quiz"}</h2>
        {quizView === "solo" ? (
          <button
            aria-controls="quiz-panel-solo"
            className="quiz-solo-view-toggle"
            disabled={isGenerating || isSubmitting}
            onClick={toggleSoloView}
            type="button"
          >{soloHistoryActive ? "Create quiz" : "Recent attempts"}</button>
        ) : null}
      </div>}

      {quizHubActive ? (
        <nav aria-label="Quiz destinations" className="quiz-hub">
          <button className="quiz-hub-card quiz-hub-card--solo" onClick={() => updateQuizRoute("solo")} type="button">
            <span aria-hidden="true" className="quiz-hub-card__icon"><ListChecks size={24} strokeWidth={1.9} /></span>
            <span className="quiz-hub-card__copy">
              <strong className="quiz-hub-card__title">Solo quiz</strong>
              <span className="quiz-hub-card__description">Practice any topic and review your answers.</span>
            </span>
            <ArrowRight aria-hidden="true" className="quiz-hub-card__arrow" size={20} />
          </button>
          <button className="quiz-hub-card quiz-hub-card--battle" onClick={() => updateQuizRoute("battles")} type="button">
            <span aria-hidden="true" className="quiz-hub-card__icon"><Swords size={24} strokeWidth={1.9} /></span>
            <span className="quiz-hub-card__copy">
              <strong className="quiz-hub-card__title">Quiz Battles</strong>
              <span className="quiz-hub-card__description">Challenge friends and compare scores.</span>
            </span>
            <ArrowRight aria-hidden="true" className="quiz-hub-card__arrow" size={20} />
          </button>
        </nav>
      ) : (
      <div
        className={[
          "quiz-mode-shell",
          battleTabActive ? "is-battles" : "is-solo",
        ].filter(Boolean).join(" ")}
      >
      {battleTabActive ? (
        <div
          id="quiz-panel-battles"
        >
          <QuizBattlesPanel
            academicProfile={learnerContext}
            academicProfileDataId={academicProfileDataId}
            completed={completed}
            initialBattleId={searchParams.get("battle") || ""}
            initialInviteCode={pendingInviteCode}
            onAttemptStateChange={handleMultiplayerAttemptChange}
            onBattleRouteChange={(battleId) => updateQuizRoute("battles", battleId)}
            onViewChange={setBattleHomeActive}
            onInviteConsumed={(battleId) => {
              setPendingInviteCode("");
              const next = new URLSearchParams(searchParams);
              next.set("tab", "battles");
              next.delete("join");
              if (battleId) next.set("battle", battleId);
              setSearchParams(next, { replace: true });
            }}
            schedule={schedule}
            subjects={subjects}
          />
        </div>
      ) : (
        <div
          className="quiz-solo-panel"
          id="quiz-panel-solo"
        >
      {!soloHistoryActive && (
        <>
      <section className="card quiz-builder-card">
        <div className="quiz-builder-header">
          <h3>Build a quiz from your exact topic</h3>
        </div>

        {deferredQuizSession && (
          <div className="quiz-resume-banner" id="quiz-saved-session-status" role="status">
            <div>
              <strong>{deferredQuizSession.subjectName} quiz is paused</strong>
              <span>
                {quizSessionAnsweredCount(deferredQuizSession)}/{deferredQuizSession.questions.length} answers saved.
                {" "}Resume and finish it before starting another quiz.
              </span>
            </div>
            <button onClick={resumeDeferredQuiz} type="button">Resume saved quiz</button>
          </div>
        )}

        <div className="quiz-builder-grid">
          <label className="field-stack quiz-builder-field quiz-subject-field">
            Subject
            <div className="autocomplete-container" style={{ position: "relative" }}>
              <input
                aria-autocomplete="list"
                aria-controls="quiz-subject-suggestions"
                aria-describedby="quiz-eligibility-status"
                aria-expanded={showDropdown && searchQuery.trim() !== ""}
                autoComplete="off"
                disabled={isGenerating || hasUnfinishedSoloQuiz}
                type="text"
                className="text-input"
                role="combobox"
                value={searchQuery}
                onChange={(event) => {
                  const val = event.target.value;
                  setSearchQuery(val);
                  resetGeneratedQuiz();
                  setSubjectName(val);
                  setShowDropdown(true);
                }}
                onFocus={() => setShowDropdown(true)}
                onBlur={() => {
                  setTimeout(() => setShowDropdown(false), 200);
                }}
                placeholder="Type to search or select subject..."
                style={{ width: "100%", boxSizing: "border-box" }}
              />
              {showDropdown && searchQuery.trim() !== "" && (
                <div
                  id="quiz-subject-suggestions"
                  className="autocomplete-dropdown"
                  role="listbox"
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    border: "1px solid var(--border)",
                    borderRadius: "12px",
                    zIndex: 100,
                    maxHeight: "180px",
                    overflowY: "auto",
                    marginTop: "6px",
                    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)"
                  }}
                >
                  {filteredSubjects.length === 0 ? (
                    <div
                      aria-selected="false"
                      role="option"
                      style={{ padding: "10px 14px", fontSize: "0.85rem", color: "var(--text-muted)", cursor: "pointer" }}
                      onMouseDown={() => {
                        resetGeneratedQuiz();
                        setSubjectName(searchQuery);
                        setShowDropdown(false);
                      }}
                    >
                      Use "{searchQuery || "General study"}"
                    </div>
                  ) : (
                    filteredSubjects.map((subject) => (
                      <div
                        className="autocomplete-item"
                        key={subject.id}
                        aria-selected={subject.name === subjectName}
                        role="option"
                        style={{
                          padding: "10px 14px",
                          cursor: "pointer",
                          fontSize: "0.88rem",
                          color: "var(--text)",
                          borderBottom: "1px solid rgba(255, 255, 255, 0.03)",
                          transition: "background 0.2s"
                        }}
                        onMouseDown={() => {
                          resetGeneratedQuiz();
                          setSubjectName(subject.name);
                          setSearchQuery(subject.name);
                          setShowDropdown(false);
                        }}
                      >
                        {subject.name}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </label>

          <label className="field-stack quiz-builder-field quiz-topic-field">
            Topic or doubt
            <input
              disabled={isGenerating || hasUnfinishedSoloQuiz}
              maxLength={70000}
              onChange={(event) => {
                resetGeneratedQuiz();
                setTopic(event.target.value);
              }}
              placeholder={curriculumExamples.quizTopicPlaceholder}
              title={topic || undefined}
              value={topic}
            />
          </label>

          <label className="field-stack quiz-builder-field quiz-limit-field">
            Question limit
            <select
              disabled={isGenerating || hasUnfinishedSoloQuiz}
              onChange={(event) => {
                resetGeneratedQuiz();
                setQuestionLimit(Number(event.target.value));
              }}
              value={questionLimit}
            >
              <option value={5}>5 questions</option>
              <option value={10}>10 questions</option>
            </select>
          </label>
        </div>

        <p aria-live="polite" className={`quiz-eligibility-status ${quizEligibility.isEligible ? "is-eligible" : "is-locked"}`} id="quiz-eligibility-status" role="status">
          {quizEligibilityMessage}
        </p>

        {saveError && <p className="auth-message" role="alert">{saveError}</p>}

        <AiCreditCost feature={AI_FEATURES.QUIZ} />
        {isGenerating ? (
          <LatticeLoader className="generation-lattice-loader" label="Generating AI quiz" />
        ) : (
          <button
            aria-describedby={deferredQuizSession ? "quiz-eligibility-status quiz-saved-session-status" : "quiz-eligibility-status"}
            className="action-btn"
            disabled={hasUnfinishedSoloQuiz || Boolean(deferredQuizSession) || !quizEligibility.isEligible || hasInsufficientCredits(AI_FEATURES.QUIZ)}
            onClick={startQuiz}
            title={!quizEligibility.isEligible ? quizEligibilityMessage : hasInsufficientCredits(AI_FEATURES.QUIZ) ? "Not enough AI credits" : "Generate AI quiz"}
            type="button"
          >
            Generate AI quiz
          </button>
        )}
      </section>

      {questions.length > 0 && (
        <section className="card quiz-runner-card">
          {soloQuizPaused && (
            <div className="quiz-resume-banner" role="status">
              <div>
                <strong>Quiz paused safely</strong>
                <span>{Object.keys(answers).length}/{questions.length} answers restored. Resume when you are ready.</span>
              </div>
              <button onClick={resumeQuiz} type="button">Resume quiz</button>
            </div>
          )}
          <div className="quiz-runner-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <span className="section-tag">Question set</span>
              <h3>{cleanTopic}</h3>
              {quizMeta?.model && <p className="card-subtext" style={{ margin: 0 }}>Generated by {quizMeta.model} with {questions.length} topic-focused questions.</p>}
            </div>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <button 
                className="secondary-btn" 
                onClick={downloadQuizPDF} 
                type="button" 
                title="Export PDF"
                style={{ width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", padding: 0, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
              >
                <Download size={16} />
              </button>
              {result && (
                <strong 
                  className="quiz-score-chip" 
                  style={{ height: "32px", minHeight: "32px", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 14px", fontSize: "0.82rem", margin: 0, boxSizing: "border-box", borderRadius: "999px" }}
                >
                  Score {result.score}/{result.total}
                </strong>
              )}
            </div>
          </div>

          <div className="quiz-question-list" id="quiz-export-container" style={{ padding: "12px" }}>
            {questions.map((question, index) => (
              <article
                className={`quiz-question-card${flaggedQuestionIds[question.id] ? " is-flagged" : ""}`}
                data-quiz-question-index={index}
                key={question.id}
                onFocus={() => setFocusedQuestionIndex(index)}
                tabIndex={0}
              >
                <div className="quiz-question-heading">
                  <h4>{index + 1}. {question.question}</h4>
                  {flaggedQuestionIds[question.id] && <span><Flag aria-hidden="true" size={12} /> Flagged</span>}
                </div>
                <div className="quiz-option-grid">
                  {question.options.map((option, optionIndex) => {
                    const selected = answers[question.id] === optionIndex;
                    const isCorrect = result && question.answerIndex === optionIndex;
                    const isWrong = result && selected && !isCorrect;
                    const className = [
                      "quiz-option",
                      selected ? "selected" : "",
                      isCorrect ? "correct" : "",
                      isWrong ? "wrong" : "",
                    ].filter(Boolean).join(" ");

                    return (
                      <button
                        className={className}
                        disabled={Boolean(result) || soloQuizPaused}
                        key={`${question.id}-${optionIndex}`}
                        onClick={() => setAnswers((current) => ({ ...current, [question.id]: optionIndex }))}
                        type="button"
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
                {result && (
                  <div style={{ marginTop: "12px" }}>
                    {answers[question.id] !== question.answerIndex ? (
                      <p style={{ color: "#ef4444", fontSize: "0.88rem", fontWeight: 700, margin: "0 0 6px" }}>
                        ✕ Incorrect. The correct answer is: {question.options[question.answerIndex]}
                      </p>
                    ) : (
                      <p style={{ color: "#22c55e", fontSize: "0.88rem", fontWeight: 700, margin: "0 0 6px" }}>
                        ✓ Correct!
                      </p>
                    )}
                    <p className="quiz-explanation"><strong>Explanation:</strong> {question.explanation}</p>
                  </div>
                )}
              </article>
            ))}
          </div>

          {!result && (
            <button
              data-quiz-submit="true"
              disabled={isSubmitting || soloQuizPaused || Object.keys(answers).length !== questions.length}
              onClick={submitQuiz}
              type="button"
            >
              {isSubmitting ? "Saving..." : "Submit quiz"}
            </button>
          )}
        </section>
      )}

        </>
      )}

      {soloHistoryActive && (
        <section aria-label="Recent quiz attempts" className="quiz-history-card">
          {attempts.length > 0 && (
          <div className="quiz-history-header">
            <div>
              <h3>Recent attempts</h3>
            </div>
            <div className="quiz-history-controls" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label className="stored-search-field quiz-history-desktop-search">
                <Search size={16} />
                <input
                  aria-label="Search quiz history"
                  onChange={(event) => setHistorySearchQuery(event.target.value)}
                  placeholder="Search by topic, subject, or score"
                  type="search"
                  value={historySearchQuery}
                />
              </label>
              {showClearConfirm ? (
                <div className="quiz-clear-confirm" style={{ display: "flex", alignItems: "center", gap: "6px", background: "rgba(239, 68, 68, 0.05)", border: "1px solid rgba(239, 68, 68, 0.15)", borderRadius: "20px", padding: "2px 8px 2px 12px", height: "32px", boxSizing: "border-box" }}>
                  <span style={{ fontSize: "0.78rem", color: "#f87171", fontWeight: 600 }}>Clear all?</span>
                  <button 
                    onClick={() => {
                      clearHistory();
                      setShowClearConfirm(false);
                    }}
                    className="inline-confirm-btn yes-btn"
                    title="Yes, clear history"
                    type="button"
                  >
                    <Check size={12} />
                  </button>
                  <button 
                    onClick={() => setShowClearConfirm(false)}
                    className="inline-confirm-btn no-btn"
                    title="Cancel"
                    type="button"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <button 
                  className="clear-history-btn" 
                  disabled={isHistoryLoading || attempts.length === 0}
                  onClick={() => {
                    setPendingDeleteAttemptId(null);
                    setShowClearConfirm(true);
                  }}
                  title="Clear quiz history" 
                  type="button"
                  style={{ width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", padding: 0, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(239, 68, 68, 0.2)", background: "rgba(239, 68, 68, 0.08)", color: "#ef4444" }}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
          )}
          {saveError && <p className="auth-message" role="alert">{saveError}</p>}
          {historyError ? (
            <div className="quiz-history-load-error" role="alert">
              <p>{historyError}</p>
              <button onClick={reloadHistory} type="button">Try again</button>
            </div>
          ) : null}
          {attempts.length > 0 && <label className="stored-search-field quiz-history-mobile-search">
            <Search size={16} />
            <input
              aria-label="Search quiz history"
              onChange={(event) => setHistorySearchQuery(event.target.value)}
              placeholder="Search by topic, subject, or score"
              type="search"
              value={historySearchQuery}
            />
          </label>}
          <div className="quiz-history-grid">
            {isHistoryLoading ? (
              <p className="quiz-history-empty-note" role="status">Loading quiz history...</p>
            ) : attempts.length === 0 ? (
              historyError ? null : <p className="quiz-history-empty-note quiz-history-empty-note--no-attempts">Your recent quiz attempts appear here.</p>
            ) : filteredAttempts.length === 0 ? (
            <p className="card-subtext">No quiz attempts match your search.</p>
          ) : (
            paginatedAttempts.map((attempt) => {
              const isConfirmingDelete = pendingDeleteAttemptId === attempt.id;
              const isDeleting = deletingAttemptId === attempt.id;
              const isAborted = attempt.status === "aborted";

              return (
                <article className={`quiz-history-item${isAborted ? " is-aborted" : ""}`} key={attempt.id}>
                  <strong>{attempt.topic}</strong>
                  <span>{attempt.subjectName}</span>
                  {isAborted && <span className="quiz-history-status is-aborted">Aborted</span>}
                  <div className="quiz-history-item-footer">
                    <b>{isAborted
                      ? `${Number(attempt.answeredCount) || 0}/${attempt.total} answered`
                      : `${attempt.score}/${attempt.total}`}</b>
                    <div className="quiz-history-item-actions">
                      {attempt.questions && attempt.questions.length > 0 && (
                        <button
                          aria-label={`Export ${attempt.topic} quiz as PDF`}
                          className="history-export-btn"
                          onClick={(event) => {
                            event.stopPropagation();
                            exportOldQuizPDF(attempt);
                          }}
                          title="Export PDF"
                          type="button"
                        >
                          <Download aria-hidden="true" size={12} />
                        </button>
                      )}
                      {isConfirmingDelete ? (
                        <div
                          aria-busy={isDeleting}
                          aria-label={`Confirm deleting ${attempt.topic}`}
                          className="quiz-history-delete-confirm"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => {
                            if (event.key === "Escape" && !isDeleting) {
                              event.preventDefault();
                              setPendingDeleteAttemptId(null);
                            }
                          }}
                          role="group"
                        >
                          <button
                            aria-label={`Confirm deleting ${attempt.topic}`}
                            autoFocus
                            className="history-export-btn quiz-history-confirm-btn is-confirm"
                            disabled={isDeleting}
                            onClick={() => deleteQuizAttempt(attempt.id)}
                            title="Confirm delete"
                            type="button"
                          >
                            <Check aria-hidden="true" size={12} />
                          </button>
                          <button
                            aria-label={`Cancel deleting ${attempt.topic}`}
                            className="history-export-btn quiz-history-confirm-btn is-cancel"
                            disabled={isDeleting}
                            onClick={() => setPendingDeleteAttemptId(null)}
                            title="Cancel delete"
                            type="button"
                          >
                            <X aria-hidden="true" size={12} />
                          </button>
                        </div>
                      ) : (
                        <button
                          aria-label={`Delete ${attempt.topic} quiz`}
                          className="history-export-btn quiz-history-delete-btn"
                          onClick={(event) => {
                            event.stopPropagation();
                            setShowClearConfirm(false);
                            setPendingDeleteAttemptId(attempt.id);
                          }}
                          title="Delete quiz"
                          type="button"
                        >
                          <Trash2 aria-hidden="true" size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
        {!isHistoryLoading && filteredAttempts.length > QUIZ_HISTORY_PER_PAGE && (
          <div className="pagination-bar">
            <button disabled={historyPage === 1} onClick={() => setHistoryPage((current) => current - 1)} type="button">
              Previous
            </button>
            <span>Page {historyPage} of {historyTotalPages}</span>
            <button disabled={historyPage === historyTotalPages} onClick={() => setHistoryPage((current) => current + 1)} type="button">
              Next
            </button>
          </div>
        )}
      </section>
      )}
        </div>
      )}
      </div>
      )}
      <QuizExitDialog
        busy={exitActionBusy}
        error={exitActionError}
        mode={multiplayerQuizActive ? "multiplayer" : "solo"}
        onAbort={abortAndLeaveQuiz}
        onPause={pauseAndLeaveQuiz}
        onStay={stayOnQuiz}
        open={navigationBlocker.state === "blocked"}
      />
    </section>
  );
}

export default QuizPage;

