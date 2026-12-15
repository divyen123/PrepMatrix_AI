import { isPlannerTaskCompleted, isPlannerTaskRecheckPending } from "./plannerScheduleProgress.js";
import { getScheduleDateKey, toLocalDateKey } from "./scheduleDates.js";

function getScheduledTasks(day) {
  return Array.isArray(day?.tasks)
    ? day.tasks.filter((task) => typeof task?.task === "string" && task.task.trim())
    : [];
}

export function getStudyMomentumDailyMetrics({
  schedule = [],
  completed = [],
  scheduleStartDate = "",
  today = new Date(),
} = {}) {
  const todayKey = toLocalDateKey(today);
  let todayTotal = 0;
  let todayCompleted = 0;

  if (!todayKey) return { todayCompleted, todayTotal, todayProgress: 0 };

  (Array.isArray(schedule) ? schedule : []).forEach((day, index) => {
    const dateKey = getScheduleDateKey(day, index, scheduleStartDate);
    if (dateKey !== todayKey) return;

    const tasks = getScheduledTasks(day);
    if (tasks.length === 0) return;
    const doneCount = tasks.filter((task) => (
      isPlannerTaskCompleted(task, completed) && !isPlannerTaskRecheckPending(task)
    )).length;

    todayTotal += tasks.length;
    todayCompleted += doneCount;
  });

  return {
    todayCompleted,
    todayTotal,
    todayProgress: todayTotal === 0 ? 0 : Math.round((todayCompleted / todayTotal) * 100),
  };
}
