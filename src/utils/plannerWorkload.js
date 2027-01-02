import { recoverPlannerBacklog } from "./plannerBacklogRecovery.js";
import { getPlannerDayProgression, isPlannerDayLockEnabled } from "./plannerScheduleProgress.js";
import { buildPlannerTree, flattenPlannerTree } from "./plannerScheduleTree.js";
import { addDaysToDateKey, toLocalDateKey } from "./scheduleDates.js";

/** Why a task has to stay where it is. An empty hold means it can move. */
export const WORKLOAD_HOLDS = Object.freeze({
  DONE: "done",
  LOCK_CHANGE: "lock-change",
  LOCKED: "locked",
  PAST: "past",
  RECALL: "recall",
  REDO: "redo",
  SAME_DAY: "same-day",
});

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LABEL_MINUTES = /[·•]\s*(\d+)\s*(?:min(?:ute)?s?|m)\s*$/iu;
// Sharing a plan gives a task without a length the same 30 minutes.
const UNTIMED_TASK_MINUTES = 30;

const sumMinutes = (tasks) => tasks.reduce((total, { minutes }) => total + minutes, 0);

export function getPlannerTaskMinutes(task) {
  const minutes = Number(task?.durationMinutes)
    || Number(LABEL_MINUTES.exec(String(task?.time || ""))?.[1]);
  return minutes > 0 ? Math.round(minutes) : UNTIMED_TASK_MINUTES;
}

export function formatStudyTime(minutes, { long = false } = {}) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const part = (count, letter, word) => (long ? `${count} ${word}${count === 1 ? "" : "s"}` : `${count}${letter}`);
  return [hours > 0 && part(hours, "h", "hour"), (rest > 0 || !hours) && part(rest, "m", "minute")]
    .filter(Boolean).join(" ");
}

// A task keeps its key for as long as it stays the same object, which is how
// the board can follow it from one day to another.
const taskKeys = new WeakMap();
let taskKeyCount = 0;
function getTaskKey(task) {
  if (!taskKeys.has(task)) taskKeys.set(task, `task-${taskKeyCount += 1}`);
  return taskKeys.get(task);
}

/** Every plan day with its tasks and study time, in the same states as the list and the tree. */
export function buildWorkloadBoard(source) {
  const tree = buildPlannerTree(source);
  const todayKey = toLocalDateKey(source.today ?? new Date());
  const days = flattenPlannerTree(tree.root).filter(({ kind }) => kind === "day").map((day) => {
    const tasks = day.children.map((node) => {
      const task = source.schedule[day.dayIndex].tasks[node.taskIndex];
      const isSubjectTask = task.source === "subject" && task.subjectName && task.topic;
      return {
        dayIndex: day.dayIndex,
        isMemoryReview: node.isMemoryReview,
        isRedo: node.isRedo,
        key: getTaskKey(task),
        label: isSubjectTask ? task.topic : node.title,
        minutes: getPlannerTaskMinutes(task),
        state: node.state,
        subject: isSubjectTask ? task.subjectName : "",
        task,
        taskIndex: node.taskIndex,
        title: node.title,
      };
    });
    const weekday = day.dateKey ? WEEKDAYS[new Date(`${day.dateKey}T00:00:00Z`).getUTCDay()] : "";
    return {
      date: weekday ? `${weekday} ${day.date}` : "",
      dateKey: day.dateKey,
      dayIndex: day.dayIndex,
      isLocked: day.isLocked,
      isPast: Boolean(day.dateKey) && day.dateKey < todayKey,
      isToday: day.isCurrent,
      minutes: sumMinutes(tasks),
      minutesLeft: sumMinutes(tasks.filter(({ state }) => state !== "done")),
      name: day.isCurrent ? "Today" : weekday ? `${weekday} ${day.date}` : `Day ${day.number}`,
      number: day.number,
      state: day.state,
      tasks,
    };
  });
  return { days, focusDayIndex: Number(tree.focusDayId.slice("day-".length)) || 0, source };
}

/** Why a task can't leave its day. */
export function getTaskHold(board, task) {
  if (task.state === "done") return WORKLOAD_HOLDS.DONE;
  // Its first completion already counts on this date, so a redo stays with it.
  if (task.isRedo) return WORKLOAD_HOLDS.REDO;
  if (task.isMemoryReview) return WORKLOAD_HOLDS.RECALL;
  return board.days[task.dayIndex].isLocked ? WORKLOAD_HOLDS.LOCKED : "";
}

