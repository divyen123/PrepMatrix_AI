import { academicProfileStorageKey } from "./academicProfileScope.js";
import { SUBJECTS } from "./labMissions.js";
import { campaignStatus, isCampaign, levels, missionKey } from "./labCampaign.js";
import { labScenarios } from "./labScenarios.js";
import { algorithms, algorithmKey, algorithmStatus, tiers } from "./labAlgorithms.js";

export const AWARDS = { play: 20, code: 40, challenge: 30 };
// Live games have three levels per topic, and the last one is the boss.
export const LIVE_XP = [30, 50, 80];
export const liveKey = (id, index) => id + ".live" + (index ? "." + (index + 1) : "");
export const liveStars = (records, id) => LIVE_XP.map((_, i) => records[liveKey(id, i)] || 0);
export const missionXP = (mode, variant, scenario) => AWARDS[mode] + (scenario ? 0 : levels[variant].bonus);
const recordXP = new Map();
const prerequisites = new Map();
for (const id of Object.keys(SUBJECTS)) {
  recordXP.set(id + ".code", AWARDS.code);
  LIVE_XP.forEach((xp, i) => recordXP.set(liveKey(id, i), xp));
  for (const mode of ["play", "challenge"]) {
    levels.forEach((_, i) => recordXP.set(missionKey(id, mode, i), missionXP(mode, i)));
    for (const algorithm of Object.keys(algorithms[id] ?? {})) {
      tiers.forEach((level, i) => {
        const key = algorithmKey(id, mode, algorithm, i);
        recordXP.set(key, level[mode]);
        if (i && mode === "challenge") prerequisites.set(key, algorithmKey(id, mode, algorithm, i - 1));
      });
    }
  }
}
for (const [path, scenario] of Object.entries(labScenarios)) {
  for (const [id] of scenario.stages) recordXP.set(missionKey(id, "challenge", 0, path), AWARDS.challenge);
}

// Preserve earned stars and XP when older profiles and offline saves sync.
// Retired records are never eligible for new awards or recommendations.
for (const id of Object.keys(SUBJECTS)) recordXP.set(id + ".mastery", 60);
const retiredWithExpert = [
  "dispatch", "paging", "seek", "allocation", "banker", "translation",
  "joins", "groups", "indexScan", "locks", "recovery", "closure",
];
for (const id of ["bst", "hash", "heap", "bfs", "trie", "union", ...retiredWithExpert]) {
  recordXP.set(id + ".standard", 20);
  recordXP.set(id + ".advanced", 35);
}
for (const id of retiredWithExpert) recordXP.set(id + ".expert", 50);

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
  // Merge both devices before checking prerequisites. Practice and separate
  // scenario stages never unlock a later daily challenge.
  for (const [key, required] of prerequisites) if (!records[required]) delete records[key];
  for (const id of Object.keys(SUBJECTS)) {
    for (let i = 1; i < levels.length; i++) {
      if (!records[missionKey(id, "challenge", i - 1)]) delete records[missionKey(id, "challenge", i)];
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

export function awardLab(progress, { id, mode, stars, daily, variant = 0, scenario = "", algorithm = "" }, { day }) {
  if (typeof id !== "string" || !Object.hasOwn(SUBJECTS, id) || typeof mode !== "string") return progress;
  if (mode === "live") {
    if (![0, 1, 2].includes(variant) || ![1, 2, 3].includes(stars) || scenario || algorithm) return progress;
    const key = liveKey(id, variant);
    return { ...progress, records: { ...progress.records, [key]: Math.max(stars, progress.records[key] || 0) } };
  }
  if (!Object.hasOwn(AWARDS, mode) || ![1, 2, 3].includes(stars)) return progress;
  if (!Number.isInteger(variant) || !levels[variant] || (!isCampaign(mode) && variant !== 0)) return progress;
  if (typeof scenario !== "string" || (scenario && (mode !== "challenge" || !Object.hasOwn(labScenarios, scenario)))) return progress;
  if (scenario && !labScenarios[scenario].stages.some(([topic, , , stage]) => id === topic && variant === stage)) return progress;
  if (typeof algorithm !== "string") return progress;
  if (algorithm) {
    if (scenario || !isCampaign(mode) || !Object.hasOwn(algorithms[id] ?? {}, algorithm) ||
        variant >= algorithmStatus(progress.records, id, mode, algorithm).unlocked) return progress;
  } else if (!scenario && mode === "challenge" && variant >= campaignStatus(progress.records, id, mode).unlocked) return progress;
  const key = algorithm ? algorithmKey(id, mode, algorithm, variant) : missionKey(id, mode, variant, scenario);
  if (!recordXP.has(key)) return progress;
  const records = { ...progress.records, [key]: Math.max(stars, progress.records[key] || 0) };
  const days = daily && !progress.days.includes(day) ? [day, ...progress.days].slice(0, 366) : progress.days;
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
  }).filter(Boolean).sort((a, b) => b.completed - a.completed)[0] ??
    Object.keys(SUBJECTS).flatMap(id => ["play", "challenge"].map(mode => ({
      id, mode, completed: campaignStatus(records, id, mode).completed,
    }))).filter(item => item.completed < levels.length).sort((a, b) => b.completed - a.completed)[0];
  return { xp, streak, stars, level: 1 + Math.floor(xp / 150), next };
}
