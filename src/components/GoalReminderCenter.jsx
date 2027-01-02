import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarClock,
  Check,
  Flag,
  EllipsisVertical,
  FileDown,
  GripVertical,
  ListOrdered,
  ListPlus,
  ListTodo,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "../utils/toast";
import GoalTodoIntro from "./GoalTodoIntro";
import TodoFocusQueue from "./TodoFocusQueue";
import { getAcademicProfileExamples } from "../utils/academicProfileExamples";
import { academicProfileStorageKey } from "../utils/academicProfileScope";
import { advanceFocusQueue, insertFocusTask, resolveFocusQueue } from "../utils/todoFocus";

import {
  OPEN_GOAL_REMINDER_EVENT,
  TOGGLE_GOAL_REMINDER_EVENT,
  clearPlannerCollection,
  createPlannerId,
  getLocalDateKey,
  getPlannerAttentionSummary,
  getTomorrowDateKey,
  normalizePlannerData,
  normalizePlannerSettings,
  postponeGoalToTomorrow,
} from "../utils/goalReminderStore";

const PRIORITY_LABELS = { low: "Low", medium: "Normal", high: "High" };
const CATEGORY_LABELS = { study: "Study", exam: "Exam", project: "Project", personal: "Personal" };
const BULK_CLEAR_ACTIONS = Object.freeze([
  { key: "goals", label: "Clear all goals", success: "All goals cleared." },
  { key: "todos", label: "Clear all to-do's", success: "All to-do's cleared." },
]);
const DRAWER_CLOSE_DURATION_MS = 280;

function createGoalDraft() {
  return {
    title: "",
    notes: "",
    targetDate: getTomorrowDateKey(),
    priority: "medium",
    category: "study",
  };
}

