import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import {
  BrainCircuit,
  CalendarX2,
  Check,
  LocateFixed,
  Lock,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
// The board shares the visual schedule's state colours and buttons.
import "./PlannerScheduleTree.css";
import "./PlannerWorkloadBoard.css";
import { measureBlock, useTaskDrag } from "../hooks/useTaskDrag.js";
import { PLANNER_BACKLOG_RESULTS } from "../utils/plannerBacklogRecovery.js";
import { isPlannerDayLockEnabled } from "../utils/plannerScheduleProgress.js";
import {
  buildWorkloadBoard,
  countMissableDays,
  formatStudyTime,
  getTaskHold,
  hasMovableTask,
  planWorkloadMove,
  previewMissedDays,
  WORKLOAD_HOLDS,
} from "../utils/plannerWorkload.js";

const TICK_HINT = "Select a task to tick it off, and again to undo.";
const MOVE_HINT = "Drag it to another day to move it.";
const LOCKED_HINT = "Locked days stay as they are.";
const PREVIEW_HINT = "This is only a preview. Go back to your plan to tick off or move tasks.";
const USUAL_MISSED_DAYS = 2;
const BLOCK_GAP = 3;
const MIN_BLOCK_HEIGHT = 24;
const LINE_HEIGHT = 15;
// Room above the tallest day for its total and for a task held over it.
const HEADROOM = 46;
const GLIDE = { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" };
const DAY_STEPS = [
  { icon: <Minus aria-hidden="true" size={16} />, label: "One day fewer", step: -1 },
  { icon: <Plus aria-hidden="true" size={16} />, label: "One day more", step: 1 },
];
const ARROWS = { ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1] };

const countLabel = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const tallest = (days) => Math.max(1, ...days.map(({ minutes }) => minutes));
const blockHeight = ({ minutes }, scale) => Math.max(MIN_BLOCK_HEIGHT, Math.round(minutes * scale));

function describeHold(hold, day) {
  switch (hold) {
    case WORKLOAD_HOLDS.DONE: return "Finished tasks stay on their day.";
    case WORKLOAD_HOLDS.REDO: return "You’re redoing this task, so it stays on its day.";
    case WORKLOAD_HOLDS.RECALL: return "Recall checks have their own dates, so they stay on their day.";
    case WORKLOAD_HOLDS.LOCKED:
      return `Day ${day.number} is locked${day.date ? ` until ${day.date}` : ""}, so its tasks stay as they are.`;
    case WORKLOAD_HOLDS.PAST: return `${day.name} has passed. Choose today or a later day.`;
    case WORKLOAD_HOLDS.LOCK_CHANGE: return "That would lock a day that’s open now, so the task stays here.";
    default: return "";
  }
}

/** What dropping the held task here would do, in a few words. */
function describeDrop(hold, day, task) {
  if (!day || hold === WORKLOAD_HOLDS.SAME_DAY) return "";
  if (hold === WORKLOAD_HOLDS.LOCKED) return `Locked${day.date ? ` until ${day.date}` : ""}`;
  if (hold === WORKLOAD_HOLDS.PAST) return `${day.name} has passed`;
  if (hold) return "Would lock an open day";
  return `${day.name}: ${formatStudyTime(day.minutesLeft + task.minutes)}`;
}

function describeMissedDays({
  alreadyMissedCount, destinationDayCount, heaviestAfter, heaviestBefore, missedTaskCount, movedTaskCount, result,
}) {
  switch (result) {
    case PLANNER_BACKLOG_RESULTS.NOTHING_MISSED: return "You’d have nothing to catch up on.";
    case PLANNER_BACKLOG_RESULTS.NO_DAYS_LEFT:
      return `No study days would be left for ${countLabel(missedTaskCount, "unfinished task")}.`;
    case PLANNER_BACKLOG_RESULTS.KEPT_FOR_UNLOCK:
      return "The work would stay where it is, because moving it would lock a day you opened with a quiz.";
    default: {
      const before = formatStudyTime(heaviestBefore.minutesLeft);
      const after = formatStudyTime(heaviestAfter.minutesLeft);
      const already = alreadyMissedCount && alreadyMissedCount < movedTaskCount
        ? `, ${alreadyMissedCount} of them already missed,` : "";
      return `${countLabel(movedTaskCount, "unfinished task")}${already} would move to ${countLabel(destinationDayCount, "later day")}. `
        + (before === after
          ? `Your heaviest day would stay at ${after}.`
          : `Your heaviest day would go from ${before} to ${after}, on ${heaviestAfter.name}.`);
    }
  }
}

function TaskContent({ height, task }) {
  const Icon = task.isMemoryReview ? BrainCircuit
    : { done: Check, missed: TriangleAlert }[task.state] || (task.isRedo ? RotateCcw : null);
  const lines = Math.max(1, Math.floor((height - 8) / LINE_HEIGHT));
  const showSubject = task.subject && lines > 1;
  return (
    <>
      <span className="workload-copy">
        <strong style={{ WebkitLineClamp: showSubject ? lines - 1 : lines }}>{task.label}</strong>
        {showSubject && <small>{task.subject}</small>}
      </span>
      {Icon && <Icon aria-hidden="true" size={13} strokeWidth={2.4} />}
    </>
  );
}

/** Whether it is done is what the checkbox itself says. */
function taskLabel(task, day) {
  const title = task.isMemoryReview && !day.isLocked ? `Open memory recall session for ${task.title}` : task.title;
  const state = { locked: "locked", missed: "missed" }[task.state];
  return [title, formatStudyTime(task.minutes, { long: true }), day.name, state, task.isRedo && "to do again"]
    .filter(Boolean).join(", ");
}

function dayTotal(day, swing) {
  if (swing) return formatStudyTime(Math.max(0, day.minutesLeft + swing));
  if (!day.tasks.length) return "";
  if (!day.minutesLeft) return "Done";
  return formatStudyTime(day.minutesLeft) + (day.minutesLeft < day.minutes ? " left" : "");
}

function dayHeading(day, isPreview) {
  if (day.isMissed) return [CalendarX2, "Missed"];
  if (day.isToday) return [MapPin, isPreview ? "Back" : "Today"];
  if (day.isLocked) return [Lock, `Day ${day.number}`];
  return [null, `Day ${day.number}`];
}

function WorkloadDay({
  activeKey, day, hold, isOver, isPreview, onDrop, onFocusTask, onSelect, order, scale, slot, stackHeight, swing, tabKey,
}) {
  const [Icon, heading] = dayHeading(day, isPreview);
  const isTarget = hold === "";
  const className = [
    "workload-day",
    `is-${day.isMissed ? "missed" : day.isToday ? "today" : day.state}`,
    day.isLocked && "is-shut",
    day.isMissed && "is-away",
    isTarget && "is-target",
    hold && hold !== WORKLOAD_HOLDS.SAME_DAY && "is-blocked",
    isOver && isTarget && "is-over",
  ].filter(Boolean).join(" ");
  return (
    <li className={className} data-workload-day={day.dayIndex}>
      <div className="workload-foot">
        <strong>{Icon && <Icon aria-hidden="true" size={13} strokeWidth={2.4} />}{heading}</strong>
        <small>{day.date}</small>
        <span className="workload-sr-only">
          {day.tasks.length ? `${formatStudyTime(day.minutesLeft, { long: true })} left` : "Revision, no tasks"}
          {day.isLocked && ", locked"}
        </span>
      </div>
      <ul className="workload-stack" style={{ "--order": order, height: stackHeight }}>
        {day.tasks.map((task) => {
          const height = blockHeight(task, scale);
          const isActive = task.key === activeKey;
          return (
            <li key={task.key}>
              <button
                aria-checked={task.isMemoryReview ? undefined : task.state === "done"}
                aria-disabled={isPreview || day.isLocked || undefined}
                aria-keyshortcuts="M"
                aria-label={taskLabel(task, day)}
                className={[
                  "workload-task",
                  `is-${task.state}`,
                  isActive && "is-active",
                  task.isMoved && "is-moved",
                ].filter(Boolean).join(" ")}
                data-planner-can-complete={!isPreview && !task.isMemoryReview && !["done", "locked"].includes(task.state)}
                data-planner-day-index={task.dayIndex}
                data-planner-task-index={task.taskIndex}
                data-workload-key={task.key}
                onClick={() => onSelect(task)}
                onFocus={() => onFocusTask(task.key)}
                role={task.isMemoryReview ? undefined : "checkbox"}
                style={{ height }}
                tabIndex={task.key === tabKey ? 0 : -1}
                title={`${task.title} · ${formatStudyTime(task.minutes)}`}
                type="button"
              >
                <TaskContent height={height} task={task} />
              </button>
            </li>
          );
        })}
        {day.ghosts?.map((task) => {
          const height = blockHeight(task, scale);
          return (
            <li aria-hidden="true" className="workload-ghost" key={`ghost-${task.key}`} style={{ height }}>
              <TaskContent height={height} task={task} />
            </li>
          );
        })}
        {!day.tasks.length && !day.ghosts?.length && !slot && (
          <li aria-hidden="true" className="workload-rest">{day.isMissed ? "Nothing planned" : "Revision"}</li>
        )}
        {slot > 0 && <li aria-hidden="true" className="workload-slot" style={{ flexBasis: slot }} />}
        <li aria-hidden="true" className="workload-total">{dayTotal(day, swing)}</li>
      </ul>
      {onDrop && isTarget && (
        <button
          aria-label={`Move to ${day.name}, ${formatStudyTime(day.minutesLeft, { long: true })} planned`}
          className="workload-drop"
          onClick={() => onDrop(day.dayIndex)}
          type="button"
        >
          <span>Move here</span>
        </button>
      )}
    </li>
  );
}

/** Every day at a glance, with a frame around the ones on screen. It works like a scrollbar. */
function WorkloadOverview({ days, highest, trackRef }) {
  const frameRef = useRef(null);
  const [isNeeded, setIsNeeded] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    const sync = () => {
      const frame = frameRef.current;
      // A last resize can still be reported just after the board has closed.
      if (!frame) return;
      const { clientWidth, scrollLeft, scrollWidth } = track;
      setIsNeeded(scrollWidth > clientWidth + 1);
      frame.style.left = `${(scrollLeft / scrollWidth) * 100}%`;
      frame.style.width = `${(clientWidth / scrollWidth) * 100}%`;
    };
    sync();
    track.addEventListener("scroll", sync, { passive: true });
    const observer = new ResizeObserver(sync);
    observer.observe(track);
    return () => {
      track.removeEventListener("scroll", sync);
      observer.disconnect();
    };
  }, [days.length, trackRef]);

  const scrollToPointer = (event) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const track = trackRef.current;
    track.scrollLeft = ((event.clientX - left) / width) * track.scrollWidth - track.clientWidth / 2;
  };

  return (
    <div
      aria-hidden="true"
      className="workload-overview"
      hidden={!isNeeded}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        scrollToPointer(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) scrollToPointer(event);
      }}
    >
      {days.map((day) => (
        <i
          className={`is-${day.isMissed ? "missed is-away" : day.isToday ? "today" : day.state}`}
          key={day.dayIndex}
          style={{ height: `${(day.minutes / highest) * 100}%` }}
        />
      ))}
      <span ref={frameRef} />
    </div>
  );
}

