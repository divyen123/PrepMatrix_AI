import { addDaysToDateKey, getScheduleDateKey, toLocalDateKey } from "./scheduleDates.js";
import { isPlannerDayLockEnabled, withPlannerDayLock } from "./plannerScheduleProgress.js";

const validDate = date => typeof date === "string" && /^\d{4}-\d\d-\d\d$/u.test(date) && toLocalDateKey(date) === date;
const duration = /[·•]\s*(\d+)\s*(?:min(?:ute)?s?|m)$/iu;

export function scheduleSectionTime(task) {
  const label = String(task.time || "").trim() || "Morning";
  return Number.isInteger(task.durationMinutes) && task.durationMinutes > 0 && !duration.test(label)
    ? label + " · " + task.durationMinutes + " min" : label;
}

// The visible group on both existing and new links is "Day N · YYYY-MM-DD".
// Anchor the first selected day to the recipient's start, retaining skipped
// dates and rest days. UTC day numbers avoid DST and local midnight shifts.
function dayOffsets(sections) {
  const groups = [...new Set(sections.map(part => part.group))];
  const dates = groups.map(group => /(\d{4}-\d\d-\d\d)$/u.exec(group)?.[1]);
  const ordinals = groups.map(group => Number(/^Day (\d+)\b/iu.exec(group)?.[1]));
  let days;
  if (dates.every(validDate)) days = dates.map(date => Date.parse(date) / 86400000);
  else if (ordinals.every(n => Number.isSafeInteger(n) && n > 0)) days = ordinals;
  else days = groups.map((_, i) => i);
  const first = Math.min(...days);
  return new Map(groups.map((group, i) => [group, days[i] - first]));
}

export function hasSharedSchedule(schedule, key) {
  if (!key) return false;
  return schedule.some(day => day.tasks?.some(task => typeof task.id === "string" && task.id.startsWith(key + "-")));
}

// The preview and the final save use the same calendar calculation.
export function shiftedSchedule(sections, { start, keep = true, hours = 2, minutes = 30 }, key = "") {
  if (!validDate(start) || !sections.length || typeof keep !== "boolean") return [];
  if (!keep && (!Number.isInteger(hours) || hours < 1 || hours > 12 || ![20, 30, 45, 60].includes(minutes))) return [];
  const offsets = keep && dayOffsets(sections);
  const days = new Map();
  for (const [i, part] of sections.entries()) {
    const offset = keep ? offsets.get(part.group) : Math.floor(i / Math.floor(hours * 60 / minutes));
    const date = addDaysToDateKey(start, offset);
    if (!validDate(date)) return [];
    if (!days.has(date)) days.set(date, { date, tasks: [] });
    const label = part.text.trim();
    const length = Number(duration.exec(part.title)?.[1]);
    days.get(date).tasks.push({
      ...(key && { id: key + "-" + (i + 1) }),
      source: "shared-schedule", task: label, topic: label, unitType: "topic",
      time: keep ? part.title : "Morning · " + minutes + " min",
      durationMinutes: keep ? (length > 0 && length <= 1440 ? length : 30) : minutes,
    });
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function mergeSharedSchedule(schedule, base, shifted, completed = []) {
  if (!shifted.length) return [];
  const days = new Map(schedule.map((day, index) => {
    const date = getScheduleDateKey(day, index, base);
    return [date, { ...day, date, tasks: [...(day.tasks || [])] }];
  }));
  if (days.size !== schedule.length || days.has("")) return [];
  // Planner completion records can use labels, including ones for removed tasks.
  const names = new Set(completed.map(c => typeof c === "string" ? c : c?.taskId ?? c?.id ?? c?.task ?? c?.taskName));
  for (const day of days.values()) {
    for (const task of day.tasks) names.add(task.task);
  }
  for (const incoming of shifted) {
    const day = days.get(incoming.date) || { date: incoming.date, tasks: [] };
    for (const task of incoming.tasks) {
      let label = task.task;
      for (let n = 2; names.has(label); n++) label = task.task + " (" + n + ")";
      names.add(label);
      day.tasks.push({ ...task, task: label });
    }
    days.set(day.date, day);
  }
  const merged = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((day, i) => ({ ...day, day: i + 1 }));
  return withPlannerDayLock(merged, isPlannerDayLockEnabled(schedule));
}
