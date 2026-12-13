import { academicProfileStorageKey, onAcademicProfileBrowserDataCleared } from "./academicProfileScope.js";

// Keep the current session usable when browser storage is disabled or full.
const unsavedLayouts = new Map();
const layoutKey = (profile) => academicProfileStorageKey(profile, "notebook-lecture-player");
onAcademicProfileBrowserDataCleared((profile) => unsavedLayouts.delete(layoutKey(profile)));

function playerLayout(bounds) {
  const { left, top, width } = bounds || {};
  if (![left, top, width].every(Number.isFinite) || left < 0 || top < 0 || width < 200) return null;
  // Height follows the video aspect ratio and the player's title bar.
  return { left, top, width };
}

export function readLecturePlayerLayout(profile, runtime = globalThis) {
  const key = layoutKey(profile);
  if (unsavedLayouts.has(key)) return unsavedLayouts.get(key);
  try {
    return key ? playerLayout(JSON.parse(runtime.localStorage.getItem(key))) : null;
  } catch {
    return null;
  }
}

export function saveLecturePlayerLayout(profile, bounds, runtime = globalThis) {
  const layout = playerLayout(bounds);
  if (!layout) return;
  const key = layoutKey(profile);
  try {
    if (key) {
      runtime.localStorage.setItem(key, JSON.stringify(layout));
      unsavedLayouts.delete(key);
      return;
    }
  } catch {
    // The in-memory fallback below takes precedence over any stale saved value.
  }
  unsavedLayouts.set(key, layout);
}
