import { academicProfileStorageKey } from "./academicProfileScope.js";
import { addDaysToDateKey, getScheduleDateKey, toLocalDateKey } from "./scheduleDates.js";

export function readStudy(profile, kind, fallback = null) {
  const key = academicProfileStorageKey(profile, "study-" + kind);
  try { return (key && JSON.parse(localStorage.getItem(key))) || fallback; }
  catch { return fallback; }
}
export function saveStudy(profile, kind, value) {
  const key = academicProfileStorageKey(profile, "study-" + kind);
  if (!key) return false;
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent("study-change", { detail: { kind, profile } }));
    return true;
  } catch { return false; }
}

export function focusSummary(log, today = toLocalDateKey(new Date())) {
  const totals = {};
  for (const entry of log) totals[entry.date] = (totals[entry.date] || 0) + entry.minutes;
  let cursor = totals[today] ? today : addDaysToDateKey(today, -1);
  let streak = 0;
  while (totals[cursor]) {
    streak++;
    cursor = addDaysToDateKey(cursor, -1);
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDaysToDateKey(today, i - 6);
    return { date, minutes: totals[date] || 0 };
  });
  return { streak, week, minutes: week.reduce((n, d) => n + d.minutes, 0) };
}

export function reviewCard(card, remembered, date = toLocalDateKey(new Date())) {
  const intervals = [1, 3, 7, 14, 30];
  const level = remembered ? Math.min(card.level + 1, intervals.length) : 0;
  return { ...card, level, missed: (card.missed || 0) + Number(!remembered), due: addDaysToDateKey(date, intervals[level - 1] || 1) };
}

export function addCards(profile, item) {
  const cards = readStudy(profile, "cards", []);
  const today = toLocalDateKey(new Date());
  let added = 0;
  for (const section of item.sections) {
    if (cards.some(c => c.deck === item.title && c.title === section.title)) continue;
    cards.push({ title: section.title, deck: item.title, text: section.text.slice(0, 2400), level: 0, missed: 0, due: today });
    added++;
  }
  if (!saveStudy(profile, "cards", cards)) throw Error("Device storage is full or unavailable.");
  return added;
}

// Merge by calendar date. Existing tasks, completed labels and linked source IDs stay untouched.
export function personalizeSchedule(schedule, base, sections, start, hours, minutes, preserveDays = false) {
  if (!toLocalDateKey(start) || !(hours >= 1 && hours <= 12) || ![20, 30, 45, 60].includes(minutes)) return [];
  const days = new Map(schedule.map((d, i) => {
    const date = getScheduleDateKey(d, i, base);
    return [date, { ...d, date, tasks: [...(d.tasks || [])] }];
  }));
  if (days.size !== schedule.length || days.has("")) return [];
  const names = new Set(schedule.flatMap(d => (d.tasks || []).map(t => t.task)));
  const labels = [...new Set(sections.map(s => s.group))];
  sections.forEach((part, i) => {
    const n = preserveDays ? labels.indexOf(part.group) : Math.floor(i / Math.floor(hours * 60 / minutes));
    const date = addDaysToDateKey(start, n);
    const day = days.get(date) || { date, tasks: [] };
    const label = part.text.slice(0, 300);
    let task = label;
    for (let j = 2; names.has(task); j++) task = label + " (" + j + ")";
    names.add(task);
    day.tasks.push({ task, time: preserveDays ? part.title : "Morning",
      topic: label, unitType: "topic", durationMinutes: minutes });
    days.set(date, day);
  });
  return Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date)).map((d, i) => ({ ...d, day: i + 1 }));
}
