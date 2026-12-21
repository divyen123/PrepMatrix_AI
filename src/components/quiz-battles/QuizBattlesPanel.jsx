import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Copy,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Swords,
  Trophy,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "../../utils/toast";
import api from "../../utils/apiClient";
import {
  AI_FEATURES,
  createAiIdempotencyKey,
  getAiRequestErrorMessage,
  useAiQuota,
} from "../../utils/aiQuota";
import {
  QUIZ_ELIGIBILITY_THRESHOLD,
  getSubjectQuizEligibility,
} from "../../utils/plannerMetrics";
import { getAcademicProfileExamples } from "../../utils/academicProfileExamples";
import { getQuizSubjectContent, syncQuizSubjectTopic } from "../../utils/quizSubjectContent";
import {
  createQuizBattleIntroState,
  getQuizBattleIntroDurations,
  quizBattleIntroReducer,
} from "../../utils/quizBattleIntro";
import {
  groupQuizBattles,
  normalizeQuizBattleInviteCode,
  quizBattleStatusLabel,
  shouldPreserveQuizBattleLocalAnswers,
} from "../../utils/quizBattleUi";
import { AiCreditCost } from "../AiQuotaProvider";
import QuizBattleConfirmDialog from "./QuizBattleConfirmDialog";
import QuizBattleIntro from "./QuizBattleIntro";
import CodeSlots from "./CodeSlots";
import "./QuizBattles.css";

