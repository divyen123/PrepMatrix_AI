import { academicProfileStorageKey } from "../academicProfileScope.js";

// One unfinished run per topic. Without a profile it lasts until the page closes.
const session = new Map();
const keyFor = (profile, id) => academicProfileStorageKey(profile, "lab-live", id);

export function readLiveRun(profile, id, storage) {
  const key = keyFor(profile, id);
  let saved = session.get(key + id);
  try { if (key) saved = JSON.parse((storage ?? localStorage).getItem(key)) ?? saved; } catch { /* Start a new run instead. */ }
  const count = value => Number.isSafeInteger(value) && value >= 0;
  if (!saved || ![0, 1, 2].includes(saved.index) || !count(saved.seed) || !count(saved.ticks) || saved.ticks > 900 || !count(saved.rewinds) || !Array.isArray(saved.log) || saved.log.length > 3000) return null;
  return saved.log.every(entry => Array.isArray(entry) && count(entry[0]) && entry[1] && typeof entry[1] === "object") ? saved : null;
}

export function saveLiveRun(profile, id, run, storage) {
  const key = keyFor(profile, id);
  session.set(key + id, run);
  try { if (key) (storage ?? localStorage).setItem(key, JSON.stringify(run)); } catch { /* Play on from memory. */ }
}
