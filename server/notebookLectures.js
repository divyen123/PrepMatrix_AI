import { LECTURE_LANGUAGES, lectureQuery, validYoutubeId, youtubeSearchUrl } from "../src/utils/notebookLectures.js";

const MAX_CACHED_QUERIES = 300;
const SIX_HOURS = 6 * 60 * 60 * 1000;
const LANGUAGE_MARKERS = {
  ta: /\btamil\b|\p{Script=Tamil}/iu,
  hi: /\bhindi\b|\bhinglish\b|\p{Script=Devanagari}/iu,
  en: /\bin english\b|\benglish (?:lecture|tutorial)\b/iu,
};

function text(field) {
  return field?.simpleText || field?.runs?.map((run) => run.text).join("") || "";
}

function clockDuration(value) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/u.exec(value);
  if (!match) return "";
  const [, hours, minutes = "0", seconds = "0"] = match;
  return (hours ? hours + ":" + minutes.padStart(2, "0") : minutes) + ":" + seconds.padStart(2, "0");
}

async function apiVideos(query, language, key, request) {
  async function list(resource, params) {
    const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
    url.search = new URLSearchParams(params);
    const response = await request(url, { headers: { "X-Goog-Api-Key": key } });
    if (!response.ok) throw new Error("YouTube lookup failed");
    return (await response.json()).items || [];
  }
  const results = await list("search", {
    part: "snippet", type: "video", q: query, relevanceLanguage: language,
    videoEmbeddable: "true", videoSyndicated: "true",
    safeSearch: "strict", maxResults: "12", fields: "items(id/videoId)",
  });
  const ids = results.map((item) => item.id?.videoId).filter(validYoutubeId);
  if (!ids.length) return [];
  const details = await list("videos", {
    part: "snippet,contentDetails", id: ids.join(","),
    fields: "items(id,snippet(title,channelTitle,description,defaultAudioLanguage),contentDetails(duration))",
  });
  return details.map(({ id, snippet, contentDetails }) => ({
    id, title: snippet.title, channel: snippet.channelTitle, description: snippet.description,
    audio: snippet.defaultAudioLanguage?.split("-")[0].toLowerCase(),
    duration: clockDuration(contentDetails?.duration),
  }));
}

function publicVideo({ videoRenderer: item, lockupViewModel: card }) {
  if (item) return {
    id: item.videoId, title: text(item.title), channel: text(item.ownerText),
    description: text(item.detailedMetadataSnippets?.[0]?.snippetText),
    duration: text(item.lengthText),
  };
  if (card?.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO") return null;
  const meta = card.metadata?.lockupMetadataViewModel;
  const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];
  const overlays = card.contentImage?.thumbnailViewModel?.overlays || [];
  const avatar = meta?.image?.decoratedAvatarViewModel
    || rows[0]?.metadataParts?.[0]?.avatarStack?.avatarStackViewModel?.avatars?.[0]?.decoratedAvatarViewModel;
  return {
    id: card.contentId, title: meta?.title?.content,
    channel: avatar?.a11yLabel?.replace(/^Go to channel\s+/iu, "") || rows[0]?.metadataParts?.[0]?.text?.content,
    description: rows[2]?.metadataParts?.[0]?.text?.content,
    duration: overlays.find((overlay) => overlay.thumbnailBottomOverlayViewModel)
      ?.thumbnailBottomOverlayViewModel.badges?.[0]?.thumbnailBadgeViewModel?.text,
  };
}

// Keyless installations can use the metadata included in public YouTube search
// results. Read JSON only. If the page format changes, the UI offers a search.
async function publicVideos(query, request) {
  const url = youtubeSearchUrl(query);
  url.searchParams.set("hl", "en");
  const response = await request(url);
  if (!response.ok) throw new Error("YouTube search unavailable");
  const html = await response.text();
  const json = /var ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/su.exec(html)?.[1];
  if (!json) return [];
  const sections = JSON.parse(json).contents?.twoColumnSearchResultsRenderer
    ?.primaryContents?.sectionListRenderer?.contents || [];
  return sections.flatMap((section) => section.itemSectionRenderer?.contents || [])
    .map(publicVideo).filter(Boolean);
}

export function selectLectures(candidates, topic, language) {
  const terms = topic.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) || [];
  const keywords = terms.filter((word) => word.length > 1 && !/^(the|to|of|and|in|introduction|basics|for|an)$/u.test(word))
    .map((word) => word.replace(/^([a-z]{3,}[^s])s$/u, "$1"));
  const ranked = [];
  for (const item of candidates) {
    const { id, title, channel, duration, audio } = item;
    if (!validYoutubeId(id) || !title || !channel || !/^(?:\d+:)?\d{1,2}:\d{2}$/u.test(duration)) continue;
    const seconds = duration.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
    if (seconds < 120 || ranked.some((video) => video.id === id)) continue;
    const label = title + " " + channel;
    const description = (item.description || "").slice(0, 220);
    const explicit = LANGUAGE_MARKERS[language].test(label);
    if (audio && audio !== language) continue;
    if (!audio && !explicit) {
      if (language !== "en" && !LANGUAGE_MARKERS[language].test(description)) continue;
      if (language === "en" && (LANGUAGE_MARKERS.hi.test(label) || LANGUAGE_MARKERS.ta.test(label)
        || /\b(?:in hindi|in tamil|in telugu|in bengali|in kannada|in malayalam|in urdu)\b/iu.test(label + " " + description))) continue;
    }
    const hits = keywords.filter((word) => title.toLowerCase().includes(word)).length;
    // Localized titles can use a different script from the notebook topic.
    if (keywords.length && !hits && !/[\p{Script=Tamil}\p{Script=Devanagari}]/u.test(title + topic)
      && !keywords.some((word) => description.toLowerCase().includes(word))) continue;
    const namedLanguage = label.toLowerCase().includes(LECTURE_LANGUAGES[language].toLowerCase());
    const languageScore = audio ? 10 : namedLanguage ? 6 : explicit ? 2 : 0;
    const score = languageScore + Math.min(hits, 3) + (seconds >= 300 && seconds <= 3600 ? 1 : 0);
    ranked.push({ id, title: title.slice(0, 200), channel: channel.slice(0, 100), duration, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, 2).map(({ id, title, channel, duration }) => ({ id, title, channel, duration }));
}

export function createLectureFinder({ fetchImpl = fetch, apiKey = process.env.YOUTUBE_API_KEY } = {}) {
  const cache = new Map();
  const pending = new Map();
  return async function findLectures(topic, subject, language) {
    const query = lectureQuery(topic, subject, language);
    if (!query) return [];
    const key = query.toLowerCase();
    const cached = cache.get(key);
    if (cached?.until > Date.now()) return cached.videos;
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= 8) return [];
    const signal = AbortSignal.timeout(6500);
    const request = (url, init) => fetchImpl(url, { ...init, signal, redirect: "error" });
    const lookup = (apiKey ? apiVideos(query, language, apiKey, request) : publicVideos(query, request))
      .then((items) => selectLectures(items, topic, language))
      .catch(() => [])
      .then((videos) => {
        if (cache.size >= MAX_CACHED_QUERIES) cache.delete(cache.keys().next().value);
        cache.set(key, { videos, until: Date.now() + (videos.length ? SIX_HOURS : 30000) });
        return videos;
      })
      .finally(() => pending.delete(key));
    pending.set(key, lookup);
    return lookup;
  };
}
