import { academicProfileStorageKey } from "./academicProfileScope.js";

export function previewKey(profileId, paperId) {
  return paperId ? academicProfileStorageKey(profileId, "paper-preview", paperId) : "";
}

// Keep question numbers stable across zoom levels and screen sizes.
export function previewPages(questions) {
  const pages = [];
  questions.forEach((question, index) => {
    if (index % 5 === 0) pages.push([]);
    pages.at(-1).push({ question, number: index + 1 });
  });
  return pages;
}

export function practiceSeconds(timer, now) {
  if (timer.endsAt) return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
  return timer.remaining;
}

export function restorePreview(saved, questionCount, pageCount, duration) {
  const entries = {};
  for (let i = 1; i <= questionCount; i++) {
    const entry = saved?.entries?.[i];
    if (entry) entries[i] = {
      highlight: entry.highlight === true,
      note: typeof entry.note === "string" ? entry.note : "",
      answer: typeof entry.answer === "string" ? entry.answer : "",
    };
  }
  const { endsAt, remaining, finished } = saved?.timer || {};
  return {
    entries,
    page: Number.isInteger(saved?.page) && saved.page >= 0 && saved.page < pageCount ? saved.page : 0,
    timer: {
      endsAt: Number.isFinite(endsAt) && endsAt > 0 ? endsAt : null,
      remaining: Number.isFinite(remaining) && remaining >= 0 && remaining <= duration ? remaining : duration,
      finished: finished === true,
      paused: saved?.timer?.paused === true,
    },
  };
}
