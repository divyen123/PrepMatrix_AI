import { academicProfileStorageKey } from "./academicProfileScope.js";
import { SUBJECTS } from "./labMissions.js";

export const AWARDS = { play: 20, code: 40, challenge: 30, mastery: 60 };
export const ARCADE_GROUPS = {
  structures: ["bst", "hash", "heap", "bfs", "trie", "union"],
  os: ["dispatch", "paging", "seek", "allocation", "banker", "translation"],
  dbms: ["joins", "groups", "indexScan", "locks", "recovery", "closure"],
};
export const ARCADE_AWARDS = { standard: 20, advanced: 35, expert: 50 };
export const arcadeLevels = id => ARCADE_GROUPS.structures.includes(id)
  ? ["standard", "advanced"] : Object.keys(ARCADE_AWARDS);
export const ARCADE_KEYS = Object.values(ARCADE_GROUPS).flatMap(ids =>
  ids.flatMap(id => arcadeLevels(id).map(level => id + "." + level)));

// Clients and the server share this list of valid record keys. Arcade
// difficulties earn independent ratings without becoming mission modes.
const recordXP = new Map(ARCADE_KEYS.map(key => [key, ARCADE_AWARDS[key.split(".")[1]]]));
for (const id of Object.keys(SUBJECTS)) {
  for (const [mode, xp] of Object.entries(AWARDS)) recordXP.set(id + "." + mode, xp);
}

export function labCalendar(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return { day, week: Math.floor((day + 3) / 7) };
}

// Only known topics, modes and numeric bests can enter the profile snapshot.
// This merge is commutative, so reconnects and out-of-order replies are safe.
export function mergeLabProgress(left, right, today = Infinity) {
  const records = {}, weekly = {};
  const days = new Set();
  for (const data of [left, right]) {
    if (!data) continue;
    for (const name of recordXP.keys()) {
      const stars = data.records?.[name];
      if ([1, 2, 3].includes(stars)) records[name] = Math.max(records[name] || 0, stars);
    }
    for (const id of Object.keys(SUBJECTS)) {
      const entry = data.weekly?.[id];
      if (!Number.isSafeInteger(entry?.week) || entry.week < 0 || entry.week > Math.floor((today + 4) / 7) ||
        !Number.isSafeInteger(entry?.score) || entry.score < 0) continue;
      const best = weekly[id];
      if (!best || entry.week > best.week || (entry.week === best.week && entry.score < best.score)) {
        weekly[id] = { week: entry.week, score: entry.score };
      }
    }
    if (Array.isArray(data.days)) {
      for (const day of data.days) if (Number.isSafeInteger(day) && day > 0 && day <= today + 1) days.add(day);
    }
  }
  return { records, days: [...days].sort((a, b) => b - a).slice(0, 366), weekly };
}

export function readLabProgress(profile, storage) {
  const key = academicProfileStorageKey(profile, "lab-progress");
  try {
    if (key) return mergeLabProgress(JSON.parse((storage ?? localStorage).getItem(key)));
  } catch { /* A damaged or unavailable cache must not block a mission. */ }
  return mergeLabProgress();
}

export function saveLabProgress(profile, data, storage) {
  const key = academicProfileStorageKey(profile, "lab-progress");
  if (!key) return false;
  try {
    (storage ?? localStorage).setItem(key, JSON.stringify(data));
    return true;
  } catch { return false; }
}

export function awardLab(progress, { id, mode, stars, daily, score }, { day, week }) {
  if (typeof id !== "string" || typeof mode !== "string") return progress;
  const key = id + "." + mode;
  const mission = Object.hasOwn(SUBJECTS, id);
  if (mission && mode === "duel") {
    if (!Number.isSafeInteger(score) || score < 0) return progress;
    const best = progress.weekly[id];
    if (best?.week === week && best.score <= score) return progress;
    return { ...progress, weekly: { ...progress.weekly, [id]: { week, score } } };
  }
  if (!recordXP.has(key) || ![1, 2, 3].includes(stars)) return progress;
  const records = { ...progress.records, [key]: Math.max(stars, progress.records[key] || 0) };
  const days = mission && daily && !progress.days.includes(day) ? [day, ...progress.days].slice(0, 366) : progress.days;
  return { ...progress, records, days };
}

export function labStats({ records, days }, day) {
  const xp = Object.keys(records).reduce((sum, key) => sum + (recordXP.get(key) ?? 0), 0) + days.length * 10;
  let streak = 0;
  const latest = days.includes(day) ? day : day - 1;
  while (days.includes(latest - streak)) streak++;
  const stars = Object.values(records).reduce((a, b) => a + b, 0);
  const next = Object.keys(SUBJECTS).map(id => {
    const mode = Object.keys(AWARDS).find(mode => !records[id + "." + mode]);
    return mode && { id, mode, completed: Object.keys(AWARDS).filter(m => records[id + "." + m]).length };
  }).filter(Boolean).sort((a, b) => b.completed - a.completed)[0];
  return { xp, streak, stars, level: 1 + Math.floor(xp / 150), next };
}