function formatDeadline(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "No deadline";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatTimer(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutesPart = Math.floor(seconds / 60);
  return `${String(minutesPart).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function outcomeTitle(battle) {
  if (battle.result?.outcome === "win") return "You won the battle";
  if (battle.result?.outcome === "loss") return "Your friend won this battle";
  if (battle.result?.outcome === "draw") return "The battle is a draw";
  if (battle.result?.kind === "forfeit") return "Uncontested result";
  return battle.status === "expired" ? "Battle expired" : "Battle complete";
}

function outcomeToneClass(battle) {
  const outcome = battle?.result?.outcome;
  return ["win", "loss", "draw"].includes(outcome)
    ? `is-outcome-${outcome}`
    : "is-outcome-neutral";
}

function statusPillClassName(battle) {
  return [
    "battle-status-pill",
    `is-${battle?.status || "unknown"}`,
    (battle?.status === "completed" || battle?.status === "expired")
      ? outcomeToneClass(battle)
      : "",
  ].filter(Boolean).join(" ");
}

function participantToneClass(participant, participants, resultKind) {
  if (resultKind !== "win" || !Number.isFinite(participant?.score)) return "";
  const scores = participants
    .map(({ score }) => score)
    .filter((score) => Number.isFinite(score));
  if (scores.length < 2) return "";
  return participant.score === Math.max(...scores) ? "is-winner" : "is-loser";
}

function confirmationCopy(pendingAction) {
  if (pendingAction?.kind === "cancel") {
    return {
      cancelLabel: "Keep battle",
      confirmLabel: "Cancel battle",
      description: "This ends the pending challenge for both learners. Any credits used to generate the quiz cannot be refunded.",
      kind: "cancel",
      note: "No attempt or score will be recorded.",
      title: "Cancel this battle?",
      tone: "danger",
    };
  }
  if (pendingAction?.kind === "start") {
    return {
      cancelLabel: "Not yet",
      confirmLabel: "Start timed attempt",
      description: "Your one-time 10-minute attempt begins immediately and cannot be paused after it starts.",
      kind: "start",
      note: "Your answers will autosave while the timer is running.",
      title: "Ready to start?",
      tone: "info",
    };
  }
  if (pendingAction?.kind === "submit") {
    const unanswered = Number(pendingAction.unanswered) || 0;
    return {
      cancelLabel: "Review answers",
      confirmLabel: "Submit answers",
      description: unanswered > 0
        ? `You still have ${unanswered} unanswered question${unanswered === 1 ? "" : "s"}. Submitting now will lock every answer.`
        : "Your answers will be submitted and locked. You cannot change them afterward.",
      kind: "submit",
      note: "Results remain private until your opponent submits or the battle closes.",
      title: unanswered > 0 ? "Submit incomplete attempt?" : "Lock in your answers?",
      tone: "info",
    };
  }
  return null;
}

function rewardLines(reward) {
  if (!reward) return [];
  return [
    reward.completionXp > 0 && { label: "Completed battle", xp: reward.completionXp },
    reward.winXp > 0 && { label: "Win bonus", xp: reward.winXp },
    reward.drawXp > 0 && { label: "Draw bonus", xp: reward.drawXp },
    reward.perfectXp > 0 && { label: "Perfect 10/10", xp: reward.perfectXp },
  ].filter(Boolean);
}

export default function QuizBattlesPanel({
  academicProfile = {},
  academicProfileDataId = "",
  completed = [],
  initialBattleId = "",
  initialInviteCode = "",
  onAttemptStateChange,
  onBattleRouteChange,
  onInviteConsumed,
  onViewChange,
  schedule = [],
  subjects = [],
}) {
  const { hasInsufficientCredits } = useAiQuota();
  const curriculumExamples = useMemo(() => getAcademicProfileExamples(academicProfile), [academicProfile]);
  const [battles, setBattles] = useState([]);
  const [selectedBattle, setSelectedBattle] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [battleView, setBattleView] = useState(initialInviteCode ? "join" : "hub");
  const showCreate = battleView === "create";
  const showJoin = battleView === "join";
  const showHistory = battleView === "history";
  const [createSubject, setCreateSubject] = useState(subjects[0]?.name || "");
  const [createTopic, setCreateTopic] = useState(() => (
    getQuizSubjectContent(subjects, subjects[0]?.name).topicText
  ));
  const [createDifficulty, setCreateDifficulty] = useState("standard");
  const [joinCode, setJoinCode] = useState(() => normalizeQuizBattleInviteCode(initialInviteCode));
  const [invitePreview, setInvitePreview] = useState(null);
  const [saveState, setSaveState] = useState("");
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [prefersReducedMotion] = useState(() => (
    typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ));
  const [introState, dispatchIntro] = useReducer(
    quizBattleIntroReducer,
    {
      waitForBattle: Boolean(initialBattleId),
      waitForInvite: normalizeQuizBattleInviteCode(initialInviteCode).length === 10,
    },
    createQuizBattleIntroState,
  );
  useLayoutEffect(() => {
    onViewChange?.(battleView === "hub" && !selectedBattle && !initialBattleId && introState.phase === "done");
  }, [battleView, initialBattleId, introState.phase, onViewChange, selectedBattle]);
  const introDurations = getQuizBattleIntroDurations(prefersReducedMotion);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const saveTimerRef = useRef(null);
  const saveChainRef = useRef(Promise.resolve());
  const saveVersionRef = useRef(0);
  const answersDirtyRef = useRef(false);
  const latestAnswersRef = useRef({});
  const selectedBattleRef = useRef(null);
  const openingBattleRef = useRef("");
  const mountedRef = useRef(true);
  const previewRequestRef = useRef(0);
  const deadlineRefreshRef = useRef("");
  const detailHeadingRef = useRef(null);
  const returnBattleIdRef = useRef("");
  const routeChangeRef = useRef(onBattleRouteChange);
  const createSubjectInitializedRef = useRef(Boolean(subjects[0]?.name));
  const createTopicPrefillRef = useRef(null);
  const createSubjectContent = useMemo(
    () => getQuizSubjectContent(subjects, createSubject),
    [createSubject, subjects],
  );

  useEffect(() => {
    if (createSubjectInitializedRef.current || !subjects[0]?.name) return;
    createSubjectInitializedRef.current = true;
    setCreateSubject(subjects[0].name);
  }, [subjects]);

  useEffect(() => {
    const prefill = createSubjectContent.topicText;
    const previous = createTopicPrefillRef.current || { subjectName: createSubject, prefill };
    createTopicPrefillRef.current = { subjectName: createSubject, prefill };
    if (busyAction === "create") return;

    setCreateTopic((currentTopic) => syncQuizSubjectTopic({
      currentTopic,
      previousSubjectName: previous.subjectName,
      previousPrefill: previous.prefill,
      subjectName: createSubject,
      prefill,
    }));
  }, [busyAction, createSubject, createSubjectContent.topicText]);

  useEffect(() => {
    routeChangeRef.current = onBattleRouteChange;
  }, [onBattleRouteChange]);

  useEffect(() => {
    selectedBattleRef.current = selectedBattle;
  }, [selectedBattle]);

  useEffect(() => {
    if (!selectedBattle?.id) return;
    window.requestAnimationFrame(() => detailHeadingRef.current?.focus());
  }, [selectedBattle?.id]);

  const syncServerClock = useCallback((payload) => {
    const serverTime = new Date(payload?.serverTime).getTime();
    if (Number.isFinite(serverTime)) setServerOffsetMs(serverTime - Date.now());
  }, []);

  const grouped = useMemo(() => groupQuizBattles(battles), [battles]);
  const creationEligibility = getSubjectQuizEligibility(
    createSubject.trim() || "General study",
    schedule,
    completed,
  );
  const attempt = selectedBattle?.attempt;
  const remainingSeconds = attempt?.status === "in_progress"
    ? Math.max(0, Math.ceil((new Date(attempt.deadlineAt).getTime() - (clockNow + serverOffsetMs)) / 1000))
    : 0;

  useEffect(() => {
    onAttemptStateChange?.(attempt?.status === "in_progress"
      ? {
        active: true,
        battleId: selectedBattle?.id || "",
        deadlineAt: attempt.deadlineAt || "",
      }
      : null);
  }, [attempt?.deadlineAt, attempt?.status, onAttemptStateChange, selectedBattle?.id]);

  const hydrateAnswers = useCallback((nextBattle) => {
    const nextAnswers = nextBattle?.attempt?.status === "in_progress"
      ? nextBattle.attempt.answers || {}
      : {};
    saveVersionRef.current += 1;
    answersDirtyRef.current = false;
    latestAnswersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    setSaveState("");
  }, []);

  const enqueueAnswerSave = useCallback((battleId, nextAnswers, version, options = {}) => {
    const snapshot = { ...nextAnswers };
    const queued = saveChainRef.current
      .catch(() => undefined)
      .then(() => api.saveQuizBattleAnswers(battleId, snapshot, {
        ...options,
        academicProfileId: academicProfileDataId,
      }));
    saveChainRef.current = queued.catch(() => undefined);
    queued
      .then((payload) => {
        syncServerClock(payload);
        if (!mountedRef.current || saveVersionRef.current !== version) return;
        answersDirtyRef.current = false;
        setSaveState("Saved");
      })
      .catch(() => {
        if (!mountedRef.current || saveVersionRef.current !== version) return;
        setSaveState("Save failed — final submission will still send your answers");
      });
    return queued;
  }, [academicProfileDataId, syncServerClock]);

  const flushPendingSave = useCallback(({ keepalive = false } = {}) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const battle = selectedBattleRef.current;
    if (!answersDirtyRef.current || battle?.attempt?.status !== "in_progress") {
      return Promise.resolve();
    }
    return enqueueAnswerSave(
      battle.id,
      latestAnswersRef.current,
      saveVersionRef.current,
      keepalive ? { keepalive: true, timeoutMs: 10_000 } : {},
    );
  }, [enqueueAnswerSave]);

  const refreshList = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const payload = await api.getQuizBattles({ academicProfileId: academicProfileDataId });
      syncServerClock(payload);
      if (!mountedRef.current) return [];
      setBattles(Array.isArray(payload?.battles) ? payload.battles : []);
      setError("");
      return payload?.battles || [];
    } catch (requestError) {
      if (!silent) {
        setError(requestError instanceof Error
          ? requestError.message
          : "Could not load Quiz Battles.");
      }
      return [];
    } finally {
      if (!silent) setLoading(false);
    }
  }, [academicProfileDataId, syncServerClock]);

  const openBattle = useCallback(async (battleId, { silent = false } = {}) => {
    if (!battleId) return null;
    if (!silent) {
      if (openingBattleRef.current) return null;
      openingBattleRef.current = battleId;
      setBusyAction(`open:${battleId}`);
    }
    try {
      const payload = await api.getQuizBattle(battleId, { academicProfileId: academicProfileDataId });
      syncServerClock(payload);
      if (!mountedRef.current) return null;
      const nextBattle = payload.battle || null;
      const preserveLocalAnswers = shouldPreserveQuizBattleLocalAnswers({
        currentBattleId: selectedBattleRef.current?.id,
        nextBattleId: nextBattle?.id || battleId,
        nextAttemptStatus: nextBattle?.attempt?.status,
        silent,
      });
      setSelectedBattle(nextBattle);
      selectedBattleRef.current = nextBattle;
      if (!silent) returnBattleIdRef.current = nextBattle?.id || battleId;
      if (!preserveLocalAnswers) hydrateAnswers(nextBattle);
      setError("");
      if (!silent) routeChangeRef.current?.(payload.battle?.id || battleId);
      return payload.battle;
    } catch (requestError) {
      if (!silent) {
        setError(requestError instanceof Error ? requestError.message : "Could not open this battle.");
      }
      return null;
    } finally {
      if (!silent) {
        openingBattleRef.current = "";
        if (mountedRef.current) setBusyAction("");
      }
    }
  }, [academicProfileDataId, hydrateAnswers, syncServerClock]);

  useEffect(() => {
    let active = true;
    void refreshList().finally(() => {
      if (active) dispatchIntro({ type: "list_settled" });
    });
    return () => {
      active = false;
    };
  }, [refreshList]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => dispatchIntro({ type: "minimum_elapsed" }),
      introDurations.minimumMs,
    );
    return () => window.clearTimeout(timer);
  }, [introDurations.minimumMs]);

  useEffect(() => {
    if (introState.phase !== "exiting") return undefined;
    const timer = window.setTimeout(
      () => dispatchIntro({ type: "exit_finished" }),
      introDurations.exitMs,
    );
    return () => window.clearTimeout(timer);
  }, [introDurations.exitMs, introState.phase]);

  useEffect(() => {
    if (!initialBattleId) {
      dispatchIntro({ type: "battle_settled" });
      if (selectedBattleRef.current) {
        void flushPendingSave();
        setPendingConfirmation(null);
        selectedBattleRef.current = null;
        setSelectedBattle(null);
        hydrateAnswers(null);
      }
      return undefined;
    }
    if (selectedBattleRef.current?.id === initialBattleId) return;
    let active = true;
    setPendingConfirmation(null);
    selectedBattleRef.current = null;
    setSelectedBattle(null);
    hydrateAnswers(null);
    void openBattle(initialBattleId).finally(() => {
      if (active) dispatchIntro({ type: "battle_settled" });
    });
    return () => {
      active = false;
    };
  }, [flushPendingSave, hydrateAnswers, initialBattleId, openBattle]);

  useEffect(() => {
    if (!initialInviteCode) {
      dispatchIntro({ type: "invite_settled" });
      return undefined;
    }
    const code = normalizeQuizBattleInviteCode(initialInviteCode);
    const requestToken = ++previewRequestRef.current;
    setJoinCode(code);
    setBattleView("join");
    setInvitePreview(null);
    if (code.length !== 10) {
      dispatchIntro({ type: "invite_settled" });
      return undefined;
    }
    let active = true;
    setBusyAction("preview");
    api.previewQuizBattleInvite(code, { academicProfileId: academicProfileDataId })
      .then((payload) => {
        syncServerClock(payload);
        if (active && requestToken === previewRequestRef.current) {
          setInvitePreview(payload.invite ? { ...payload.invite, inviteCode: code } : null);
        }
      })
      .catch((requestError) => {
        if (active && requestToken === previewRequestRef.current) {
          setInvitePreview(null);
          setError(requestError instanceof Error ? requestError.message : "Invite not found.");
        }
      })
      .finally(() => {
        if (active) {
          setBusyAction("");
          dispatchIntro({ type: "invite_settled" });
        }
      });
    return () => {
      active = false;
    };
  }, [academicProfileDataId, initialInviteCode, syncServerClock]);

  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      if (selectedBattle?.id) void openBattle(selectedBattle.id, { silent: true });
      else void refreshList({ silent: true });
    };
    const interval = window.setInterval(refreshVisible, 30_000);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [openBattle, refreshList, selectedBattle?.id]);

  useEffect(() => {
    if (attempt?.status !== "in_progress") return undefined;
    const interval = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [attempt?.status]);

  useEffect(() => {
    if (attempt?.status !== "in_progress" || remainingSeconds > 0 || !selectedBattle?.id) return;
    const deadlineKey = `${selectedBattle.id}:${attempt.deadlineAt}`;
    if (deadlineRefreshRef.current === deadlineKey) return;
    deadlineRefreshRef.current = deadlineKey;
    setPendingConfirmation(null);
    setBusyAction("deadline");
    setSaveState("Time ended — locking your saved answers");
    void flushPendingSave()
      .catch(() => undefined)
      .then(() => openBattle(selectedBattle.id, { silent: true }))
      .finally(() => {
        if (mountedRef.current) setBusyAction("");
      });
  }, [attempt?.deadlineAt, attempt?.status, flushPendingSave, openBattle, remainingSeconds, selectedBattle?.id]);

  useEffect(() => {
    mountedRef.current = true;
    const flushForExit = () => {
      void flushPendingSave({ keepalive: true });
    };
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flushForExit();
    };
    window.addEventListener("pagehide", flushForExit);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("pagehide", flushForExit);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      void flushPendingSave({ keepalive: true });
    };
  }, [flushPendingSave]);

  const createBattle = async (event) => {
    event.preventDefault();
    if (!creationEligibility.isEligible) {
      setError(`Complete at least ${QUIZ_ELIGIBILITY_THRESHOLD}% of this subject's scheduled tasks before creating its battle.`);
      return;
    }
    if (hasInsufficientCredits(AI_FEATURES.QUIZ)) {
      setError(getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" }));
      return;
    }
    setBusyAction("create");
    setError("");
    try {
      const payload = await api.createQuizBattle({
        subjectName: createSubject,
        topic: createTopic,
        difficulty: createDifficulty,
      }, {
        academicProfileId: academicProfileDataId,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
        timeoutMs: 240_000,
      });
      syncServerClock(payload);
      if (!mountedRef.current) return;
      setSelectedBattle(payload.battle);
      selectedBattleRef.current = payload.battle;
      returnBattleIdRef.current = payload.battle?.id || "";
      hydrateAnswers(payload.battle);
      setBattleView("history");
      setCreateTopic(createTopicPrefillRef.current?.prefill ?? createSubjectContent.topicText);
      routeChangeRef.current?.(payload.battle?.id);
      await refreshList({ silent: true });
      toast.success("Quiz Battle created. Share the private code with one friend.");
    } catch (requestError) {
      setError(getAiRequestErrorMessage(requestError, "Could not create the Quiz Battle."));
    } finally {
      setBusyAction("");
    }
  };

  const previewInvite = async (event) => {
    event?.preventDefault();
    const code = normalizeQuizBattleInviteCode(joinCode);
    setJoinCode(code);
    if (code.length !== 10) {
      setError("Enter the complete 10-character invite code.");
      return;
    }
    setBusyAction("preview");
    setError("");
    setInvitePreview(null);
    const requestToken = ++previewRequestRef.current;
    try {
      const payload = await api.previewQuizBattleInvite(code, { academicProfileId: academicProfileDataId });
      syncServerClock(payload);
      if (requestToken !== previewRequestRef.current || !mountedRef.current) return;
      setInvitePreview(payload.invite ? { ...payload.invite, inviteCode: code } : null);
    } catch (requestError) {
      setInvitePreview(null);
      setError(requestError instanceof Error ? requestError.message : "Invite not found.");
    } finally {
      setBusyAction("");
    }
  };

  const acceptInvite = async () => {
    setBusyAction("accept");
    setError("");
    try {
      const acceptedCode = invitePreview?.inviteCode || joinCode;
      const payload = await api.acceptQuizBattleInvite(acceptedCode, { academicProfileId: academicProfileDataId });
      syncServerClock(payload);
      if (!mountedRef.current) return;
      setSelectedBattle(payload.battle);
      selectedBattleRef.current = payload.battle;
      returnBattleIdRef.current = payload.battle?.id || "";
      hydrateAnswers(payload.battle);
      setInvitePreview(null);
      setJoinCode("");
      setBattleView("history");
      onInviteConsumed?.(payload.battle?.id);
      await refreshList({ silent: true });
      toast.success("Battle joined. Start whenever you are ready.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not join this battle.");
    } finally {
      setBusyAction("");
    }
  };

  const cancelBattle = async () => {
    setBusyAction("cancel");
    try {
      const payload = await api.cancelQuizBattle(selectedBattle.id, { academicProfileId: academicProfileDataId });
      syncServerClock(payload);
      setSelectedBattle(payload.battle);
      selectedBattleRef.current = payload.battle;
      hydrateAnswers(payload.battle);
      await refreshList({ silent: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not cancel this battle.");
    } finally {
      setBusyAction("");
    }
  };

  const startBattle = async () => {
    setBusyAction("start");
    setError("");
    try {
      const payload = await api.startQuizBattle(selectedBattle.id, { academicProfileId: academicProfileDataId });
      syncServerClock(payload);
      setSelectedBattle(payload.battle);
      selectedBattleRef.current = payload.battle;
      hydrateAnswers(payload.battle);
      setClockNow(Date.now());
      await refreshList({ silent: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not start this battle.");
    } finally {
      setBusyAction("");
    }
  };

  const selectAnswer = (questionId, optionId) => {
    if (busyAction === "submit" || remainingSeconds <= 0) return;
    const nextAnswers = { ...latestAnswersRef.current, [questionId]: optionId };
    const version = saveVersionRef.current + 1;
    saveVersionRef.current = version;
    answersDirtyRef.current = true;
    latestAnswersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    setSaveState("Saving");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void enqueueAnswerSave(selectedBattle.id, nextAnswers, version);
    }, 100);
  };

  const submitBattle = async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const submissionAnswers = { ...latestAnswersRef.current };
    setBusyAction("submit");
    setError("");
    try {
      const payload = await api.submitQuizBattle(
        selectedBattle.id,
        submissionAnswers,
        { academicProfileId: academicProfileDataId },
      );
      syncServerClock(payload);
      setSelectedBattle(payload.battle);
      selectedBattleRef.current = payload.battle;
      hydrateAnswers(payload.battle);
      await refreshList({ silent: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not submit this battle.");
      await openBattle(selectedBattle.id, { silent: true });
    } finally {
      setBusyAction("");
    }
  };

  const requestBattleConfirmation = (kind) => {
    const battleId = selectedBattleRef.current?.id;
    if (!battleId || busyAction) return;
    setPendingConfirmation({
      battleId,
      kind,
      ...(kind === "submit" ? {
        unanswered: Math.max(
          0,
          (attempt?.questions?.length || 0) - Object.keys(latestAnswersRef.current).length,
        ),
      } : {}),
    });
  };

  const confirmBattleAction = () => {
    const pendingAction = pendingConfirmation;
    setPendingConfirmation(null);
    if (!pendingAction || pendingAction.battleId !== selectedBattleRef.current?.id) return;
    if (pendingAction.kind === "cancel") {
      void cancelBattle();
    } else if (pendingAction.kind === "start") {
      void startBattle();
    } else if (pendingAction.kind === "submit") {
      void submitBattle();
    }
  };

  const copyInvite = async () => {
    const code = selectedBattle?.inviteCode;
    if (!code) return;
    const url = `${window.location.origin}/quiz?tab=battles#battle-invite=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Private battle link copied.");
    } catch {
      toast.error("Could not copy automatically. Copy the code shown on screen.");
    }
  };

  const closeBattle = () => {
    if (attempt?.status === "in_progress") {
      routeChangeRef.current?.("");
      return;
    }
    const returnBattleId = returnBattleIdRef.current;
    void flushPendingSave();
    setPendingConfirmation(null);
    setSelectedBattle(null);
    selectedBattleRef.current = null;
    hydrateAnswers(null);
    setBattleView("history");
    routeChangeRef.current?.("");
    window.requestAnimationFrame(() => {
      const selector = returnBattleId
        ? `[data-battle-id="${returnBattleId}"]`
        : ".battle-subpage-back";
      (document.querySelector(selector) || document.querySelector(".battle-subpage-back"))?.focus();
    });
  };

  const openBattleView = (view) => {
    setBattleView(view);
    setError("");
    if (view === "history") void refreshList();
  };

  const returnToBattleChoices = () => {
    const previousView = battleView;
    if (showJoin && initialInviteCode) onInviteConsumed?.("");
    setBattleView("hub");
    setInvitePreview(null);
    setError("");
    window.requestAnimationFrame(() => {
      document.querySelector(`.battle-choice-card--${previousView}`)?.focus();
    });
  };

  const renderResult = () => {
    const result = selectedBattle.result;
    const rewards = rewardLines(selectedBattle.reward);
    const resultTone = outcomeToneClass(selectedBattle);
    const participants = result?.participants || [];
    return (
      <div className={`battle-result-stack ${resultTone}`}>
        <div className={`battle-result-hero ${resultTone}`}>
          <Trophy aria-hidden="true" size={30} />
          <div>
            <h3>{outcomeTitle(selectedBattle)}</h3>
            {result?.kind === "forfeit" && (
              <p>No win bonus is awarded when only one learner submits.</p>
            )}
          </div>
        </div>

        <div className="battle-scoreboard" aria-label="Battle scores">
          {participants.map((participant) => (
            <article
              className={participantToneClass(participant, participants, result?.kind)}
              key={participant.role}
            >
              <span>{participant.role === selectedBattle.role ? "You" : participant.displayName}</span>
              <strong>
                {participant.score === null ? "—" : `${participant.score}/${participant.total}`}
              </strong>
              <small>{participant.status.replaceAll("_", " ")}</small>
            </article>
          ))}
        </div>

        {selectedBattle.reward && (
          <section className={`battle-reward-card ${resultTone}`} aria-label="XP reward">
            <div>
              <span className="section-tag">Study Momentum</span>
              <strong>+{selectedBattle.reward.totalXp} XP</strong>
            </div>
            {selectedBattle.reward.rewardEligible ? (
              <ul>
                {rewards.map((reward) => (
                  <li key={reward.label}>
                    <span>{reward.label}</span>
                    <strong>+{reward.xp}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Your result is recorded, but today’s three rewarded-battle cap was already reached.</p>
            )}
          </section>
        )}

        {Array.isArray(result?.review) && result.review.length > 0 && (
          <section className="battle-review-list">
            <div>
              <span className="section-tag">Answer review</span>
              <h3>Learn from the duel</h3>
            </div>
            {result.review.map((question, index) => (
              <article className="battle-review-question" key={question.id}>
                <h4>{index + 1}. {question.question}</h4>
                <div className="battle-review-options">
                  {question.options.map((option) => {
                    const correct = option.id === question.correctOptionId;
                    const selected = option.id === question.selectedOptionId;
                    return (
                      <div
                        className={[
                          "battle-review-option",
                          correct ? "is-correct" : "",
                          selected && !correct ? "is-incorrect" : "",
                        ].filter(Boolean).join(" ")}
                        key={option.id}
                      >
                        <span>{option.text}</span>
                        {correct && <CheckCircle2 aria-label="Correct answer" size={17} />}
                        {selected && !correct && <XCircle aria-label="Your answer" size={17} />}
                      </div>
                    );
                  })}
                </div>
                <p>{question.explanation}</p>
                {question.opponentCorrect !== null && (
                  <small>
                    {question.opponentCorrect ? "Your friend also recalled this." : "Your friend missed this one."}
                  </small>
                )}
              </article>
            ))}
          </section>
        )}
      </div>
    );
  };

  const renderBattleDetail = () => (
    <section className="battle-detail card">
      <div className="battle-detail-header">
        <button className="battle-back-btn" onClick={closeBattle} type="button">
          <ArrowLeft aria-hidden="true" size={17} />
          All battles
        </button>
        <span className={statusPillClassName(selectedBattle)}>
          {quizBattleStatusLabel(selectedBattle)}
        </span>
      </div>

      <div className="battle-title-row">
        <div>
          <span className="section-tag">{selectedBattle.subjectName}</span>
          <h2 ref={detailHeadingRef} tabIndex={-1}>{selectedBattle.topic}</h2>
          <p>
            {selectedBattle.opponent?.displayName} · {selectedBattle.difficulty} · 10 questions
          </p>
        </div>
        <Swords aria-hidden="true" size={34} />
      </div>

      {selectedBattle.status === "pending" && (
        <div className="battle-invite-ready">
          <ShieldCheck aria-hidden="true" size={28} />
          <div>
            <span className="section-tag">Private invite</span>
            <h3>{selectedBattle.inviteCode}</h3>
            <p>Only one friend can use this code. It expires {formatDeadline(selectedBattle.inviteExpiresAt)}.</p>
          </div>
          <div className="battle-inline-actions">
            <button className="primary-btn" onClick={copyInvite} type="button">
              <Copy aria-hidden="true" size={16} />
              Copy invite link
            </button>
            <button
              className="secondary-btn"
              disabled={busyAction === "cancel"}
              onClick={() => requestBattleConfirmation("cancel")}
              type="button"
            >
              Cancel
            </button>
          </div>
          <small>Cancellation does not refund any credits used to generate the shared quiz.</small>
        </div>
      )}

      {selectedBattle.status === "active" && selectedBattle.canStart && (
        <div className="battle-ready-card">
          <Clock3 aria-hidden="true" size={28} />
          <div>
            <h3>Take it on your own time</h3>
            <p>Once started, your 10-minute timer cannot pause. The overall battle closes {formatDeadline(selectedBattle.deadlineAt)}.</p>
          </div>
          <button
            className="primary-btn"
            disabled={busyAction === "start"}
            onClick={() => requestBattleConfirmation("start")}
            type="button"
          >
            {busyAction === "start" ? "Starting…" : "Start my attempt"}
          </button>
        </div>
      )}

      {attempt?.status === "in_progress" && (
        <div className="battle-runner">
          <div className="battle-runner-toolbar">
            <div>
              <strong>{Object.keys(answers).length}/{attempt.questions?.length || 10} answered</strong>
              <small>{saveState || "Answers autosave while the timer is active"}</small>
            </div>
            <div className={`battle-timer${remainingSeconds <= 60 ? " is-urgent" : ""}`} role="timer">
              <Clock3 aria-hidden="true" size={17} />
              {formatTimer(remainingSeconds)}
            </div>
          </div>

          <div className="battle-question-list">
            {(attempt.questions || []).map((question, questionIndex) => (
              <fieldset
                className="battle-question"
                disabled={busyAction === "submit" || busyAction === "deadline" || remainingSeconds <= 0}
                key={question.id}
              >
                <legend>{questionIndex + 1}. {question.question}</legend>
                <div className="battle-option-list">
                  {question.options.map((option) => (
                    <label
                      className={answers[question.id] === option.id ? "is-selected" : ""}
                      key={option.id}
                    >
                      <input
                        checked={answers[question.id] === option.id}
                        name={`battle-question-${question.id}`}
                        onChange={() => selectAnswer(question.id, option.id)}
                        type="radio"
                        value={option.id}
                      />
                      <span className="battle-option-text">{option.text}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          <div className="battle-submit-bar">
            <p>Your score is calculated on the server. At 00:00, your saved answers submit automatically; results stay sealed until release.</p>
            <button
              className="primary-btn"
              disabled={busyAction === "submit" || busyAction === "deadline" || remainingSeconds <= 0}
              onClick={() => requestBattleConfirmation("submit")}
              type="button"
            >
              {busyAction === "submit" ? "Locking answers…" : "Submit final answers"}
            </button>
          </div>
        </div>
      )}

      {selectedBattle.status === "active" && attempt?.status === "submitted" && (
        <div className="battle-waiting-card" role="status">
          <ShieldCheck aria-hidden="true" size={30} />
          <h3>Your attempt is locked</h3>
          <p>Your score and answer key remain hidden until your friend submits or the battle closes.</p>
          <time dateTime={selectedBattle.deadlineAt}>
            Deadline: {formatDeadline(selectedBattle.deadlineAt)}
          </time>
        </div>
      )}

      {selectedBattle.status === "active" && attempt?.status === "expired" && (
        <div className="battle-waiting-card" role="status">
          <Clock3 aria-hidden="true" size={30} />
          <h3>Your attempt time ended</h3>
          <p>The battle remains sealed until your friend finishes or the overall deadline passes.</p>
          <time dateTime={selectedBattle.deadlineAt}>
            Battle deadline: {formatDeadline(selectedBattle.deadlineAt)}
          </time>
        </div>
      )}

      {(selectedBattle.status === "completed" || selectedBattle.status === "expired") && renderResult()}

      {selectedBattle.status === "cancelled" && (
        <div className="battle-waiting-card">
          <XCircle aria-hidden="true" size={30} />
          <h3>This battle was cancelled</h3>
          <p>Create a new duel whenever you are ready.</p>
        </div>
      )}
    </section>
  );

  const renderGroup = (title, description, items) => {
    if (!items.length) return null;
    return (
      <section className="battle-group">
        <div className="battle-group-heading">
          <div>
            <h3>{title}</h3>
            {description && <p>{description}</p>}
          </div>
          <span>{items.length}</span>
        </div>
        <div className="battle-card-grid">
          {items.map((battle) => {
            const isTerminal = battle.status === "completed" || battle.status === "expired";
            const isOpeningThisBattle = busyAction === `open:${battle.id}`;
            return (
              <article
                className={[
                  "battle-summary-card",
                  isTerminal ? "is-terminal" : "",
                  isTerminal ? outcomeToneClass(battle) : "",
                ].filter(Boolean).join(" ")}
                key={battle.id}
              >
                <div className="battle-card-topline">
                  <span>{battle.subjectName}</span>
                  <span className={statusPillClassName(battle)}>
                    {quizBattleStatusLabel(battle)}
                  </span>
                </div>
                <h4>{battle.topic}</h4>
                <p>
                  <Swords aria-hidden="true" size={15} />
                  {battle.opponent?.displayName}
                </p>
                <time dateTime={battle.deadlineAt}>
                  <Clock3 aria-hidden="true" size={14} />
                  {formatDeadline(battle.deadlineAt)}
                </time>
                <div className="battle-card-actions">
                  {battle.reward && (
                    <span className="battle-card-xp">+{battle.reward.totalXp} XP</span>
                  )}
                  <button
                    aria-busy={isOpeningThisBattle}
                    className={battle.canStart || battle.attemptStatus === "in_progress" ? "primary-btn" : "secondary-btn"}
                    data-battle-id={battle.id}
                    disabled={isOpeningThisBattle}
                    onClick={() => {
                      returnBattleIdRef.current = battle.id;
                      void openBattle(battle.id);
                    }}
                    type="button"
                  >
                    {isTerminal && isOpeningThisBattle ? (
                      <>
                        <LoaderCircle aria-hidden="true" className="battle-card-action-spinner" size={15} />
                        <span aria-live="polite" role="status">Loading results…</span>
                      </>
                    ) : isTerminal
                      ? "View results"
                      : battle.attemptStatus === "in_progress"
                        ? "Continue"
                        : battle.canStart
                          ? "Start"
                          : "Open"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  };

  const confirmationAction = confirmationCopy(pendingConfirmation);

  if (introState.phase !== "done") {
    return <QuizBattleIntro phase={introState.phase} />;
  }

  if (selectedBattle) {
    return (
      <>
        <div className="battle-panel battle-panel-entry">
          {error && <div className="battle-alert" role="alert">{error}</div>}
          {renderBattleDetail()}
        </div>
        <QuizBattleConfirmDialog
          action={confirmationAction}
          fallbackFocusRef={detailHeadingRef}
          onCancel={() => setPendingConfirmation(null)}
          onConfirm={confirmBattleAction}
          open={Boolean(confirmationAction)}
        />
      </>
    );
  }

  return (
    <div className="battle-panel battle-panel-entry">
      {error && <div className="battle-alert" role="alert">{error}</div>}

      {battleView === "hub" ? (
        <div className="battle-choice-hub" aria-label="Quiz Battle choices" role="group">
          <button
            className="battle-choice-card battle-choice-card--create"
            onClick={() => openBattleView("create")}
            type="button"
          >
            <span className="battle-choice-card__icon"><Plus aria-hidden="true" size={28} /></span>
            <span className="battle-choice-card__title">Create battle</span>
            <span className="battle-choice-card__description">Make a private quiz for a friend.</span>
            <ArrowRight aria-hidden="true" className="battle-choice-card__arrow" size={19} />
          </button>
          <button
            className="battle-choice-card battle-choice-card--join"
            onClick={() => openBattleView("join")}
            type="button"
          >
            <span className="battle-choice-card__icon"><UserPlus aria-hidden="true" size={28} /></span>
            <span className="battle-choice-card__title">Join with code</span>
            <span className="battle-choice-card__description">Enter a friend’s invite code.</span>
            <ArrowRight aria-hidden="true" className="battle-choice-card__arrow" size={19} />
          </button>
          <button
            className="battle-choice-card battle-choice-card--history"
            onClick={() => openBattleView("history")}
            type="button"
          >
            <span className="battle-choice-card__icon"><Trophy aria-hidden="true" size={28} /></span>
            <span className="battle-choice-card__title">History</span>
            <span className="battle-choice-card__description">See battles and results.</span>
            <ArrowRight aria-hidden="true" className="battle-choice-card__arrow" size={19} />
          </button>
        </div>
      ) : (
        <div className="battle-subpage-header">
          <button
            aria-label="Back to Quiz Battle choices"
            className="battle-subpage-back"
            onClick={returnToBattleChoices}
            type="button"
          >
            <ArrowLeft aria-hidden="true" size={20} />
          </button>
          <h2 className="battle-subpage-title">
            {showCreate ? "Create battle" : showJoin ? "Join with code" : "Quiz battles history"}
          </h2>
        </div>
      )}

      {showCreate && (
        <form className="battle-form battle-create-form card" id="quiz-battle-create-panel" onSubmit={createBattle}>
          <div>
            <h3>Generate one shared 10-question quiz</h3>
          </div>
          <div className="battle-form-grid">
            <label>
              Subject
              <input
                className="text-input"
                disabled={busyAction === "create"}
                list="quiz-battle-subjects"
                onChange={(event) => {
                  createSubjectInitializedRef.current = true;
                  setCreateSubject(event.target.value);
                }}
                required
                value={createSubject}
              />
              <datalist id="quiz-battle-subjects">
                {subjects.map((subject) => (
                  <option key={subject.name} value={subject.name} />
                ))}
              </datalist>
            </label>
            <label>
              Exact topic
              <input
                className="text-input"
                disabled={busyAction === "create"}
                maxLength={70000}
                minLength={3}
                onChange={(event) => setCreateTopic(event.target.value)}
                placeholder={curriculumExamples.battleTopicPlaceholder}
                required
                title={createTopic || undefined}
                value={createTopic}
              />
            </label>
            <label>
              Difficulty
              <select
                className="text-input"
                disabled={busyAction === "create"}
                onChange={(event) => setCreateDifficulty(event.target.value)}
                value={createDifficulty}
              >
                <option value="easy">Easy</option>
                <option value="standard">Standard</option>
                <option value="hard">Hard</option>
              </select>
            </label>
            <label>
              Format
              <input className="text-input" disabled value="10 questions · 10 minutes" />
            </label>
          </div>
          <p className={creationEligibility.isEligible ? "battle-eligibility is-ready" : "battle-eligibility"}>
            {creationEligibility.isEligible
              ? `${createSubject || "Subject"} is ${creationEligibility.completionRate}% complete — battle creation unlocked.`
              : creationEligibility.totalTasks === 0
                ? `Schedule and complete at least ${QUIZ_ELIGIBILITY_THRESHOLD}% of ${createSubject || "this subject"} to create its battle.`
                : `${creationEligibility.completedTasks}/${creationEligibility.totalTasks} tasks complete. Reach ${QUIZ_ELIGIBILITY_THRESHOLD}% to unlock.`}
          </p>
          <div className="battle-form-footer">
            <div>
              <AiCreditCost feature={AI_FEATURES.QUIZ} />
              <small>Only the creator uses AI to generate the quiz. Joining, playing and viewing results are free.</small>
            </div>
            <button
              className="primary-btn"
              disabled={
                busyAction === "create"
                || !creationEligibility.isEligible
                || createTopic.trim().length < 3
                || hasInsufficientCredits(AI_FEATURES.QUIZ)
              }
              type="submit"
            >
              {busyAction === "create" ? "Generating shared quiz…" : "Generate and create"}
            </button>
          </div>
        </form>
      )}

      {showJoin && (
        <section className="battle-form battle-join-form card" id="quiz-battle-join-panel">
          <div>
            <h3>Join your friend’s battle</h3>
          </div>
          <form className="battle-code-form" onSubmit={previewInvite}>
            <div className="battle-code-field">
              <span>10-character code</span>
              <CodeSlots
                accentColor="var(--text)"
                ariaLabel="10-character battle invite code"
                className="battle-join-code-slots"
                digitColor="var(--bg)"
                gap={6}
                inkColor="var(--text)"
                length={10}
                onChange={(code) => {
                  previewRequestRef.current += 1;
                  setJoinCode(normalizeQuizBattleInviteCode(code));
                  setInvitePreview(null);
                }}
                slotColor="var(--bg-secondary)"
                slotSize={36}
                value={joinCode}
              />
            </div>
            <button
              className="secondary-btn"
              disabled={busyAction === "preview" || joinCode.length !== 10}
              type="submit"
            >
              {busyAction === "preview" ? "Checking…" : "Check invite"}
            </button>
          </form>

          {invitePreview && (
            <article className="battle-invite-preview" aria-live="polite">
              <UserPlus aria-hidden="true" size={26} />
              <div>
                <span>{invitePreview.challenger?.displayName} challenged you</span>
                <h4>{invitePreview.topic}</h4>
                <p>{invitePreview.subjectName} · {invitePreview.difficulty} · 10 questions</p>
                <time dateTime={invitePreview.inviteExpiresAt}>
                  Invite expires {formatDeadline(invitePreview.inviteExpiresAt)}
                </time>
              </div>
              {invitePreview.ownInvite ? (
                <span className="battle-inline-note">This is your own invite.</span>
              ) : invitePreview.alreadyJoined ? (
                <button
                  className="primary-btn"
                  onClick={() => void openBattle(invitePreview.battleId)}
                  type="button"
                >
                  Open battle
                </button>
              ) : (
                <button
                  className="primary-btn"
                  disabled={busyAction === "accept"}
                  onClick={acceptInvite}
                  type="button"
                >
                  {busyAction === "accept" ? "Joining…" : "Accept challenge"}
                </button>
              )}
            </article>
          )}
        </section>
      )}

      {showHistory && (loading ? (
        <div className="battle-loading" role="status">Loading your battles…</div>
      ) : error ? null : battles.length === 0 ? (
        <div className="battle-empty">
          <h3>No battles yet</h3>
          <p>Create a private duel or enter a friend’s invite code.</p>
        </div>
      ) : (
        <div className="battle-groups">
          {renderGroup("Your turn", "Start or continue your attempt.", grouped.yourTurn)}
          {renderGroup("Waiting", "Invites and locked attempts waiting on your friend.", grouped.waiting)}
          {renderGroup("Released scores, XP, and answer reviews.", "", grouped.completed)}
          {grouped.inactive.length > 0 && (
            <details className="battle-inactive">
              <summary>Expired or cancelled ({grouped.inactive.length})</summary>
              {renderGroup("Past battles", "No longer active.", grouped.inactive)}
            </details>
          )}
        </div>
      ))}
    </div>
  );
}
