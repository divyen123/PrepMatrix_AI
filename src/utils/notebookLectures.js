export const LECTURE_LANGUAGES = Object.freeze({ en: "English", ta: "Tamil", hi: "Hindi" });

function searchTerm(value) {
  return String(value || "")
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|\b\d{7,}\b/giu, "")
    .replace(/\s+/gu, " ").trim().slice(0, 100);
}

export function lectureQuery(topic, subject, language) {
  const title = searchTerm(topic);
  if (!title || !Object.hasOwn(LECTURE_LANGUAGES, language)) return "";
  const context = searchTerm(subject);
  const includeSubject = context && !title.toLowerCase().includes(context.toLowerCase())
    && !/^(learning source|general)$/iu.test(context);
  const languageHint = language === "hi" ? "Hindi हिन्दी" : LECTURE_LANGUAGES[language];
  return [title, includeSubject ? context : "", "lecture in", languageHint].filter(Boolean).join(" ");
}

export function youtubeSearchUrl(query) {
  const url = new URL("https://www.youtube.com/results");
  url.searchParams.set("search_query", query);
  return url;
}

export function validYoutubeId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/u.test(id);
}