/** Glides each block whose place changed, measured from the baseline so a taller board moves nothing. */
function useBlockGlide(trackRef, board, reduceMotion) {
  const placesRef = useRef(null);
  useLayoutEffect(() => {
    const before = placesRef.current;
    const places = new Map();
    let travelled = 0;
    trackRef.current.querySelectorAll("[data-workload-key]").forEach((block) => {
      const item = block.parentElement;
      const stack = item.parentElement;
      const place = { x: stack.parentElement.offsetLeft, y: stack.offsetHeight - item.offsetTop - item.offsetHeight };
      const from = before?.get(block.dataset.workloadKey);
      places.set(block.dataset.workloadKey, place);
      if (!from || reduceMotion || (from.x === place.x && from.y === place.y)) return;
      if (item.getAnimations().some(({ id }) => id === "settle")) return;
      item.animate(
        { transform: [`translate(${from.x - place.x}px, ${place.y - from.y}px)`, "none"], zIndex: [2, 2] },
        { ...GLIDE, delay: Math.min(travelled * 18, 240) },
      );
      if (from.x !== place.x) travelled += 1;
    });
    placesRef.current = places;
  }, [board, reduceMotion, trackRef]);
}

function PlannerWorkloadBoard({
  canManage = true,
  completed,
  onChange,
  onComplete,
  onOpenMemoryReview,
  onRequestAccess,
  onUncomplete,
  ref,
  schedule,
  scheduleStartDate,
  today,
}) {
  const reduceMotion = useReducedMotion();
  const sectionRef = useRef(null);
  const trackRef = useRef(null);
  const ghostRef = useRef(null);
  const toggleRef = useRef(null);
  const afterRenderRef = useRef(null);
  const board = useMemo(
    () => buildWorkloadBoard({ completed, schedule, scheduleStartDate, today }),
    [completed, schedule, scheduleStartDate, today],
  );
  const [missedDays, setMissedDays] = useState(0);
  const [pickedKey, setPickedKey] = useState("");
  const [drag, setDrag] = useState(null);
  const [focusKey, setFocusKey] = useState("");
  // Empty while there is only the usual hint to show.
  const [message, setMessage] = useState("");
  // One scale for as long as the board is open, so a move never resizes the other days.
  const [scale] = useState(() => Math.min(1.3, Math.max(0.6, 340 / tallest(board.days))));

  const missableDays = countMissableDays(board);
  const preview = useMemo(
    () => (missedDays && missableDays ? previewMissedDays(board, missedDays) : null),
    [board, missableDays, missedDays],
  );
  const shown = preview?.board ?? board;
  const tasks = useMemo(
    () => new Map(shown.days.flatMap((day) => day.tasks.map((task) => [task.key, task]))),
    [shown],
  );
  const isLockedPlan = isPlannerDayLockEnabled(schedule);
  const hint = useMemo(() => [
    TICK_HINT,
    hasMovableTask(board) && MOVE_HINT,
    board.days.some(({ isLocked }) => isLocked) && LOCKED_HINT,
  ].filter(Boolean).join(" "), [board]);
  const active = preview ? null : tasks.get(drag?.key || pickedKey) ?? null;
  const holds = useMemo(
    () => active && board.days.map(({ dayIndex }) => planWorkloadMove(board, active, dayIndex).hold),
    [active, board],
  );
  const firstTask = shown.days[shown.focusDayIndex]?.tasks[0] ?? tasks.values().next().value;
  const tabKey = tasks.has(focusKey) ? focusKey : firstTask?.key;
  const stackHeight = HEADROOM + Math.max(...shown.days.map((day) => (
    [...day.tasks, ...(day.ghosts ?? [])].reduce((sum, task) => sum + blockHeight(task, scale) + BLOCK_GAP, 0)
  )));
  const isMoving = Boolean(drag && active && holds[drag.over] === "");
  const dropNote = drag && active ? describeDrop(holds[drag.over], board.days[drag.over], active) : "";

  const findBlock = (key) => trackRef.current.querySelector(`[data-workload-key="${key}"]`);
  const focusBlock = (key) => { afterRenderRef.current = () => findBlock(key)?.focus(); };

  const scrollBehavior = reduceMotion ? "auto" : "smooth";
  const findDay = (dayIndex) => trackRef.current.querySelector(`[data-workload-day="${dayIndex}"]`);
  const showColumns = (first, last, behavior) => {
    if (!first) return;
    const track = trackRef.current;
    track.scrollTo({
      behavior,
      // A slice of the day before stays visible, as a hint that earlier days are there.
      left: Math.max(
        first.offsetLeft - first.offsetWidth * 0.35,
        last ? last.offsetLeft + last.offsetWidth * 1.1 - track.clientWidth : 0,
      ),
    });
  };

  useLayoutEffect(() => {
    const run = afterRenderRef.current;
    afterRenderRef.current = null;
    run?.();
  });
  useBlockGlide(trackRef, shown, reduceMotion);

  const [openingDayIndex] = useState(board.focusDayIndex);
  useLayoutEffect(() => {
    showColumns(findDay(openingDayIndex), null, "instant");
    // On a phone the board opens below the fold, under the schedule's buttons.
    sectionRef.current.scrollIntoView({ behavior: scrollBehavior, block: "nearest" });
  // Only when the board opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopPicking = () => {
    if (trackRef.current.contains(document.activeElement)) focusBlock(pickedKey);
    setPickedKey("");
    setMessage("");
  };

  const move = (task, dayIndex) => {
    const day = board.days[dayIndex];
    const { hold, schedule: nextSchedule } = planWorkloadMove(board, task, dayIndex);
    if (hold) {
      setMessage(describeHold(hold, day));
      return;
    }
    setMessage(`${day.name} now has ${formatStudyTime(day.minutesLeft + task.minutes)} of study.`);
    onChange(nextSchedule, `Moved “${task.label}” to ${day.isToday ? "today" : day.name}.`);
  };

  /** Explains why a task can't be moved at all. Returns true when it can. */
  const canLift = (task) => {
    const hold = preview ? "" : getTaskHold(board, task);
    if (!preview && !hold && canManage) return true;
    setPickedKey("");
    if (preview) setMessage(PREVIEW_HINT);
    else if (hold) setMessage(describeHold(hold, board.days[task.dayIndex]));
    else onRequestAccess();
    return false;
  };

  /** Ticks a task off, or takes the tick back. A recall check is only done by doing it. */
  const select = (task) => {
    const { dayIndex, taskIndex } = task;
    setPickedKey("");
    if (preview || board.days[dayIndex].isLocked) {
      setMessage(preview ? PREVIEW_HINT : describeHold(WORKLOAD_HOLDS.LOCKED, board.days[dayIndex]));
      return;
    }
    if (task.isMemoryReview) {
      onOpenMemoryReview(dayIndex, taskIndex);
      return;
    }
    const isDone = task.state === "done";
    (isDone ? onUncomplete : onComplete)(dayIndex, taskIndex);
    setMessage(`“${task.label}” is ${isDone ? "not done" : "done"}.`);
    // Finishing a redo replaces its block, which would drop the keyboard's place.
    afterRenderRef.current = () => {
      if (document.activeElement !== document.body) return;
      trackRef.current
        .querySelector(`[data-planner-day-index="${dayIndex}"][data-planner-task-index="${taskIndex}"]`)
        ?.focus({ preventScroll: true });
    };
  };

  /** The keyboard's way to drag: pick a task up, then choose its day. */
  const pick = (task) => {
    if (task.key === pickedKey) {
      stopPicking();
      return;
    }
    if (!canLift(task)) return;
    if (board.days.every(({ dayIndex }) => planWorkloadMove(board, task, dayIndex).hold)) {
      setPickedKey("");
      setMessage("No other open day can take this task yet.");
      return;
    }
    setPickedKey(task.key);
    setMessage(`Choose a day for “${task.label}”.`);
    afterRenderRef.current = () => {
      const drops = [...trackRef.current.querySelectorAll(".workload-drop")];
      const dayOf = (drop) => Number(drop.parentElement.dataset.workloadDay);
      (drops.find((drop) => dayOf(drop) > task.dayIndex) ?? drops.at(-1))?.focus();
    };
  };

  const startDrag = useTaskDrag({
    ghostRef,
    onDrop: (key, dayIndex, from) => {
      const task = tasks.get(key);
      setDrag(null);
      setMessage("");
      if (!task) return;
      if (!reduceMotion) {
        afterRenderRef.current = () => {
          const item = findBlock(key)?.parentElement;
          if (!item) return;
          const place = measureBlock(item);
          item.animate(
            { transform: [`translate(${from.left - place.left}px, ${from.top - place.top}px)`, "none"], zIndex: [3, 3] },
            { ...GLIDE, duration: 280, id: "settle" },
          );
        };
      }
      if (dayIndex !== null && dayIndex !== task.dayIndex) move(task, dayIndex);
    },
    onHover: (dayIndex) => setDrag((current) => current && { ...current, over: dayIndex }),
    onLift: (key, box) => {
      const task = tasks.get(key);
      if (!task || !canLift(task)) return false;
      setPickedKey("");
      setDrag({ height: box.height, key, left: box.left, over: task.dayIndex, top: box.top, width: box.width });
      return true;
    },
    trackRef,
  });

  const handleKeyDown = (event) => {
    if (event.key === "Escape" && pickedKey) {
      event.preventDefault();
      stopPicking();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key.toLowerCase() === "m" && !event.repeat) {
      const task = tasks.get(event.target.dataset.workloadKey);
      if (!task) return;
      event.preventDefault();
      pick(task);
      return;
    }
    const step = ARROWS[event.key];
    if (!step) return;
    const [across, up] = step;
    let target = null;
    if (event.target.matches(".workload-drop")) {
      const drops = [...trackRef.current.querySelectorAll(".workload-drop")];
      target = drops[drops.indexOf(event.target) + across];
    } else {
      const task = tasks.get(event.target.dataset.workloadKey);
      if (!task) return;
      const position = shown.days[task.dayIndex].tasks.findIndex(({ key }) => key === task.key);
      let dayIndex = task.dayIndex + across;
      while (across && shown.days[dayIndex] && !shown.days[dayIndex].tasks.length) dayIndex += across;
      const dayTasks = shown.days[dayIndex]?.tasks;
      const next = across ? dayTasks?.[Math.min(position, dayTasks.length - 1)] : dayTasks?.[position + up];
      target = next && findBlock(next.key);
    }
    event.preventDefault();
    target?.focus();
  };

  const showMissedDays = (count) => {
    setPickedKey("");
    setMissedDays(count);
    setMessage("");
    if (!count) return;
    // The first day back is the one whose load changes most, so it has to be on screen.
    afterRenderRef.current = () => showColumns(
      trackRef.current.querySelector(".is-away"),
      trackRef.current.querySelector(".is-today"),
      scrollBehavior,
    );
  };
  const toggleMissedDays = () => showMissedDays(preview ? 0 : Math.min(USUAL_MISSED_DAYS, missableDays));
  const leavePreview = () => {
    showMissedDays(0);
    toggleRef.current?.focus();
  };
  const applyPreview = () => {
    if (!canManage) {
      onRequestAccess();
      return;
    }
    const { destinationDayCount, movedTaskCount, schedule: nextSchedule } = preview;
    leavePreview();
    onChange(
      nextSchedule,
      `Moved ${countLabel(movedTaskCount, "unfinished task")} to ${countLabel(destinationDayCount, "later day")}.`,
    );
  };

  const focusToday = () => {
    showColumns(findDay(board.focusDayIndex), null, scrollBehavior);
    sectionRef.current.scrollIntoView({ behavior: scrollBehavior, block: "nearest" });
    const task = shown.days[board.focusDayIndex]?.tasks[0];
    if (task) findBlock(task.key)?.focus({ preventScroll: true });
  };
  useImperativeHandle(ref, () => ({ focusToday }));

  const wantedDays = preview?.dayCount ?? Math.min(USUAL_MISSED_DAYS, missableDays);
  const hasToday = board.days[board.focusDayIndex]?.isToday;

  return (
    <section
      aria-label="Study time per day"
      className={`planner-tree workload-board${drag ? " is-dragging" : ""}${preview ? " is-preview" : ""}`}
      ref={sectionRef}
    >
      <div className="workload-bar">
        {missableDays > 0 && (
          <div aria-label="Try missing some days" className="planner-tree-tools" role="group">
            <button
              aria-pressed={Boolean(preview)}
              className="planner-tree-tool"
              onClick={toggleMissedDays}
              ref={toggleRef}
              type="button"
            >
              <CalendarX2 aria-hidden="true" size={15} />
              What if I miss {countLabel(wantedDays, "day")}?
            </button>
            {preview && DAY_STEPS.map(({ icon, label, step }) => (
              <button
                aria-label={label}
                className="planner-tree-tool is-icon"
                disabled={wantedDays + step < 1 || wantedDays + step > missableDays}
                key={label}
                onClick={() => showMissedDays(wantedDays + step)}
                title={label}
                type="button"
              >
                {icon}
              </button>
            ))}
          </div>
        )}
        <div className="planner-tree-tools">
          <button className="planner-tree-tool" onClick={focusToday} type="button">
            <LocateFixed aria-hidden="true" size={15} />
            <span className="desktop-only-text">{hasToday ? "Go to today" : "Go to next task"}</span>
            <span className="mobile-only-text">{hasToday ? "Today" : "Next task"}</span>
          </button>
        </div>
      </div>

      {preview && (
        <div className="workload-answer">
          <p role="status">{describeMissedDays(preview)}</p>
          {isLockedPlan && (
            <p>Your plan locks later days, so nothing moves early. Once days are missed, Recover backlog does this for you.</p>
          )}
          <div className="workload-answer-actions">
            {!isLockedPlan && preview.changed && (
              <button className="action-btn" onClick={applyPreview} type="button">Move tasks now</button>
            )}
            <button className="secondary-btn action-btn" onClick={leavePreview} type="button">Back to my plan</button>
          </div>
        </div>
      )}

      <div className="workload-status">
        <p aria-atomic="true" aria-live="polite" className="planner-tree-message">{message || (preview ? "" : hint)}</p>
        {pickedKey && active && (
          <button className="planner-tree-tool" onClick={stopPicking} type="button">Cancel</button>
        )}
      </div>

      <div className="workload-frame">
        <WorkloadOverview
          days={shown.days}
          highest={Math.max(tallest(board.days), tallest(shown.days))}
          trackRef={trackRef}
        />
        <ol className="workload-track" onKeyDown={handleKeyDown} onPointerDown={startDrag} ref={trackRef}>
          {shown.days.map((day) => {
            const isOver = drag?.over === day.dayIndex;
            const swing = !isMoving ? 0 : isOver ? active.minutes : day.dayIndex === active.dayIndex ? -active.minutes : 0;
            return (
              <WorkloadDay
                activeKey={active?.key}
                day={day}
                hold={holds?.[day.dayIndex]}
                isOver={isOver}
                isPreview={Boolean(preview)}
                key={day.dayIndex}
                onDrop={active && !drag ? (dayIndex) => {
                  setPickedKey("");
                  focusBlock(active.key);
                  move(active, dayIndex);
                } : null}
                onFocusTask={setFocusKey}
                onSelect={select}
                order={Math.min(8, Math.max(0, day.dayIndex - openingDayIndex))}
                scale={scale}
                slot={isOver && isMoving ? drag.height : 0}
                stackHeight={stackHeight}
                swing={swing}
                tabKey={tabKey}
              />
            );
          })}
        </ol>
      </div>

      {drag && active && createPortal(
        <div
          aria-hidden="true"
          className="planner-tree workload-lift"
          ref={ghostRef}
          style={{ height: drag.height, transform: `translate(${drag.left}px, ${drag.top}px)`, width: drag.width }}
        >
          <div className={`workload-task is-${active.state}`}>
            <TaskContent height={drag.height} task={active} />
          </div>
          {dropNote && <span className={isMoving ? "is-target" : undefined}>{dropNote}</span>}
        </div>,
        document.body,
      )}
    </section>
  );
}

export default PlannerWorkloadBoard;
