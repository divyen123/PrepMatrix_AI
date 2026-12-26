import {
  getPlannerDayProgression,
  isPlannerRevisionDay,
  isPlannerTaskPending,
} from "./plannerScheduleProgress.js";
import { getScheduleDateKey, toLocalDateKey } from "./scheduleDates.js";

export const PLANNER_BACKLOG_RESULTS = Object.freeze({
  RECOVERED: "recovered",
  NOTHING_MISSED: "nothing-missed",
  NO_DATES: "no-dates",
  NO_DAYS_LEFT: "no-days-left",
  KEPT_FOR_UNLOCK: "kept-for-unlock",
});

function isMissedTask(task, completed) {
  return typeof task?.task === "string"
    && Boolean(task.task.trim())
    && isPlannerTaskPending(task, completed);
}

// A day unlocked early by a quiz keeps a signature of the study day before it.
// Changing that day's tasks, or filling a revision day in between, would lock
// the unlocked day again. Once its own date arrives the signature is moot.
function getUnlockProtectedDayIndexes(schedule, completed, scheduleStartDate, today) {
  const todayKey = toLocalDateKey(today);
  const protectedDayIndexes = new Set();

  schedule.forEach((_, dayIndex) => {
    const progression = getPlannerDayProgression(
      schedule,
      completed,
      dayIndex,
      scheduleStartDate,
      today,
    );
    if (!progression.isQuizUnlocked || progression.dateKey <= todayKey) return;

    for (let index = progression.sourceDayIndex; index < dayIndex; index += 1) {
      protectedDayIndexes.add(index);
    }
  });

  return protectedDayIndexes;
}

/**
 * Levels the workload by always topping up the lightest day (the earliest one
 * on a tie), then hands the tasks out in plan order so the oldest missed work
 * lands on the earliest day that takes any.
 */
function spreadTasks(tasks, destinations) {
  const loads = destinations.map(({ day }) => day.tasks?.length || 0);
  const shares = destinations.map(() => 0);

  tasks.forEach(() => {
    const lightest = loads.indexOf(Math.min(...loads));
    loads[lightest] += 1;
    shares[lightest] += 1;
  });

  const tasksByDayIndex = new Map();
  let offset = 0;
  destinations.forEach(({ dayIndex }, index) => {
    if (!shares[index]) return;
    tasksByDayIndex.set(dayIndex, tasks.slice(offset, offset + shares[index]));
    offset += shares[index];
  });
  return tasksByDayIndex;
}

/**
 * Moves unfinished tasks from days before today onto today and the remaining
 * study days. Every other task stays on its own day, no task is dropped, and
 * revision days are only used when no study day is left. The input schedule is
 * never mutated, and is returned as is when nothing moves.
 */
export function recoverPlannerBacklog(
  schedule = [],
  completed = [],
  { scheduleStartDate = "", today = new Date() } = {},
) {
  const unchanged = (result, missedTaskCount = 0) => ({
    changed: false,
    destinationDayCount: 0,
    missedTaskCount,
    movedTaskCount: 0,
    result,
    schedule,
  });

  if (!Array.isArray(schedule) || schedule.length === 0) {
    return unchanged(PLANNER_BACKLOG_RESULTS.NOTHING_MISSED);
  }

  const todayKey = toLocalDateKey(today);
  const days = schedule.map((day, dayIndex) => ({
    dateKey: getScheduleDateKey(day, dayIndex, scheduleStartDate),
    day,
    dayIndex,
  }));
  if (!days.some(({ dateKey }) => dateKey)) {
    return unchanged(PLANNER_BACKLOG_RESULTS.NO_DATES);
  }

  const protectedDayIndexes = getUnlockProtectedDayIndexes(
    schedule,
    completed,
    scheduleStartDate,
    today,
  );
  const missedTasks = [];
  const recoveredDayIndexes = new Set();
  let missedTaskCount = 0;

  days.forEach(({ dateKey, day, dayIndex }) => {
    if (!dateKey || dateKey >= todayKey || !Array.isArray(day?.tasks)) return;

    const missed = day.tasks.filter((task) => isMissedTask(task, completed));
    missedTaskCount += missed.length;
    if (!missed.length || protectedDayIndexes.has(dayIndex)) return;

    missedTasks.push(...missed);
    recoveredDayIndexes.add(dayIndex);
  });

  if (missedTaskCount === 0) return unchanged(PLANNER_BACKLOG_RESULTS.NOTHING_MISSED);
  if (missedTasks.length === 0) {
    return unchanged(PLANNER_BACKLOG_RESULTS.KEPT_FOR_UNLOCK, missedTaskCount);
  }

  const remainingDays = days.filter(({ dateKey, day, dayIndex }) => (
    day && dateKey && dateKey >= todayKey && !protectedDayIndexes.has(dayIndex)
  ));
  const studyDays = remainingDays.filter(({ day }) => !isPlannerRevisionDay(day));
  const destinations = studyDays.length ? studyDays : remainingDays;
  if (!destinations.length) {
    return unchanged(PLANNER_BACKLOG_RESULTS.NO_DAYS_LEFT, missedTaskCount);
  }

  const tasksByDayIndex = spreadTasks(missedTasks, destinations);

  return {
    changed: true,
    destinationDayCount: tasksByDayIndex.size,
    missedTaskCount,
    movedTaskCount: missedTasks.length,
    result: PLANNER_BACKLOG_RESULTS.RECOVERED,
    schedule: schedule.map((day, dayIndex) => {
      if (recoveredDayIndexes.has(dayIndex)) {
        return { ...day, tasks: day.tasks.filter((task) => !isMissedTask(task, completed)) };
      }
      if (tasksByDayIndex.has(dayIndex)) {
        return { ...day, tasks: [...(day.tasks || []), ...tasksByDayIndex.get(dayIndex)] };
      }
      return day;
    }),
  };
}
