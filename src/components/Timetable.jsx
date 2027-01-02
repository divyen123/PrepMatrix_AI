import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import {
  ArrowDownUp,
  ArrowRight,
  ChartColumn,
  Download,
  Info,
  List,
  LockOpen,
  Network,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "../utils/toast";
import successSound from "../assets/success.mp3";
import PlannerUnlockQuizDialog from "./PlannerUnlockQuizDialog";
import PlannerScheduleReorderDialog from "./PlannerScheduleReorderDialog";
import HoldButton from "./HoldButton";
import SquishSwitch from "./SquishSwitch";
import WarmTooltip from "./WarmTooltip";
import api from "../utils/apiClient";
import { createAiIdempotencyKey, getAiRequestErrorMessage } from "../utils/aiQuota";
import { generateSchedule } from "../utils/scheduleGenerator";
import { normalizeSubjectNames } from "../utils/subjectPlanning";
import {
  PLANNER_SCHEDULE_REORDER_MODES,
  reorderPlannerSchedule,
} from "../utils/plannerScheduleReorder";
import {
  PLANNER_BACKLOG_RESULTS,
  recoverPlannerBacklog,
} from "../utils/plannerBacklogRecovery";
import {
  formatScheduleDate,
  formatScheduleDayHeading,
  getScheduleGenerationWindow,
  toLocalDateKey,
} from "../utils/scheduleDates";
import { isEditableShortcutTarget } from "../utils/appKeyboardShortcuts";
import { subscribeToLocalDateChanges } from "../utils/localDateRefresh";
import { getScheduleCompletion } from "../utils/plannerLifecycle.js";
import {
  PLANNER_UNLOCK_QUIZ_QUESTION_COUNT,
  clearPlannerScheduleState,
  completePlannerTask,
  completePlannerUnlockQuiz,
  getPlannerDayProgression,
  getPlannerNextUnlockCandidateIndex,
  getPlannerSessionLabel,
  isPlannerDayLockEnabled,
  isPlannerMemoryReviewTask,
  isPlannerTaskCompleted,
  isPlannerTaskPending,
  isPlannerTaskRecheckPending,
  preparePlannerMemoryReviewNavigation,
  reopenPlannerTask,
  uncompletePlannerTask,
} from "../utils/plannerScheduleProgress";
import { buildPlannerUnlockQuizRequest } from "../utils/plannerUnlockQuiz";

function PlannerTreeUnavailable() {
  return (
    <p className="empty-state" role="alert">
      The visual schedule couldn’t load. Check your connection, then refresh the page.
    </p>
  );
}

// The graph library is large, so it loads only when a student opens this view.
const PlannerScheduleTree = lazy(() => import("./PlannerScheduleTree")
  .catch(() => ({ default: PlannerTreeUnavailable })));
const PlannerWorkloadBoard = lazy(() => import("./PlannerWorkloadBoard")
  .catch(() => ({ default: PlannerTreeUnavailable })));

const SCHEDULE_VIEWS = [
  { icon: <List aria-hidden="true" size={15} />, id: "list", label: "List" },
  { icon: <Network aria-hidden="true" size={15} />, id: "tree", label: "Visualize" },
  { icon: <ChartColumn aria-hidden="true" size={15} />, id: "workload", label: "Workload" },
];

export function PlannerDayLock({ choice, disabled, onChange }) {
  const id = useId();
  const controlRef = useRef(null);
  const confirming = choice === "confirming";
  const locked = choice === "on";

  useEffect(() => {
    if (!confirming) return;
    const dismissOutside = (event) => {
      if (!controlRef.current?.contains(event.target)) onChange("off");
    };
    // Wait for the click to finish so dismissing cannot enable Generate mid-press.
    document.addEventListener("click", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("click", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [confirming, onChange]);

  const cancel = () => {
    onChange("off");
    document.getElementById(id)?.focus({ preventScroll: true });
  };

  return (
    <div
      className="planner-day-lock"
      ref={controlRef}
      onKeyDown={(event) => {
        if (confirming && event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <label htmlFor={id}>Lock next day’s tasks</label>
      <WarmTooltip
        content={(
          <span className="planner-day-lock-hint">
            Future tasks stay locked until their scheduled date. Finish the previous study day and pass a quiz to unlock the next day early.
          </span>
        )}
        delay={200}
        disabled={confirming}
        inkColor="var(--text)"
        surfaceColor="var(--planner-lock-surface, var(--surface-strong))"
      >
        <button aria-label="How the task lock works" className="planner-day-lock-info" type="button">
          <Info aria-hidden="true" size={15} />
        </button>
      </WarmTooltip>
      <SquishSwitch
        checked={locked}
        disabled={disabled || locked}
        id={id}
        onChange={(enabled) => {
          if (enabled && !locked) onChange(confirming ? "off" : "confirming");
        }}
        thumbColor="var(--text-muted)"
      />
      {confirming && (
        <div
          aria-describedby={id + "-description"}
          aria-labelledby={id + "-title"}
          className="planner-day-lock-confirmation"
          role="alertdialog"
        >
          <strong id={id + "-title"}>Are you sure?</strong>
          <p id={id + "-description"}>
            You can’t turn this lock off until you finish this schedule and start a new one.
          </p>
          <div className="planner-day-lock-actions">
            <button autoFocus className="secondary-btn" onClick={cancel} type="button">Cancel</button>
            <button onClick={() => onChange("on")} type="button">Lock tasks</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function PlannerScheduleDay({
  completed,
  dayIndex,
  isUnlockCandidate,
  item,
  onComplete,
  onOpenMemoryReview = () => {},
  onReschedule,
  onUnlock,
  schedule,
  scheduleStartDate,
  today,
}) {
  const progression = getPlannerDayProgression(
    schedule,
    completed,
    dayIndex,
    scheduleStartDate,
    today,
  );
  const lockedDate = formatScheduleDate(progression.dateKey);
  const dayNumber = Number.parseInt(item?.day, 10) || dayIndex + 1;
  const canShowUnlockQuiz = progression.canAttemptUnlockQuiz
    && isUnlockCandidate !== false;

  return (
    <div
      className={"day-card planner-day-card" + (progression.isLocked ? " is-locked" : "")}
      data-planner-date={progression.dateKey || undefined}
      tabIndex={-1}
    >
      <div className="day-title">
        <span>{formatScheduleDayHeading(item, dayIndex, scheduleStartDate)}</span>
        {progression.isLocked && (
          <span className="planner-day-lock-controls">
            <span className="planner-day-locked-badge">
              {lockedDate
                ? "Locked until " + lockedDate
                : "Locked until its scheduled day"}
            </span>
            {canShowUnlockQuiz && (
              <button
                aria-controls="planner-unlock-quiz-dialog"
                aria-haspopup="dialog"
                aria-label={"Take unlock quiz for Day " + dayNumber}
                className="planner-day-unlock-btn"
                onClick={() => onUnlock(dayIndex)}
                title={"Unlock Day " + dayNumber + " with a quiz"}
                type="button"
              >
                <LockOpen aria-hidden="true" size={14} />
              </button>
            )}
          </span>
        )}
      </div>
      {progression.isRevisionDay ? (
        <div className="task-chip revision">Revision block</div>
      ) : (
        item.tasks?.map((task, taskIndex) => {
          const memoryReviewTask = isPlannerMemoryReviewTask(task);
          const wasCompleted = isPlannerTaskCompleted(task, completed);
          const isRecheckPending = isPlannerTaskRecheckPending(task);
          const showCompletedState = wasCompleted && !isRecheckPending;
          const sessionLabel = getPlannerSessionLabel(task.time);

          return (
            <div
              className={
                "task-row planner-task-row"
                + (showCompletedState ? " is-completed" : "")
              }
              data-planner-day-index={dayIndex}
              data-planner-task-completed={showCompletedState ? "true" : "false"}
              data-planner-task-index={taskIndex}
              key={task.task + "-" + taskIndex}
              tabIndex={progression.isLocked ? -1 : 0}
            >
              <span className="planner-task-control-slot">
                {memoryReviewTask ? (
                  <button
                    aria-label={showCompletedState
                      ? "Redo memory recall session for " + task.task
                      : (isRecheckPending ? "Continue" : "Open")
                        + " memory recall session for " + task.task}
                    className={
                      "planner-memory-review-btn"
                      + (showCompletedState ? " is-redo" : " is-open")
                    }
                    disabled={progression.isLocked}
                    onClick={() => onOpenMemoryReview(dayIndex, taskIndex)}
                    title={showCompletedState
                      ? "Redo this memory recall session"
                      : isRecheckPending
                        ? "Continue this memory recall session"
                        : "Open this memory recall session"}
                    type="button"
                  >
                    {showCompletedState ? (
                      <RotateCcw aria-hidden="true" size={15} />
                    ) : (
                      <ArrowRight aria-hidden="true" size={16} />
                    )}
                  </button>
                ) : showCompletedState ? (
                  <button
                    aria-label={"Reschedule " + task.task}
                    className="planner-reschedule-btn"
                    disabled={progression.isLocked}
                    onClick={() => onReschedule(dayIndex, taskIndex)}
                    title={"Reschedule " + task.task}
                    type="button"
                  >
                    <RotateCcw aria-hidden="true" size={15} />
                  </button>
                ) : (
                  <input
                    aria-label={isRecheckPending
                      ? "Complete " + task.task + " again"
                      : "Mark " + task.task + " complete"}
                    checked={false}
                    disabled={progression.isLocked}
                    onChange={() => onComplete(dayIndex, taskIndex)}
                    type="checkbox"
                  />
                )}
              </span>
              {!showCompletedState && sessionLabel && (
                <span className="time-slot">{sessionLabel}</span>
              )}
              <span className={showCompletedState ? "task-chip done" : "task-chip"}>
                <span className="planner-task-label">{task.task}</span>
                {isRecheckPending && (
                  <span className="planner-already-completed-badge">
                    Already completed
                  </span>
                )}
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}

function countLabel(count, noun) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function getBacklogUnchangedMessage({ missedTaskCount, result }, canReplan) {
  switch (result) {
    case PLANNER_BACKLOG_RESULTS.NO_DAYS_LEFT:
      return "This plan has no days left, so nothing was moved."
        + (canReplan
          ? ` Choose New schedule to replan ${countLabel(missedTaskCount, "unfinished task")}.`
          : "");
    case PLANNER_BACKLOG_RESULTS.NO_DATES:
      return "This plan has no dates, so missed tasks can’t be found.";
    case PLANNER_BACKLOG_RESULTS.KEPT_FOR_UNLOCK:
      return "Nothing was moved. Moving your missed work would lock a day you unlocked with a quiz.";
    default:
      return "No missed tasks to recover. Only unfinished tasks from past days are moved.";
  }
}

function Timetable({
  shareAction,
  onClearSchedule,
  onAttendExam,
  academicProfile = {},
  academicProfileDataId = "",
  subjects,
  schedule,
  setSchedule,
  completed,
  setCompleted,
  scheduleStartDate,
  setScheduleStartDate,
  canManageSchedule = true,
  onOpenMemoryReview = () => {},
  onOpenSubjects = () => {},
  onRequestParentAccess,
  onShortcutActionHandled = () => {},
  shortcutAction = "",
}) {
  const [examDate, setExamDate] = useState("");
  const [planMode, setPlanMode] = useState("balanced");
  const [draftDayLock, setDraftDayLock] = useState("off");
  const [draftExclusions, setDraftExclusions] = useState(null);
  const subjectNames = useMemo(() => normalizeSubjectNames(subjects), [subjects]);
  const savedExclusions = schedule[0]?.excludedSubjectNames;
  const exclusions = useMemo(() => {
    const names = draftExclusions ?? normalizeSubjectNames(savedExclusions);
    const excluded = new Set(names.map(name => name.toLocaleLowerCase()));
    return subjectNames.filter(name => excluded.has(name.toLocaleLowerCase()));
  }, [draftExclusions, savedExclusions, subjectNames]);
  const includedCount = subjectNames.length - exclusions.length;
  const [loading, setLoading] = useState(false);
  const [previousSchedule, setPreviousSchedule] = useState(null);
  const [lastAction, setLastAction] = useState(null); // "rebalance" | "backlog"
  const [showGenerateForm, setShowGenerateForm] = useState(schedule.length === 0);
  const [showReorderDialog, setShowReorderDialog] = useState(false);
  const scheduleComplete = getScheduleCompletion(schedule, completed).complete;
  const canChooseDayLock = showGenerateForm && canManageSchedule && (!schedule.length || scheduleComplete);
  const confirmingDayLock = canChooseDayLock && draftDayLock === "confirming";
  // Replanning unfinished tasks keeps the original schedule's lock.
  const lockNextDayTasks = canChooseDayLock ? draftDayLock === "on" : isPlannerDayLockEnabled(schedule);
  const [today, setToday] = useState(() => new Date());
  const [scheduleView, setScheduleView] = useState("list");
  const [unlockQuizTarget, setUnlockQuizTarget] = useState(null);
  const academicProfileIdRef = useRef(academicProfileDataId);
  const completedRef = useRef(completed);
  const scheduleRef = useRef(schedule);
  const scheduleStartDateRef = useRef(scheduleStartDate);
  const subjectsRef = useRef(subjects);
  const todayRef = useRef(today);
  const timetableTopbarRef = useRef(null);
  const scheduleTreeRef = useRef(null);
  const reorderButtonRef = useRef(null);
  const scheduleUndoRef = useRef(null);
  const canManageScheduleRef = useRef(canManageSchedule);

  academicProfileIdRef.current = academicProfileDataId;
  completedRef.current = completed;
  scheduleRef.current = schedule;
  scheduleStartDateRef.current = scheduleStartDate;
  subjectsRef.current = subjects;
  todayRef.current = today;
  canManageScheduleRef.current = canManageSchedule;

  const requestParentAccess = useCallback(() => {
    onRequestParentAccess?.();
    toast.info("A parent PIN is needed to create or change the schedule.", {
      toastId: "planner-parent-access",
    });
  }, [onRequestParentAccess]);

  useEffect(() => {
    if (schedule.length === 0) {
      setShowGenerateForm(true);
      setShowReorderDialog(false);
    }
  }, [schedule.length]);

  useEffect(() => {
    const pendingUndo = scheduleUndoRef.current;
    if (
      pendingUndo
      && (
        schedule !== pendingUndo.appliedSchedule
        || completed !== pendingUndo.completed
        || subjects !== pendingUndo.subjects
        || scheduleStartDate !== pendingUndo.scheduleStartDate
        || academicProfileDataId !== pendingUndo.profileId
        || !canManageSchedule
      )
    ) {
      scheduleUndoRef.current = null;
      toast.dismiss(pendingUndo.toastId);
    }
  }, [academicProfileDataId, canManageSchedule, completed, schedule, scheduleStartDate, subjects]);

  useEffect(() => () => {
    const pendingUndo = scheduleUndoRef.current;
    scheduleUndoRef.current = null;
    if (pendingUndo) toast.dismiss(pendingUndo.toastId);
  }, []);

  useEffect(() => subscribeToLocalDateChanges(setToday), []);

  useEffect(() => {
    if (!canChooseDayLock) setDraftDayLock("off");
  }, [canChooseDayLock]);

  const activeUnlockProgression = unlockQuizTarget
    ? getPlannerDayProgression(
        schedule,
        completed,
        unlockQuizTarget.dayIndex,
        scheduleStartDate,
        today,
      )
    : null;
  const activeUnlockContext = activeUnlockProgression?.quizContext || null;
  const nextUnlockCandidateDayIndex = getPlannerNextUnlockCandidateIndex(
    schedule,
    completed,
    scheduleStartDate,
    today,
  );

  useEffect(() => {
    if (!unlockQuizTarget || !activeUnlockProgression) return;

    const contextMatches = activeUnlockContext
      ? activeUnlockContext.targetDayKey === unlockQuizTarget.targetDayKey
        && activeUnlockContext.sourceDayKey === unlockQuizTarget.sourceDayKey
        && activeUnlockContext.sourceTaskSignature === unlockQuizTarget.sourceTaskSignature
      : !unlockQuizTarget.sourceDayKey && !unlockQuizTarget.sourceTaskSignature;
    const naturallyUnlocked = !activeUnlockProgression.isLocked
      && !activeUnlockProgression.isQuizUnlocked;

    if (
      unlockQuizTarget.academicProfileDataId !== academicProfileDataId
      || unlockQuizTarget.dayIndex !== nextUnlockCandidateDayIndex
      || !contextMatches
      || naturallyUnlocked
    ) {
      setUnlockQuizTarget(null);
    }
  }, [
    academicProfileDataId,
    activeUnlockContext,
    activeUnlockProgression,
    nextUnlockCandidateDayIndex,
    unlockQuizTarget,
  ]);

  const openUnlockQuiz = (dayIndex) => {
    const candidateDayIndex = getPlannerNextUnlockCandidateIndex(
      scheduleRef.current,
      completedRef.current,
      scheduleStartDateRef.current,
      todayRef.current,
    );
    if (dayIndex !== candidateDayIndex) return;

    const progression = getPlannerDayProgression(
      scheduleRef.current,
      completedRef.current,
      dayIndex,
      scheduleStartDateRef.current,
      todayRef.current,
    );
    const context = progression.quizContext;
    if (!progression.canAttemptUnlockQuiz || !context) return;

    setUnlockQuizTarget({
      academicProfileDataId: academicProfileIdRef.current,
      dayIndex,
      sourceDayKey: context?.sourceDayKey || "",
      sourceTaskSignature: context?.sourceTaskSignature || "",
      targetDayKey: context?.targetDayKey || "index:" + dayIndex,
    });
  };

  const generateUnlockQuiz = async (topicDetails = "") => {
    const target = unlockQuizTarget;
    const requestProfileId = academicProfileIdRef.current;
    const currentProgression = target
      ? getPlannerDayProgression(
          scheduleRef.current,
          completedRef.current,
          target.dayIndex,
          scheduleStartDateRef.current,
          todayRef.current,
        )
      : null;
    const context = currentProgression?.quizContext;
    const currentCandidateDayIndex = getPlannerNextUnlockCandidateIndex(
      scheduleRef.current,
      completedRef.current,
      scheduleStartDateRef.current,
      todayRef.current,
    );
    const contextMatches = Boolean(
      target
      && context
      && target.academicProfileDataId === requestProfileId
      && target.targetDayKey === context.targetDayKey
      && target.sourceDayKey === context.sourceDayKey
      && target.sourceTaskSignature === context.sourceTaskSignature,
    );

    if (
      !contextMatches
      || !currentProgression?.canAttemptUnlockQuiz
      || target.dayIndex !== currentCandidateDayIndex
    ) {
      throw new Error("This schedule changed. Close the quiz and open the unlock button again.");
    }

    try {
      const quizRequest = buildPlannerUnlockQuizRequest(context, topicDetails);
      const payload = await api.generateQuiz({
        limit: PLANNER_UNLOCK_QUIZ_QUESTION_COUNT,
        subjectName: quizRequest.subjectName,
        topic: quizRequest.topic,
      }, {
        academicProfileId: requestProfileId,
        headers: { "Idempotency-Key": createAiIdempotencyKey() },
        timeoutMs: 120000,
      });

      const latestProgression = getPlannerDayProgression(
        scheduleRef.current,
        completedRef.current,
        target.dayIndex,
        scheduleStartDateRef.current,
        todayRef.current,
      );
      const latestContext = latestProgression.quizContext;
      const latestCandidateDayIndex = getPlannerNextUnlockCandidateIndex(
        scheduleRef.current,
        completedRef.current,
        scheduleStartDateRef.current,
        todayRef.current,
      );
      if (
        academicProfileIdRef.current !== requestProfileId
        || target.dayIndex !== latestCandidateDayIndex
        || latestContext?.targetDayKey !== target.targetDayKey
        || latestContext?.sourceDayKey !== target.sourceDayKey
        || latestContext?.sourceTaskSignature !== target.sourceTaskSignature
      ) {
        throw new Error("The planner changed while the quiz was loading. Open the unlock button again.");
      }

      return payload.questions || [];
    } catch (error) {
      throw new Error(getAiRequestErrorMessage(
        error,
        "Could not generate the planner unlock quiz.",
      ));
    }
  };

  const completeUnlockQuiz = (quizResult) => {
    const target = unlockQuizTarget;
    if (
      !target
      || target.academicProfileDataId !== academicProfileIdRef.current
    ) {
      return false;
    }

    const currentSchedule = scheduleRef.current;
    const progression = getPlannerDayProgression(
      currentSchedule,
      completedRef.current,
      target.dayIndex,
      scheduleStartDateRef.current,
      todayRef.current,
    );
    const context = progression.quizContext;
    const currentCandidateDayIndex = getPlannerNextUnlockCandidateIndex(
      currentSchedule,
      completedRef.current,
      scheduleStartDateRef.current,
      todayRef.current,
    );
    const contextMatches = Boolean(
      context
      && context.targetDayKey === target.targetDayKey
      && context.sourceDayKey === target.sourceDayKey
      && context.sourceTaskSignature === target.sourceTaskSignature,
    );

    if (
      !contextMatches
      || !progression.canAttemptUnlockQuiz
      || target.dayIndex !== currentCandidateDayIndex
    ) {
      return false;
    }

    const update = completePlannerUnlockQuiz(
      currentSchedule,
      completedRef.current,
      target.dayIndex,
      quizResult,
      {
        now: new Date(),
        scheduleStartDate: scheduleStartDateRef.current,
        today: todayRef.current,
      },
    );
    if (!update.unlocked) return false;

    scheduleRef.current = update.schedule;
    setSchedule(update.schedule);
    toast.success(
      "Day " + context.targetDayNumber + " unlocked with " + update.score + "/10.",
      { toastId: "planner-day-quiz-unlocked-" + context.targetDayKey },
    );
    return true;
  };

  const getBacklogTasks = useCallback(() => {
    const backlog = [];

    schedule.forEach((day) => {
      day.tasks?.forEach((task) => {
        if (isPlannerTaskPending(task, completed)) {
          backlog.push(task);
        }
      });
    });

    return backlog;
  }, [completed, schedule]);

  const generate = useCallback(() => {
    if (loading || confirmingDayLock) return;
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }
    if (!examDate || !includedCount) {
      toast.error("Choose at least one subject and an exam date.", {
        toastId: "planner-missing-inputs",
      });
      return;
    }

    setLoading(true);

    setTimeout(() => {
      let { days, startDate } = getScheduleGenerationWindow(examDate, new Date());

      if (days < 1) {
        setLoading(false);
        toast.error("Choose an exam date with at least one study day available.", {
          toastId: "planner-future-date",
        });
        return;
      }

      if (days > 30) {
        toast.info("The planner limits schedules to 30 days for performance.", {
          toastId: "planner-day-limit",
        });
        days = 30;
      }

      const backlog = getBacklogTasks();
      const result = generateSchedule(subjects, days, backlog, {
        excludedSubjectNames: exclusions,
        planMode,
        startDate,
      });
      if (!result.length) {
        setLoading(false);
        toast.error("Add chapters or topics to a selected subject before generating a schedule.");
        return;
      }
      result[0] = { ...result[0], momentumToken: crypto.randomUUID(), lockNextDayTasks };

      setUnlockQuizTarget(null);
      setDraftExclusions(null);
      setSchedule(result);
      setScheduleStartDate?.(startDate);
      setLoading(false);
      setPreviousSchedule(null);
      setShowGenerateForm(false);
      toast.success("Timetable generated.", {
        toastId: "planner-generated",
        ...(scheduleView === "list" && {
          actionLabel: "Visualize",
          onAction: () => setScheduleView("tree"),
        }),
      });

      const audio = new Audio(successSound);
      audio.play().catch(() => {});
    }, 450);
  }, [
    canManageSchedule,
    confirmingDayLock,
    examDate,
    exclusions,
    getBacklogTasks,
    includedCount,
    loading,
    lockNextDayTasks,
    planMode,
    requestParentAccess,
    scheduleView,
    setSchedule,
    setScheduleStartDate,
    subjects,
  ]);

  useEffect(() => {
    window.plannerActions = { generate };

    const pendingRequest = window.plannerAutoGenerateRequested;
    if (pendingRequest) window.plannerAutoGenerateRequested = null;
    if (
      pendingRequest
      && (!pendingRequest.academicProfileId
        || pendingRequest.academicProfileId === academicProfileDataId)
    ) {
      window.setTimeout(generate, 350);
    }

    return () => {
      delete window.plannerActions;
    };
  }, [academicProfileDataId, generate]);

  const toggleComplete = useCallback((dayIndex, taskIndex) => {
    const nextState = completePlannerTask(
      schedule,
      completed,
      dayIndex,
      taskIndex,
    );

    if (nextState.schedule !== schedule) setSchedule(nextState.schedule);
    if (nextState.completed !== completed) setCompleted(nextState.completed);
  }, [completed, schedule, setCompleted, setSchedule]);

  const showToday = useCallback(() => {
    if (scheduleTreeRef.current) {
      scheduleTreeRef.current.focusToday();
      return;
    }
    const todayCard = document.querySelector(
      `.planner-day-card[data-planner-date="${toLocalDateKey(today)}"]`,
    );
    if (todayCard instanceof HTMLElement) {
      todayCard.scrollIntoView({ behavior: "smooth", block: "center" });
      todayCard.focus({ preventScroll: true });
    } else {
      toast.info("Today's schedule card is not in this plan.", {
        toastId: "planner-shortcut-today-missing",
      });
    }
  }, [today]);

  useEffect(() => {
    const handlePlannerKeyboardShortcut = (event) => {
      if (
        event.defaultPrevented
        || event.repeat
        || event.altKey
        || event.ctrlKey
        || event.metaKey
        || event.shiftKey
        || isEditableShortcutTarget(event.target)
        || unlockQuizTarget
        || confirmingDayLock
        || showReorderDialog
      ) return;

      const key = event.key.toLowerCase();
      if (key === "n") {
        // The form sits behind the full-screen tree, so it could not be seen.
        if (document.querySelector("dialog.planner-tree-dialog[open]")) return;
        event.preventDefault();
        if (!canManageSchedule) {
          requestParentAccess();
          return;
        }
        setShowGenerateForm(true);
        window.requestAnimationFrame(() => {
          timetableTopbarRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          timetableTopbarRef.current?.querySelector("input, select")?.focus({ preventScroll: true });
        });
        return;
      }

      if (key === "t") {
        event.preventDefault();
        showToday();
        return;
      }

      if (key === "c") {
        event.preventDefault();
        const focusedTile = document.activeElement?.closest?.(
          '.planner-tree-task[data-planner-can-complete="true"], .workload-task[data-planner-can-complete="true"]',
        );
        if (focusedTile) {
          focusedTile.click();
          return;
        }
        const focusedTask = document.activeElement?.closest?.(".planner-task-row");
        const dayIndex = Number.parseInt(focusedTask?.dataset.plannerDayIndex || "", 10);
        const taskIndex = Number.parseInt(focusedTask?.dataset.plannerTaskIndex || "", 10);
        const canComplete = focusedTask
          && focusedTask.dataset.plannerTaskCompleted !== "true"
          && focusedTask.querySelector('input[type="checkbox"]:not([disabled])');
        if (canComplete && Number.isInteger(dayIndex) && Number.isInteger(taskIndex)) {
          toggleComplete(dayIndex, taskIndex);
        } else {
          toast.info("Focus an incomplete planner task, then press C.", {
            toastId: "planner-shortcut-focus-task",
          });
        }
      }
    };

    document.addEventListener("keydown", handlePlannerKeyboardShortcut);
    return () => document.removeEventListener("keydown", handlePlannerKeyboardShortcut);
  }, [
    canManageSchedule,
    confirmingDayLock,
    requestParentAccess,
    showReorderDialog,
    showToday,
    toggleComplete,
    unlockQuizTarget,
  ]);

  useEffect(() => {
    if (!shortcutAction) return undefined;

    const actionFrame = window.requestAnimationFrame(() => {
      if (shortcutAction === "new") {
        if (!canManageSchedule) {
          requestParentAccess();
        } else {
          setShowGenerateForm(true);
          window.requestAnimationFrame(() => {
            timetableTopbarRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            timetableTopbarRef.current?.querySelector("input, select")?.focus({ preventScroll: true });
          });
        }
      } else if (shortcutAction === "today") {
        showToday();
      }
      onShortcutActionHandled();
    });

    return () => window.cancelAnimationFrame(actionFrame);
  }, [
    canManageSchedule,
    onShortcutActionHandled,
    requestParentAccess,
    shortcutAction,
    showToday,
  ]);

  const handleRescheduleTask = (dayIndex, taskIndex) => {
    const updatedSchedule = reopenPlannerTask(
      schedule,
      completed,
      dayIndex,
      taskIndex,
    );
    if (updatedSchedule !== schedule) setSchedule(updatedSchedule);
  };

  const handleUncompleteTask = (dayIndex, taskIndex) => {
    setCompleted(uncompletePlannerTask(schedule, completed, dayIndex, taskIndex));
  };

  const handleOpenMemoryReview = (dayIndex, taskIndex) => {
    const navigation = preparePlannerMemoryReviewNavigation(
      schedule,
      completed,
      dayIndex,
      taskIndex,
    );
    if (!navigation.task) return;
    if (navigation.schedule !== schedule) setSchedule(navigation.schedule);
    onOpenMemoryReview(navigation.task);
  };

  const explainClearSchedule = () => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }
    toast.info("Hold the button to clear this schedule. Completed work stays in Analytics, and your subjects and recall checks stay saved.", {
      toastId: "planner-clear-hint",
    });
  };

  const handleClearSchedule = async () => {
    if (loading) return;
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }

    if (onClearSchedule) {
      setLoading(true);
      try { await onClearSchedule(); }
      catch (error) {
        toast.error(error.message || 'Could not clear your schedule. Your progress is unchanged.');
        return;
      } finally { setLoading(false); }
    }
    const clearedState = clearPlannerScheduleState({
      completed,
      schedule,
      scheduleStartDate,
    });

    setUnlockQuizTarget(null);
    setDraftDayLock("off");
    setSchedule(clearedState.schedule);
    setCompleted(clearedState.completed);
    setScheduleStartDate?.(clearedState.scheduleStartDate);
    setExamDate("");
    setDraftExclusions(null);
    setPreviousSchedule(null);
    setLastAction(null);
    setShowGenerateForm(true);
    toast.success("Schedule cleared. Completed work is saved in Analytics history. Subjects and Recall Session checks remain saved.", {
      toastId: "planner-cleared",
    });
  };

  const downloadPDF = async () => {
    const element = document.getElementById("timetable");
    if (!element) return;

    const originalMaxHeight = element.style.maxHeight;
    const originalOverflowY = element.style.overflowY;
    const originalPaddingRight = element.style.paddingRight;

    element.style.maxHeight = "none";
    element.style.overflowY = "visible";
    element.style.paddingRight = "0";

    try {
      const canvas = await html2canvas(element, {
        // The export always shows the full list, even while the tree is on screen.
        onclone: (clonedDocument) => {
          clonedDocument.querySelector(".planner-schedule-list")?.removeAttribute("hidden");
        },
      });
      const imageData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const imageWidth = 190;
      const imageHeight = (canvas.height * imageWidth) / canvas.width;

      pdf.addImage(imageData, "PNG", 10, 10, imageWidth, imageHeight);
      pdf.save("StudyPlan.pdf");
      toast.success("PDF exported.", {
        toastId: "planner-pdf-exported",
      });
    } catch {
      toast.error("Failed to export PDF.");
    } finally {
      element.style.maxHeight = originalMaxHeight;
      element.style.overflowY = originalOverflowY;
      element.style.paddingRight = originalPaddingRight;
    }
  };

  const handleMissedTasks = () => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }

    const recovery = recoverPlannerBacklog(schedule, completed, { scheduleStartDate, today });
    if (!recovery.changed) {
      toast.info(getBacklogUnchangedMessage(recovery, subjects.length > 0), {
        toastId: "planner-backlog-unchanged",
      });
      return;
    }

    setUnlockQuizTarget(null);
    setPreviousSchedule(schedule);
    setLastAction("backlog");
    setSchedule(recovery.schedule);
    toast.success(
      `Moved ${countLabel(recovery.movedTaskCount, "missed task")} forward`
        + (recovery.destinationDayCount > 1 ? ` across ${recovery.destinationDayCount} days.` : "."),
      { toastId: "planner-backlog-recovered" },
    );
  };

  const rebalanceSchedule = () => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }
    setUnlockQuizTarget(null);
    setPreviousSchedule(structuredClone(schedule));
    setLastAction("rebalance");
    const updated = structuredClone(schedule);

    updated.forEach((day) => {
      if (day.tasks?.length > 4) {
        const overflow = day.tasks.slice(4);
        day.tasks = day.tasks.slice(0, 4);
        const nextOpenDay = updated.find((item) => item.tasks.length < 3);
        if (nextOpenDay) nextOpenDay.tasks.push(...overflow);
      }
    });

    setSchedule(updated);
    toast.success("Schedule rebalanced.", {
      toastId: "planner-rebalanced",
    });
  };

  const requestReorderSchedule = () => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }
    if (scheduleComplete) return;
    setShowReorderDialog(true);
  };

  /** Saves a changed plan. Undo stays available until anything else in the planner changes. */
  const applyScheduleWithUndo = (nextSchedule, { message, previous = scheduleRef.current, undoneMessage }) => {
    const previousUndo = scheduleUndoRef.current;
    scheduleUndoRef.current = null;
    if (previousUndo) toast.dismiss(previousUndo.toastId);

    setUnlockQuizTarget(null);
    setPreviousSchedule(null);
    setLastAction(null);
    scheduleRef.current = nextSchedule;
    setSchedule(nextSchedule);

    const profileId = academicProfileIdRef.current;
    const completedAtApply = completedRef.current;
    const subjectsAtApply = subjectsRef.current;
    const startDateAtApply = scheduleStartDateRef.current;
    const undoToken = Symbol("planner-schedule-undo");
    const toastId = toast.success(message, {
      actionLabel: "Undo",
      autoClose: 7000,
      onAction: () => {
        const pendingUndo = scheduleUndoRef.current;
        if (
          pendingUndo?.token !== undoToken
          || scheduleRef.current !== nextSchedule
          || completedRef.current !== completedAtApply
          || subjectsRef.current !== subjectsAtApply
          || scheduleStartDateRef.current !== startDateAtApply
          || academicProfileIdRef.current !== profileId
          || !canManageScheduleRef.current
        ) return;

        scheduleUndoRef.current = null;
        scheduleRef.current = previous;
        setSchedule(previous);
        toast.success(undoneMessage, { toastId: "planner-change-undone" });
      },
      onClose: () => {
        if (scheduleUndoRef.current?.token === undoToken) scheduleUndoRef.current = null;
      },
    });
    scheduleUndoRef.current = {
      appliedSchedule: nextSchedule,
      completed: completedAtApply,
      profileId,
      scheduleStartDate: startDateAtApply,
      subjects: subjectsAtApply,
      toastId,
      token: undoToken,
    };
  };

  const applyWorkloadChange = (nextSchedule, message) => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }
    applyScheduleWithUndo(nextSchedule, { message, undoneMessage: "Your plan is back as it was." });
  };

  const applyScheduleReorder = (mode) => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }

    const currentSchedule = scheduleRef.current;
    let result;
    let previousScheduleSnapshot;
    try {
      result = reorderPlannerSchedule(
        currentSchedule,
        completedRef.current,
        subjects,
        {
          mode,
          scheduleStartDate: scheduleStartDateRef.current,
        },
      );
      if (result.changed) previousScheduleSnapshot = structuredClone(currentSchedule);
    } catch {
      toast.error("Could not reorder the schedule. Your existing plan was not changed.", {
        toastId: "planner-reorder-failed",
      });
      return;
    }

    setShowReorderDialog(false);
    if (!result.changed) {
      toast.info("Your unfinished subject tasks are already in that order.", {
        toastId: "planner-reorder-unchanged",
      });
      return;
    }

    applyScheduleWithUndo(result.schedule, {
      message: mode === PLANNER_SCHEDULE_REORDER_MODES.PRIORITY
        ? "Unfinished tasks reordered by difficulty."
        : "Unfinished tasks reordered by saved syllabus order.",
      previous: previousScheduleSnapshot,
      undoneMessage: "Reorder undone.",
    });
  };

  const handleUndo = () => {
    if (!canManageSchedule) {
      requestParentAccess();
      return;
    }
    if (previousSchedule) {
      scheduleRef.current = previousSchedule;
      setSchedule(previousSchedule);
      setPreviousSchedule(null);
      setLastAction(null);
      toast.success("Changes undone successfully.", {
        toastId: "planner-undone",
      });
    }
  };

  if (subjects.length === 0 && schedule.length === 0) {
    return (
      <section className="planner-empty-schedule">
        <div className="planner-subjects-empty is-standalone" role="note">
          <div>
            <h3>Add a subject first</h3>
            <p>Your schedule uses the chapters and difficulty saved on the Subjects page.</p>
          </div>
          <button className="secondary-btn action-btn" onClick={onOpenSubjects} type="button">
            Add subject
          </button>
        </div>
      </section>
    );
  }

  const openView = schedule.length > 0 ? scheduleView : "list";

  return (
    <section className={`card schedule-card${schedule.length === 0 ? " is-unplanned" : ""}`}>
      {schedule.length > 0 && (
        <div className="schedule-card-header">
          <div className="schedule-card-copy">
            <h2>Study schedule</h2>
            {!scheduleComplete && (
              <p className="card-subtext">
                {isPlannerDayLockEnabled(schedule)
                  ? "Future tasks unlock on schedule or when you pass a quiz."
                  : "You can check off tasks for any day now."}
              </p>
            )}
          </div>
          <div className="schedule-card-actions">
            <div aria-label="Schedule view" className="planner-view-switch" role="group">
              {SCHEDULE_VIEWS.map(({ icon, id, label }) => (
                <button
                  aria-pressed={scheduleView === id}
                  className="secondary-btn action-btn planner-header-btn"
                  key={id}
                  onClick={() => setScheduleView(id)}
                  type="button"
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>
            <HoldButton
              className="secondary-btn action-btn planner-header-btn"
              disabled={loading}
              doneLabel="Clearing…"
              icon={<Trash2 aria-hidden="true" size={15} />}
              onHold={handleClearSchedule}
              onTap={explainClearSchedule}
              size="sm"
            >
              Clear schedule
            </HoldButton>
          </div>
        </div>
      )}

      <div className="timetable-topbar" ref={timetableTopbarRef}>
        {showGenerateForm ? (
          !canManageSchedule ? (
            <div className="planner-parent-lock" role="status">
              <div>
                <strong>Grown-up setup needed</strong>
                <p>A parent can enter the Parent PIN to create this learning schedule.</p>
              </div>
              <button className="action-btn" onClick={requestParentAccess} type="button">
                Open Parent Corner
              </button>
            </div>
          ) : (
          <>
            <fieldset className="planner-subject-picker" disabled={loading}>
              <legend>Subjects to include</legend>
              <div className="planner-subject-summary">
                <span aria-live="polite">{includedCount ? `${includedCount} of ${subjectNames.length} selected` : "Select at least one subject"}</span>
                <button type="button" onClick={() => setDraftExclusions(exclusions.length ? [] : subjectNames)}>
                  {exclusions.length ? "Select all" : "Clear all"}
                </button>
              </div>
              <div className="planner-subject-options">
                {subjectNames.map(name => (
                  <label key={name}>
                    <input type="checkbox" checked={!exclusions.includes(name)}
                      onChange={event => setDraftExclusions(event.target.checked
                        ? exclusions.filter(item => item !== name) : [...exclusions, name])} />
                    <span>{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className={`form-grid planner-target-grid${canChooseDayLock ? " has-day-lock" : ""}`}>
              <label className="field-stack compact-field">
                Exam date
                <input disabled={loading} onChange={(event) => setExamDate(event.target.value)} type="date" value={examDate} />
              </label>

              <label className="field-stack compact-field">
                Exam strategy
                <select disabled={loading} onChange={(event) => setPlanMode(event.target.value)} value={planMode}>
                  <option value="balanced">Balanced coverage</option>
                  <option value="high-priority">High priority first</option>
                  <option value="revision-heavy">Revision-heavy</option>
                  <option value="rapid">Rapid coverage</option>
                </select>
              </label>
            </div>

            {canChooseDayLock && (
              <PlannerDayLock choice={draftDayLock} disabled={loading} onChange={setDraftDayLock} />
            )}
            <div className="timetable-actions">
              <button className="action-btn" disabled={loading || confirmingDayLock || !includedCount} onClick={generate} type="button">
                {loading ? (
                  <span className="spinner" />
                ) : (
                  <>
                    <span className="desktop-only-text">Generate schedule</span>
                    <span className="mobile-only-text">Generate</span>
                  </>
                )}
              </button>
              {schedule.length > 0 && (
                <button
                  className="secondary-btn action-btn"
                  disabled={loading}
                  onClick={() => {
                    setDraftExclusions(null);
                    setShowGenerateForm(false);
                  }}
                  type="button"
                >
                  Cancel
                </button>
              )}
            </div>
          </>
          )
        ) : (
          <div className="timetable-actions">
            <button className="secondary-btn action-btn" onClick={downloadPDF} type="button" title="Export PDF" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}>
              <Download size={14} />
              <span>Export</span>
            </button>
            <button
              aria-controls="planner-reorder-dialog"
              aria-expanded={showReorderDialog}
              aria-haspopup="dialog"
              className="secondary-btn action-btn"
              disabled={scheduleComplete}
              onClick={requestReorderSchedule}
              ref={reorderButtonRef}
              type="button"
            >
              <ArrowDownUp aria-hidden="true" size={14} />
              Reorder
            </button>
            <button className="secondary-btn action-btn" disabled={scheduleComplete} onClick={rebalanceSchedule} type="button">
              Rebalance
            </button>
            {previousSchedule && lastAction === "rebalance" && (
              <button className="secondary-btn action-btn undo-btn" onClick={handleUndo} type="button" title="Undo rebalance">
                ↩ Undo
              </button>
            )}
            <button className="secondary-btn action-btn" disabled={scheduleComplete} onClick={handleMissedTasks} type="button">
              <span className="desktop-only-text">Recover backlog</span>
              <span className="mobile-only-text">Recover</span>
            </button>
            {previousSchedule && lastAction === "backlog" && (
              <button className="secondary-btn action-btn undo-btn" onClick={handleUndo} type="button" title="Undo backlog recovery">
                ↩ Undo
              </button>
            )}
            <button
              className="action-btn new-schedule-btn"
              onClick={() => {
                if (!canManageSchedule) {
                  requestParentAccess();
                  return;
                }
                if (!subjects.length) return onOpenSubjects?.();
                setShowGenerateForm(true);
              }}
              type="button"
            >
              <span className="desktop-only-text">{subjects.length ? "New schedule" : "Add subject"}</span>
              <span className="mobile-only-text">{subjects.length ? "New schedule" : "Add subject"}</span>
            </button>
            {shareAction}
          </div>
        )}
      </div>

      {scheduleComplete && (
        <div className="planner-complete-summary" role="status">
          <div><strong>Schedule complete · 100%</strong><p>All study tasks are finished. Your memory checks are available in Recall Session.</p></div>
          {onAttendExam && <button className="action-btn" onClick={onAttendExam} type="button">Attend exam</button>}
        </div>
      )}
      {openView === "workload" && (
        <Suspense fallback={<p className="empty-state" role="status">Opening your workload…</p>}>
          <PlannerWorkloadBoard
            canManage={canManageSchedule}
            completed={completed}
            key={schedule[0]?.momentumToken || "schedule"}
            onChange={applyWorkloadChange}
            onComplete={toggleComplete}
            onOpenMemoryReview={handleOpenMemoryReview}
            onRequestAccess={requestParentAccess}
            onUncomplete={handleUncompleteTask}
            ref={scheduleTreeRef}
            schedule={schedule}
            scheduleStartDate={scheduleStartDate}
            today={today}
          />
        </Suspense>
      )}
      {openView === "tree" && (
        <Suspense fallback={<p className="empty-state" role="status">Opening your visual schedule…</p>}>
          <PlannerScheduleTree
            completed={completed}
            key={schedule[0]?.momentumToken || "schedule"}
            onComplete={toggleComplete}
            onOpenMemoryReview={handleOpenMemoryReview}
            onReschedule={handleRescheduleTask}
            onUnlock={openUnlockQuiz}
            ref={scheduleTreeRef}
            schedule={schedule}
            scheduleStartDate={scheduleStartDate}
            today={today}
          />
        </Suspense>
      )}
      <div className="planner-schedule-list" hidden={openView !== "list"}>
        <div className="timetable" id="timetable">
          {schedule.length === 0 ? (
            <p className="empty-state">No timetable generated yet.</p>
          ) : (
            schedule.map((item, dayIndex) => (
              <PlannerScheduleDay
                completed={completed}
                dayIndex={dayIndex}
                isUnlockCandidate={dayIndex === nextUnlockCandidateDayIndex}
                item={item}
                key={item.day ?? dayIndex}
                onComplete={toggleComplete}
                onOpenMemoryReview={handleOpenMemoryReview}
                onReschedule={handleRescheduleTask}
                onUnlock={openUnlockQuiz}
                schedule={schedule}
                scheduleStartDate={scheduleStartDate}
                today={today}
              />
            ))
          )}
        </div>
      </div>

      <PlannerScheduleReorderDialog
        busy={false}
        onApply={applyScheduleReorder}
        onClose={() => setShowReorderDialog(false)}
        open={showReorderDialog}
        returnFocusRef={reorderButtonRef}
      />

      {unlockQuizTarget && activeUnlockProgression && (
        <PlannerUnlockQuizDialog
          academicProfile={academicProfile}
          canAttempt={Boolean(
            activeUnlockProgression.canAttemptUnlockQuiz
            && unlockQuizTarget.dayIndex === nextUnlockCandidateDayIndex
          )}
          context={activeUnlockContext}
          onClose={() => setUnlockQuizTarget(null)}
          onGenerate={generateUnlockQuiz}
          hasScheduledDate={Boolean(activeUnlockProgression.dateKey)}
          onPassed={completeUnlockQuiz}
          sessionKey={[
            unlockQuizTarget.academicProfileDataId,
            unlockQuizTarget.targetDayKey,
            unlockQuizTarget.sourceDayKey,
            unlockQuizTarget.sourceTaskSignature,
          ].join("|")}
        />
      )}
    </section>
  );
}

export default Timetable;