function formatDateLabel(dateKey) {
  if (!dateKey) return "No date";
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function getDateTone(dateKey, today, completed) {
  if (completed) return "complete";
  if (!dateKey) return "neutral";
  if (dateKey < today) return "overdue";
  if (dateKey === today) return "today";
  return "upcoming";
}

function sortPlannerItems(items, dateField) {
  return [...items].sort((left, right) => {
    if (left.completed !== right.completed) return left.completed ? 1 : -1;
    const leftDate = left[dateField] || "9999-12-31";
    const rightDate = right[dateField] || "9999-12-31";
    if (leftDate !== rightDate) return leftDate.localeCompare(rightDate);
    return String(left.createdAt).localeCompare(String(right.createdAt));
  });
}

function PlannerCheckbox({ checked, label, onChange }) {
  return (
    <label className="planner-item-checkbox" title={label}>
      <input aria-label={label} checked={checked} onChange={onChange} type="checkbox" />
      <span aria-hidden="true"><Check size={13} strokeWidth={3} /></span>
    </label>
  );
}

function DeleteConfirmation({ label, onCancel, onConfirm }) {
  return (
    <div className="planner-delete-confirm" role="group" aria-label={`Confirm deleting ${label}`}>
      <span>Delete?</span>
      <button aria-label={`Confirm delete ${label}`} className="planner-confirm-btn is-confirm" onClick={onConfirm} title="Confirm delete" type="button">
        <Check size={13} strokeWidth={3} />
      </button>
      <button aria-label="Cancel delete" className="planner-confirm-btn is-cancel" onClick={onCancel} title="Cancel" type="button">
        <X size={13} strokeWidth={3} />
      </button>
    </div>
  );
}

function EmptyPlannerState({ icon, title, detail }) {
  return (
    <div className="planner-empty-state">
      {icon}
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}

function GoalReminderCenter({ academicProfile = {}, academicProfileDataId, data, onDataChange, onOpen, onSettingsChange, settings }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const curriculumExamples = useMemo(
    () => getAcademicProfileExamples(academicProfile),
    [academicProfile]
  );
  const [goalDraft, setGoalDraft] = useState(createGoalDraft);
  const [goalComposerOpen, setGoalComposerOpen] = useState(false);
  const [todoDraft, setTodoDraft] = useState("");
  const focusKey = academicProfileStorageKey(academicProfileDataId, "todo-focus");
  const [focusState, setFocusState] = useState(() => {
    try { return focusKey && JSON.parse(localStorage.getItem(focusKey)); }
    catch { return null; }
  });
  const [focusOpen, setFocusOpen] = useState(() => Boolean(focusState?.active));
  const [dragging, setDragging] = useState("");
  const [exportingTodos, setExportingTodos] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [confirmBulkClear, setConfirmBulkClear] = useState("");
  const [now, setNow] = useState(() => new Date());
  const closeButtonRef = useRef(null);
  const closeTimerRef = useRef(null);
  const dialogRef = useRef(null);
  const bulkMenuButtonRef = useRef(null);
  const bulkMenuRef = useRef(null);
  const goalComposerButtonRef = useRef(null);
  const goalComposerRef = useRef(null);
  const goalTitleInputRef = useRef(null);
  const todoInputRef = useRef(null);

  const plannerData = useMemo(() => normalizePlannerData(data), [data]);
  const focus = useMemo(() => resolveFocusQueue(focusState, plannerData.todos), [focusState, plannerData.todos]);
  const focusTasks = useMemo(() => {
    const todos = new Map(plannerData.todos.map((todo) => [todo.id, todo]));
    return focus.ids.map((id) => todos.get(id));
  }, [focus.ids, plannerData.todos]);
  const plannerSettings = useMemo(() => normalizePlannerSettings(settings), [settings]);
  const today = useMemo(() => getLocalDateKey(now), [now]);
  const visibleGoals = useMemo(() => sortPlannerItems(
    plannerSettings.showCompleted ? plannerData.goals : plannerData.goals.filter((item) => !item.completed),
    "targetDate"
  ), [plannerData.goals, plannerSettings.showCompleted]);
  const visibleTodos = useMemo(() => [...(
    plannerSettings.showCompleted ? plannerData.todos : plannerData.todos.filter((item) => !item.completed)
  )].sort((left, right) => Number(left.completed) - Number(right.completed)), [plannerData.todos, plannerSettings.showCompleted]);
  const attentionSummary = useMemo(
    () => getPlannerAttentionSummary(plannerData, now),
    [now, plannerData],
  );
  const activeGoals = plannerData.goals.filter((item) => !item.completed).length;
  const openTodos = plannerData.todos.filter((item) => !item.completed).length;
  const hasPlannerItems = plannerData.goals.length > 0 || plannerData.todos.length > 0;
  const showUnifiedIntro = !plannerSettings.introCompleted.goals
    && !plannerSettings.introCompleted.todos
    && !hasPlannerItems;

  useEffect(() => {
    if (!open) return;
    const introWasStarted = plannerSettings.introCompleted.goals || plannerSettings.introCompleted.todos;
    const goals = introWasStarted || hasPlannerItems;
    const todos = introWasStarted || hasPlannerItems;
    if (goals === plannerSettings.introCompleted.goals && todos === plannerSettings.introCompleted.todos) return;
    onSettingsChange?.(normalizePlannerSettings({ ...plannerSettings, introCompleted: { goals, todos } }));
  }, [hasPlannerItems, onSettingsChange, open, plannerSettings]);

  const persistData = (next) => onDataChange?.(normalizePlannerData(next));
  const persistSettings = (next) => onSettingsChange?.(normalizePlannerSettings(next));
  const finishIntro = () => {
    persistSettings({
      ...plannerSettings,
      introCompleted: { goals: true, todos: true },
    });
    window.requestAnimationFrame(() => todoInputRef.current?.focus());
  };
  const closeGoalComposer = (restoreFocus = true) => {
    setGoalComposerOpen(false);
    if (restoreFocus) window.requestAnimationFrame(() => goalComposerButtonRef.current?.focus());
  };

  const openCenter = useCallback(() => {
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    onOpen?.();
    setConfirmDelete("");
    setConfirmBulkClear("");
    setBulkMenuOpen(false);
    setGoalComposerOpen(false);
    setClosing(false);
    setOpen(true);
  }, [onOpen]);

  const closeCenter = useCallback(() => {
    if (closeTimerRef.current !== null) return;
    setConfirmBulkClear("");
    setBulkMenuOpen(false);
    setGoalComposerOpen(false);
    setDragging("");
    setClosing(true);

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
      setClosing(false);
    }, reducedMotion ? 0 : DRAWER_CLOSE_DURATION_MS);
  }, []);

  const toggleCenter = useCallback(() => {
    if (open && !closing) closeCenter();
    else openCenter();
  }, [closeCenter, closing, open, openCenter]);

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  useEffect(() => {
    window.addEventListener(OPEN_GOAL_REMINDER_EVENT, openCenter);
    return () => window.removeEventListener(OPEN_GOAL_REMINDER_EVENT, openCenter);
  }, [openCenter]);

  useEffect(() => {
    window.addEventListener(TOGGLE_GOAL_REMINDER_EVENT, toggleCenter);
    return () => window.removeEventListener(TOGGLE_GOAL_REMINDER_EVENT, toggleCenter);
  }, [toggleCenter]);

  useEffect(() => {
    const refreshClock = () => setNow(new Date());
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshClock();
    };
    const interval = window.setInterval(refreshClock, 15_000);
    window.addEventListener("focus", refreshClock);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshClock);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    document.body.classList.add("goal-reminder-center-open");
    window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (goalComposerRef.current) return;
        if (bulkMenuRef.current) {
          event.preventDefault();
          setConfirmBulkClear("");
          setBulkMenuOpen(false);
          window.requestAnimationFrame(() => bulkMenuButtonRef.current?.focus());
          return;
        }
        event.preventDefault();
        closeCenter();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.classList.remove("goal-reminder-center-open");
      previousFocus?.focus?.();
    };
  }, [closeCenter, open]);

  useEffect(() => {
    if (!bulkMenuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (
        bulkMenuRef.current?.contains(event.target) ||
        bulkMenuButtonRef.current?.contains(event.target)
      ) return;
      setConfirmBulkClear("");
      setBulkMenuOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [bulkMenuOpen]);

  useEffect(() => {
    if (!goalComposerOpen) return undefined;
    window.requestAnimationFrame(() => goalTitleInputRef.current?.focus());

    const handlePointerDown = (event) => {
      if (
        goalComposerRef.current?.contains(event.target)
        || goalComposerButtonRef.current?.contains(event.target)
      ) return;
      setGoalComposerOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setGoalComposerOpen(false);
      window.requestAnimationFrame(() => goalComposerButtonRef.current?.focus());
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [goalComposerOpen]);

  const createGoal = (event) => {
    event.preventDefault();
    if (!goalDraft.title.trim() || !goalDraft.targetDate) {
      toast.warn("Add a goal title and target date.");
      return;
    }
    const nextGoal = {
      id: createPlannerId("goal"),
      ...goalDraft,
      title: goalDraft.title.trim(),
      notes: goalDraft.notes.trim(),
      completed: false,
      completedAt: "",
      createdAt: new Date().toISOString(),
      postponedCount: 0,
    };
    persistData({ ...plannerData, goals: [nextGoal, ...plannerData.goals] });
    setGoalDraft(createGoalDraft());
    closeGoalComposer();
    toast.success("Goal created.");
  };

  const createTodo = (event) => {
    event.preventDefault();
    if (!todoDraft.trim()) return;
    const nextTodo = {
      id: createPlannerId("todo"),
      title: todoDraft.trim(),
      completed: false,
      createdAt: new Date().toISOString(),
    };
    persistData({ ...plannerData, todos: [nextTodo, ...plannerData.todos] });
    setTodoDraft("");
  };

  const exportTodosAsPdf = async () => {
    if (exportingTodos || plannerData.todos.length === 0) return;
    const generatedAt = new Date();
    const todos = plannerData.todos;
    setExportingTodos(true);
    try {
      const { createTodoPdf } = await import("../utils/todoPdf.js");
      const pdf = createTodoPdf({ todos, generatedAt });
      pdf.save(`PrepMatrix_To_Do_${getLocalDateKey(generatedAt)}.pdf`);
      toast.success("To-do PDF exported.");
    } catch {
      toast.error("Could not export your to-do list. Please try again.");
    } finally {
      setExportingTodos(false);
    }
  };

  const toggleGoal = (goalId) => persistData({
    ...plannerData,
    goals: plannerData.goals.map((goal) => goal.id === goalId ? {
      ...goal,
      completed: !goal.completed,
      completedAt: goal.completed ? "" : new Date().toISOString(),
    } : goal),
  });

  const postponeGoal = (goalId) => {
    persistData({
      ...plannerData,
      goals: plannerData.goals.map((goal) => goal.id === goalId ? postponeGoalToTomorrow(goal) : goal),
    });
    toast.info("Goal moved to tomorrow.");
  };

  function saveFocus(value) {
    const next = resolveFocusQueue(value, plannerData.todos);
    setFocusState(next);
    if (focusKey) {
      try {
        if (next.ids.length) localStorage.setItem(focusKey, JSON.stringify(next));
        else localStorage.removeItem(focusKey);
      } catch { toast.warn("The focus queue could not be saved on this device."); }
    }
  }

  function showFocus(show) {
    setBulkMenuOpen(false);
    setGoalComposerOpen(false);
    setConfirmDelete("");
    setFocusOpen(show);
  }

  function moveTask(id, index) {
    saveFocus({ ...focus, ids: insertFocusTask(focus.ids, id, index) });
    showFocus(true);
  }

  function removeTask(id) {
    if (focus.ids.includes(id)) saveFocus({ ...focus, ids: focus.ids.filter((task) => task !== id) });
  }

  function dragTask(event, id) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-prepmatrix-todo", id);
    setDragging(id);
  }

  function dropTask(event, index) {
    event.preventDefault();
    event.stopPropagation();
    if (dragging && !focus.active && dragging === event.dataTransfer.getData("application/x-prepmatrix-todo")) {
      moveTask(dragging, index);
    }
    setDragging("");
  }

  function toggleTodo(todoId, inSession = false) {
    if (inSession) {
      saveFocus(advanceFocusQueue(focus));
      if (focus.ids.length === 1) toast.success(`Focus session complete. ${focus.done + 1} task${focus.done ? "s" : ""} done.`);
    } else removeTask(todoId);
    persistData({
      ...plannerData,
      todos: plannerData.todos.map((todo) => todo.id === todoId ? { ...todo, completed: !todo.completed } : todo),
    });
  }

  const deleteItem = (type, id) => {
    const key = type === "goal" ? "goals" : "todos";
    if (key === "todos") removeTask(id);
    persistData({ ...plannerData, [key]: plannerData[key].filter((item) => item.id !== id) });
    setConfirmDelete("");
  };

  const clearAllItems = (action) => {
    if (!plannerData[action.key].length) return;
    if (action.key === "todos") saveFocus({ ids: [] });

    persistData(clearPlannerCollection(plannerData, action.key));
    setConfirmDelete("");
    setConfirmBulkClear("");
    setBulkMenuOpen(false);
    window.requestAnimationFrame(() => bulkMenuButtonRef.current?.focus());
    toast.success(action.success);
  };

  const dueGoalCount = attentionSummary.dueGoals.length;
  const staleTodoCount = attentionSummary.staleTodos.length;
  const attentionLabel = [
    dueGoalCount ? `${dueGoalCount} due goal${dueGoalCount === 1 ? "" : "s"}` : "",
    staleTodoCount ? `${staleTodoCount} to-do${staleTodoCount === 1 ? "" : "s"} open over 24 hours` : "",
  ].filter(Boolean).join(" and ");

  const closeButton = (
    <button
      aria-label="Close goal and to-do center"
      className="goal-reminder-close-btn"
      onClick={closeCenter}
      ref={closeButtonRef}
      type="button"
    ><X size={18} /></button>
  );

  const dialog = open ? (
    <div
      className={`goal-reminder-backdrop${closing ? " is-closing" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget || event.target === dialogRef.current) closeCenter();
      }}
    >
      <section
        aria-label="Goal & To-Do Center"
        aria-modal="true"
        className={`goal-reminder-dialog${closing ? " is-closing" : ""}`}
        ref={dialogRef}
        role="dialog"
      >
        {showUnifiedIntro ? (
          <section aria-labelledby="planner-onboarding-heading" className="planner-list-panel planner-unified-intro-panel">
            {closeButton}
            <GoalTodoIntro
              active={open && !closing}
              onGetStarted={finishIntro}
            />
          </section>
        ) : <>
          {focusOpen ? <TodoFocusQueue
            queue={focus}
            tasks={focusTasks}
            closeButton={closeButton}
            onBack={() => showFocus(false)}
            onDrag={dragTask}
            onDragEnd={() => setDragging("")}
            dragging={dragging}
            onDrop={dropTask}
            onMove={moveTask}
            onRemove={removeTask}
            onActiveChange={(active) => saveFocus({ ...focus, active })}
            onComplete={() => toggleTodo(focus.ids[0], true)}
          /> : <section aria-labelledby="planner-goals-heading" className="planner-list-panel planner-goals-panel">
            <div className="planner-panel-heading">
              <div><h3 className="planner-panel-label" id="planner-goals-heading">Goals</h3></div>
              <div className="planner-panel-heading-actions">
                <strong>{activeGoals} active</strong>
                <button
                  aria-controls="planner-goal-composer"
                  aria-expanded={goalComposerOpen}
                  aria-haspopup="dialog"
                  aria-label="Add a new goal"
                  className="planner-add-goal-btn"
                  onClick={() => {
                    setConfirmDelete("");
                    setConfirmBulkClear("");
                    setBulkMenuOpen(false);
                    setGoalComposerOpen((current) => !current);
                  }}
                  ref={goalComposerButtonRef}
                  title="Add goal"
                  type="button"
                ><Plus aria-hidden="true" size={16} /></button>
                <div className="goal-reminder-bulk-menu-wrap">
                  <button
                    aria-controls="goal-reminder-bulk-menu"
                    aria-expanded={bulkMenuOpen}
                    aria-haspopup="menu"
                    aria-label="Open goal and to-do options"
                    className="goal-reminder-more-btn"
                    onClick={() => {
                      setConfirmBulkClear("");
                      setGoalComposerOpen(false);
                      setBulkMenuOpen((current) => !current);
                    }}
                    ref={bulkMenuButtonRef}
                    title="More options"
                    type="button"
                  ><EllipsisVertical size={18} /></button>
                  {bulkMenuOpen && (
                    <div
                      aria-label="Goal and to-do options"
                      className="goal-reminder-bulk-menu"
                      id="goal-reminder-bulk-menu"
                      ref={bulkMenuRef}
                      role="menu"
                    >
                      <button
                        aria-checked={plannerSettings.showCompleted}
                        className="goal-reminder-show-completed"
                        onClick={() => persistSettings({
                          ...plannerSettings,
                          showCompleted: !plannerSettings.showCompleted,
                        })}
                        role="menuitemcheckbox"
                        type="button"
                      >
                        <span aria-hidden="true" className="goal-reminder-menu-check">
                          {plannerSettings.showCompleted && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span>Show completed items</span>
                      </button>
                      <div className="goal-reminder-bulk-menu-divider" role="separator" />
                      {BULK_CLEAR_ACTIONS.map((action) => {
                        const count = plannerData[action.key].length;
                        return confirmBulkClear === action.key ? (
                          <div className="goal-reminder-bulk-confirm" key={action.key} role="none">
                            <span><strong>Clear all?</strong></span>
                            <button
                              aria-label={`Confirm ${action.label.toLowerCase()}`}
                              className="planner-confirm-btn is-confirm"
                              onClick={() => clearAllItems(action)}
                              role="menuitem"
                              title="Confirm clear all"
                              type="button"
                            ><Check size={13} strokeWidth={3} /></button>
                            <button
                              aria-label={`Cancel ${action.label.toLowerCase()}`}
                              className="planner-confirm-btn is-cancel"
                              onClick={() => setConfirmBulkClear("")}
                              role="menuitem"
                              title="Cancel"
                              type="button"
                            ><X size={13} strokeWidth={3} /></button>
                          </div>
                        ) : (
                          <button
                            className="goal-reminder-bulk-option"
                            disabled={count === 0}
                            key={action.key}
                            onClick={() => setConfirmBulkClear(action.key)}
                            role="menuitem"
                            type="button"
                          ><Trash2 aria-hidden="true" size={14} /><span>{action.label}</span><strong>{count}</strong></button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {closeButton}
              </div>
            </div>

            {goalComposerOpen && (
              <div
                aria-labelledby="planner-goal-composer-title"
                className="planner-goal-composer-popover"
                id="planner-goal-composer"
                ref={goalComposerRef}
                role="dialog"
              >
                <div className="planner-goal-composer-header">
                  <div><span>New goal</span><strong id="planner-goal-composer-title">Add a dated outcome</strong></div>
                  <button
                    aria-label="Close new goal form"
                    className="planner-goal-composer-close"
                    onClick={() => closeGoalComposer()}
                    title="Close"
                    type="button"
                  ><X aria-hidden="true" size={15} /></button>
                </div>

                <form className="planner-entry-form planner-goal-composer-form" onSubmit={createGoal}>
                  <label className="planner-field planner-field-full"><span>Goal title *</span><input maxLength="120" onChange={(event) => setGoalDraft({ ...goalDraft, title: event.target.value })} placeholder={curriculumExamples.goalTitlePlaceholder} ref={goalTitleInputRef} value={goalDraft.title} /></label>
                  <label className="planner-field"><span>Target date *</span><input min={today} onChange={(event) => setGoalDraft({ ...goalDraft, targetDate: event.target.value })} type="date" value={goalDraft.targetDate} /></label>
                  <label className="planner-field"><span>Priority</span><select onChange={(event) => setGoalDraft({ ...goalDraft, priority: event.target.value })} value={goalDraft.priority}><option value="low">Low</option><option value="medium">Normal</option><option value="high">High</option></select></label>
                  <label className="planner-field"><span>Category</span><select onChange={(event) => setGoalDraft({ ...goalDraft, category: event.target.value })} value={goalDraft.category}><option value="study">Study</option><option value="exam">Exam</option><option value="project">Project</option><option value="personal">Personal</option></select></label>
                  <label className="planner-field planner-field-notes"><span>Details</span><textarea maxLength="800" onChange={(event) => setGoalDraft({ ...goalDraft, notes: event.target.value })} placeholder="Add milestones or the intended outcome" rows="2" value={goalDraft.notes} /></label>
                  <div className="planner-goal-composer-actions">
                    <button className="planner-goal-cancel-btn" onClick={() => closeGoalComposer()} type="button">Cancel</button>
                    <button className="planner-create-btn" type="submit"><Plus size={15} /> Create goal</button>
                  </div>
                </form>
              </div>
            )}

            <div className="planner-scroll-list">
              {visibleGoals.length === 0 ? <EmptyPlannerState detail="Use the plus button to add a dated outcome." icon={<Target aria-hidden="true" size={20} />} title="No goals yet" /> : visibleGoals.map((goal) => {
                const tone = getDateTone(goal.targetDate, today, goal.completed);
                const deleteKey = `goal:${goal.id}`;
                return (
                  <article className={`planner-item-card priority-${goal.priority}${goal.completed ? " is-complete" : ""}`} key={goal.id}>
                    <PlannerCheckbox checked={goal.completed} label={goal.completed ? `Reopen ${goal.title}` : `Complete ${goal.title}`} onChange={() => toggleGoal(goal.id)} />
                    <div className="planner-item-copy">
                      <div className="planner-item-title-row"><strong>{goal.title}</strong><span className={`planner-date-chip is-${tone}`}>{tone === "overdue" ? "Overdue" : tone === "today" ? "Today" : tone === "complete" ? "Completed" : formatDateLabel(goal.targetDate)}</span></div>
                      {goal.notes && <p>{goal.notes}</p>}
                      <div className="planner-item-meta"><span><Flag size={12} /> {PRIORITY_LABELS[goal.priority]}</span><span>{CATEGORY_LABELS[goal.category]}</span>{goal.postponedCount > 0 && <span>{goal.postponedCount}× postponed</span>}</div>
                    </div>
                    <div className="planner-item-actions">
                      {!goal.completed && goal.targetDate <= today && <button className="planner-tomorrow-btn" onClick={() => postponeGoal(goal.id)} title="Postpone to tomorrow" type="button"><CalendarClock size={14} /><span>Tomorrow</span></button>}
                      {confirmDelete === deleteKey ? <DeleteConfirmation label={goal.title} onCancel={() => setConfirmDelete("")} onConfirm={() => deleteItem("goal", goal.id)} /> : <button aria-label={`Delete ${goal.title}`} className="planner-trash-btn" onClick={() => setConfirmDelete(deleteKey)} title="Delete goal" type="button"><Trash2 size={14} /></button>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>}

          <section aria-labelledby="quick-todo-heading" className="planner-list-panel planner-todo-panel">
            <div className="planner-panel-heading">
              <div><h3 className="planner-panel-label" id="quick-todo-heading">Quick to-do</h3></div>
              <button
                type="button"
                className={`todo-focus-action todo-focus-target${dragging ? " is-dragging" : ""}`}
                aria-expanded={focusOpen}
                onDragOver={(event) => { if (dragging && !focus.active) event.preventDefault(); }}
                onDrop={(event) => dropTask(event)}
                onClick={() => showFocus(!focusOpen)}
                title="Drag tasks here to build a focus session"
              ><ListOrdered size={14} />{dragging ? "Drop here" : "Focus queue"}{focus.ids.length ? ` · ${focus.ids.length}` : ""}</button>
              <strong>{openTodos} open</strong>
            </div>
            <form className="planner-todo-composer" onSubmit={createTodo}>
              <input aria-label="New to-do task" maxLength="160" onChange={(event) => setTodoDraft(event.target.value)} placeholder="Add a small next task" ref={todoInputRef} value={todoDraft} />
              <button aria-label="Add to-do task" disabled={!todoDraft.trim()} title="Add task" type="submit"><Plus size={15} /></button>
              <button
                aria-busy={exportingTodos}
                aria-label="Export to-do as PDF"
                disabled={exportingTodos || plannerData.todos.length === 0}
                onClick={exportTodosAsPdf}
                title={plannerData.todos.length === 0 ? "Add a task to export your to-do list" : "Export all to-do tasks as PDF"}
                type="button"
              ><FileDown aria-hidden="true" size={15} /></button>
            </form>
            <div className="planner-todo-list">
              {visibleTodos.length === 0 ? <span className="planner-todo-empty">No to-do tasks yet.</span> : visibleTodos.map((todo) => {
                const deleteKey = `todo:${todo.id}`;
                const position = focus.ids.indexOf(todo.id);
                const inSession = focus.active && position >= 0;
                return (
                  <div className={`planner-todo-row${todo.completed ? " is-complete" : ""}`} key={todo.id}
                    draggable={!todo.completed && !focus.active} onDragStart={(event) => dragTask(event, todo.id)} onDragEnd={() => setDragging("")}>
                    <button
                      aria-label={inSession ? `View queued task ${todo.title}` : todo.completed ? `Mark task not done: ${todo.title}` : `Mark task done: ${todo.title}`}
                      aria-pressed={todo.completed}
                      className="planner-todo-toggle"
                      onClick={() => inSession ? showFocus(true) : toggleTodo(todo.id)}
                      type="button"
                    >
                      {!todo.completed && !focus.active && <GripVertical className="todo-focus-grip" size={14} aria-hidden="true" />}
                      <span className="planner-todo-title">{todo.title}</span>
                    </button>
                    <div className="planner-todo-actions">
                      {!todo.completed && (
                        <button
                          aria-label={position < 0 ? `Add ${todo.title} to focus queue` : inSession ? `Open focus queue for ${todo.title}` : `Remove ${todo.title} from focus queue`}
                          className="todo-focus-action"
                          aria-pressed={position >= 0}
                          onClick={() => position < 0 ? moveTask(todo.id) : inSession ? showFocus(true) : removeTask(todo.id)}
                          title={position < 0 ? "Add to focus queue" : inSession ? "Open focus queue" : "Remove from focus queue"}
                          type="button"
                        >{position < 0 ? <ListPlus size={14} /> : position + 1}</button>
                      )}
                      {todo.completed && (
                        <button
                          aria-label={`Undo completion for ${todo.title}`}
                          className="planner-undo-btn"
                          onClick={() => toggleTodo(todo.id)}
                          title="Mark as not done"
                          type="button"
                        >
                          <RotateCcw size={13} />
                        </button>
                      )}
                      {confirmDelete === deleteKey ? <DeleteConfirmation label={todo.title} onCancel={() => setConfirmDelete("")} onConfirm={() => deleteItem("todo", todo.id)} /> : <button aria-label={`Delete ${todo.title}`} className="planner-trash-btn" onClick={() => setConfirmDelete(deleteKey)} title="Delete task" type="button"><Trash2 size={13} /></button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>}
      </section>
    </div>
  ) : null;

  return (
    <div className="sidebar-widget-cell">
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-description={attentionLabel || undefined}
        className="exam-widget-btn goal-reminder-launcher-button"
        onClick={openCenter}
        title="Goals and to-do list"
        type="button"
      >
        <ListTodo aria-hidden="true" size={15} strokeWidth={2.25} />
        <span>Todo</span>
        {attentionSummary.total > 0 && (
          <span aria-hidden="true" className="goal-reminder-count">{attentionSummary.total > 99 ? "99+" : attentionSummary.total}</span>
        )}
      </button>
      {typeof document !== "undefined" && dialog ? createPortal(dialog, document.body) : null}
    </div>
  );
}

export default GoalReminderCenter;