function locksChange({ completed, schedule, scheduleStartDate, today }, nextSchedule) {
  if (!isPlannerDayLockEnabled(schedule)) return false;
  const isLocked = (plan, dayIndex) => (
    getPlannerDayProgression(plan, completed, dayIndex, scheduleStartDate, today).isLocked
  );
  return schedule.some((_, dayIndex) => isLocked(schedule, dayIndex) !== isLocked(nextSchedule, dayIndex));
}

/**
 * Plans one task's move to another day. The plan is returned unchanged, with the
 * reason, when the move would touch a locked or past day, or lock or unlock any.
 */
export function planWorkloadMove(board, task, toDayIndex) {
  const { schedule } = board.source;
  const stay = (hold) => ({ hold, schedule });
  const taskHold = getTaskHold(board, task);
  if (taskHold) return stay(taskHold);
  const target = board.days[toDayIndex];
  if (!target || toDayIndex === task.dayIndex) return stay(WORKLOAD_HOLDS.SAME_DAY);
  if (target.isLocked) return stay(WORKLOAD_HOLDS.LOCKED);
  if (target.isPast) return stay(WORKLOAD_HOLDS.PAST);

  const nextSchedule = schedule.map((day, dayIndex) => {
    if (dayIndex === task.dayIndex) {
      return { ...day, tasks: day.tasks.filter((_, taskIndex) => taskIndex !== task.taskIndex) };
    }
    return dayIndex === toDayIndex ? { ...day, tasks: [...(day.tasks || []), task.task] } : day;
  });
  return locksChange(board.source, nextSchedule)
    ? stay(WORKLOAD_HOLDS.LOCK_CHANGE)
    : { hold: "", schedule: nextSchedule };
}

/** Whether any task could go to another day right now. */
export function hasMovableTask(board) {
  const openDays = board.days.filter(({ isLocked, isPast }) => !isLocked && !isPast);
  return board.days.some(({ tasks }) => tasks.some((task) => (
    !getTaskHold(board, task)
    && openDays.some(({ dayIndex }) => !planWorkloadMove(board, task, dayIndex).hold)
  )));
}

const heaviestDay = (days) => days.reduce(
  (heaviest, day) => (!heaviest || day.minutesLeft > heaviest.minutesLeft ? day : heaviest),
  null,
);

const upcomingDays = (board) => board.days
  .filter(({ dateKey, isPast }) => dateKey && !isPast)
  .sort((left, right) => left.dateKey.localeCompare(right.dateKey));

/** How many days could still be missed. None when the plan is undated, over or finished. */
export function countMissableDays(board) {
  const upcoming = upcomingDays(board);
  return upcoming.some(({ minutesLeft }) => minutesLeft) ? upcoming.length : 0;
}

/**
 * Shows the plan as "Recover backlog" would leave it after the next days were
 * missed. Tasks that moved are marked, and the days they left keep their ghosts.
 * Work that was already missed before today moves along, so it is counted too.
 */
export function previewMissedDays(board, wantedDays) {
  const upcoming = upcomingDays(board);
  const dayCount = Math.min(Math.max(1, wantedDays), upcoming.length);
  const today = upcoming[dayCount]?.dateKey ?? addDaysToDateKey(upcoming.at(-1)?.dateKey, 1);
  const { completed, schedule, scheduleStartDate } = board.source;
  const recovery = recoverPlannerBacklog(schedule, completed, { scheduleStartDate, today });
  const after = buildWorkloadBoard({ ...board.source, schedule: recovery.schedule, today });
  const missed = new Set(upcoming.slice(0, dayCount).map(({ dayIndex }) => dayIndex));

  const days = after.days.map((day, dayIndex) => {
    const before = board.days[dayIndex].tasks;
    const has = (tasks, { key }) => tasks.some((task) => task.key === key);
    return {
      ...day,
      ghosts: before.filter((task) => !has(day.tasks, task)),
      isMissed: missed.has(dayIndex),
      name: day.date || day.name,
      tasks: day.tasks.map((task) => ({ ...task, isMoved: !has(before, task) })),
    };
  });
  return {
    ...recovery,
    alreadyMissedCount: days.filter(({ dayIndex }) => board.days[dayIndex].isPast)
      .reduce((count, { ghosts }) => count + ghosts.length, 0),
    board: { ...after, days },
    dayCount,
    heaviestAfter: heaviestDay(days.filter(({ isPast }) => !isPast)),
    heaviestBefore: heaviestDay(upcoming),
  };
}
