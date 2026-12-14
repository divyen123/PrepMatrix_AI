import { academicProfileStorageKey, onAcademicProfileBrowserDataCleared } from "./academicProfileScope.js";

const EMBED_HOST = "https://www.youtube-nocookie.com";
const PROGRESS_KEY = "notebook-lecture-progress";
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;
const unsavedPositions = new Map();
let apiLoading;

onAcademicProfileBrowserDataCleared((profile) => {
  const prefix = academicProfileStorageKey(profile, PROGRESS_KEY) + ":";
  for (const key of unsavedPositions.keys()) {
    if (key.startsWith(prefix)) unsavedPositions.delete(key);
  }
});

function progressKey(profile, videoId) {
  return academicProfileStorageKey(profile, PROGRESS_KEY, videoId) || `:${videoId}`;
}

export function lectureEmbedUrl(profile, videoId, origin, runtime = globalThis) {
  const url = new URL(`/embed/${videoId}`, EMBED_HOST);
  url.search = new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin });
  const key = progressKey(profile, videoId);
  let seconds = unsavedPositions.get(key);
  try {
    if (seconds === undefined && profile) seconds = Number(runtime.localStorage.getItem(key));
  } catch {
    // The embed still works when browser storage is blocked.
  }
  if (Number.isSafeInteger(seconds) && seconds > 0) url.searchParams.set("start", seconds);
  return url.href;
}

function savePosition(profile, videoId, seconds, runtime) {
  const key = progressKey(profile, videoId);
  if (profile) {
    try {
      if (seconds) runtime.localStorage.setItem(key, String(seconds));
      else runtime.localStorage.removeItem(key);
      unsavedPositions.delete(key);
      return;
    } catch {
      // Fall back to this session, including a zero that clears stale progress.
    }
  }
  unsavedPositions.set(key, seconds);
}

// Listen to the existing embed. Video playback does not depend on the API script loading.
function loadPlayerApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiLoading) return apiLoading;
  apiLoading = new Promise((resolve) => {
    const script = document.createElement("script");
    const previous = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(finish, 15000);
    function finish() {
      window.clearTimeout(timeout);
      script.onerror = null;
      window.onYouTubeIframeAPIReady = previous;
      if (!window.YT?.Player) {
        apiLoading = null;
        script.remove();
      }
      resolve(window.YT?.Player ? window.YT : null);
    }
    window.onYouTubeIframeAPIReady = () => {
      finish();
      previous?.();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = finish;
    document.head.appendChild(script);
  });
  return apiLoading;
}

export function trackLecturePlayback(frame, profile, videoId, {
  runtime = window, loadApi = loadPlayerApi, onStalled, onPlayer,
} = {}) {
  let disposed = false;
  let player;
  let timer;
  let resumeTimer;
  let lastSaved;
  let started = false;

  function capture(state = player?.getPlayerState?.()) {
    if (!player || ![ENDED, PLAYING, PAUSED, BUFFERING].includes(state)) return;
    // A delayed or failed initial seek can report zero. Keep the previous bookmark.
    if (!started && state !== ENDED) return;
    // YouTube can replace the lecture with a related video inside the same frame.
    const playingUrl = player.getVideoUrl?.();
    if (!playingUrl || new URL(playingUrl, EMBED_HOST).searchParams.get("v") !== videoId) return;
    const seconds = state === ENDED ? 0 : Math.floor(player.getCurrentTime());
    if (!Number.isSafeInteger(seconds) || seconds < 0) return;
    if (lastSaved === seconds) return;
    savePosition(profile, videoId, seconds, runtime);
    lastSaved = seconds;
  }

  function flush() {
    capture();
  }

  function onStateChange(event) {
    if (disposed) return;
    runtime.clearInterval(timer);
    const state = event.data ?? event.target.getPlayerState();
    if (state === PLAYING) {
      if (!started) onStalled?.(null);
      started = true;
      runtime.clearTimeout(resumeTimer);
      timer = runtime.setInterval(flush, 5000);
    } else if (state === PAUSED || state === ENDED) {
      capture(state);
      if (state === ENDED) started = false;
    }
  }

  function onReady(event) {
    if (disposed) return;
    onPlayer?.(event.target);
    onStateChange(event);
    if (started || !onStalled || !new URL(frame.src).searchParams.has("start")) return;
    resumeTimer = runtime.setTimeout(() => {
      if (disposed || started) return;
      onStalled(() => {
        if (disposed) return;
        savePosition(profile, videoId, 0, runtime);
        player.loadVideoById(videoId, 0);
        onStalled(null);
      });
    }, 8000);
  }

  loadApi().then((api) => {
    if (disposed || !api) return;
    player = new api.Player(frame, {
      host: EMBED_HOST,
      events: { onReady, onStateChange },
    });
    runtime.addEventListener("pagehide", flush);
    runtime.document.addEventListener("visibilitychange", flush);
  });

  return () => {
    disposed = true;
    runtime.clearInterval(timer);
    runtime.clearTimeout(resumeTimer);
    runtime.removeEventListener("pagehide", flush);
    runtime.document.removeEventListener("visibilitychange", flush);
    flush();
    onPlayer?.(null);
    player?.destroy();
  };
}
