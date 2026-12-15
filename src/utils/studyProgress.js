import { mergeSharedSchedule, shiftedSchedule } from "./sharedSchedule.js";
import { academicProfileStorageKey } from "./academicProfileScope.js";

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

// Merge by calendar date. Existing tasks, completed labels and linked source IDs stay untouched.
export function personalizeSchedule(schedule, base, sections, start, hours, minutes, preserveDays = false) {
  const shifted = shiftedSchedule(sections, { start, hours, minutes, keep: preserveDays });
  return mergeSharedSchedule(schedule, base, shifted);
}
