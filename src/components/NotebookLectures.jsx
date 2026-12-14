import LectureNotes from "./LectureNotes";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ExternalLink, GripVertical, Maximize2, Minus, Play, RotateCcw, X } from "lucide-react";
import api from "../utils/apiClient.js";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock.js";
import { lectureEmbedUrl, trackLecturePlayback } from "../utils/lecturePlayback.js";
import { readLecturePlayerLayout, saveLecturePlayerLayout } from "../utils/lecturePlayerLayout.js";
import { LECTURE_LANGUAGES, lectureQuery, validYoutubeId, youtubeSearchUrl } from "../utils/notebookLectures.js";
import "./NotebookLectures.css";

const VIDEO_RATIO = 16 / 9;
const PLAYER_MARGIN = 12;

export function LecturePlayer({ profile, video, minimized, onToggle, onClose }) {
  const ref = useRef(null);
  const frame = useRef(null);
  // Read the start time once. Updating the iframe URL while watching would restart it.
  const livePlayer = useRef(null);
  const [embedUrl] = useState(() => lectureEmbedUrl(profile, video.id, window.location.origin));
  const [startOver, setStartOver] = useState(null);
  const drag = useRef(null);
  const previousBounds = useRef(null);
  const toggleLabel = minimized ? "Restore video" : "Minimize video";

  useLayoutEffect(() => trackLecturePlayback(frame.current, profile, video.id, {
    onPlayer: player => { livePlayer.current = player; },
    onStalled: (restart) => setStartOver(() => restart),
  }), [profile, video.id]);

  useLayoutEffect(() => {
    const dialog = ref.current;
    // Change the dialog's modality in place so YouTube keeps the same playback session.
    if (minimized) {
      const saved = readLecturePlayerLayout(profile);
      if (saved) {
        dialog.style.setProperty("--player-size", `${saved.width}px`);
        dialog.style.setProperty("--player-left", `${saved.left}px`);
        dialog.style.setProperty("--player-top", `${saved.top}px`);
      }
      dialog.show();
    } else dialog.showModal();
    const release = minimized ? null : acquireDocumentScrollLock();
    const from = previousBounds.current;
    previousBounds.current = null;
    if (from && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const to = dialog.getBoundingClientRect();
      // Percentages keep the movement accurate at both notebook and floating window zoom levels.
      const x = (from.left - to.left) / to.width * 100;
      const y = (from.top - to.top) / to.height * 100;
      dialog.animate([
        { transformOrigin: "top left", transform: `translate(${x}%, ${y}%) scale(${from.width / to.width}, ${from.height / to.height})` },
        { transformOrigin: "top left", transform: "none" },
      ], { duration: 220, easing: "ease-out" });
    }
    return () => {
      dialog.close();
      release?.();
    };
  }, [minimized, profile]);

  function toggleSize() {
    previousBounds.current = ref.current.getBoundingClientRect();
    onToggle();
  }

  function startDrag(event) {
    if (!minimized || !event.isPrimary || event.button !== 0 || event.target.closest("button")) return;
    const dialog = ref.current;
    const bounds = dialog.getBoundingClientRect();
    const { corner } = event.currentTarget.dataset;
    const gesture = { x: event.clientX, y: event.clientY, bounds, corner };
    if (corner) {
      const viewport = document.documentElement;
      const spaceX = corner.includes("w") ? bounds.right : viewport.clientWidth - bounds.left;
      const spaceY = corner.includes("n") ? bounds.bottom : viewport.clientHeight - bounds.top;
      const frame = dialog.querySelector("iframe").getBoundingClientRect();
      const border = bounds.width - frame.width;
      const chromeHeight = bounds.height - frame.height;
      // Keep the opposite corner anchored, even when the pointer goes past the viewport.
      gesture.maxWidth = Math.min(spaceX - PLAYER_MARGIN,
        (spaceY - PLAYER_MARGIN - chromeHeight) * VIDEO_RATIO + border);
    }
    drag.current = gesture;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePlayer(event) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { bounds, x, y, corner, maxWidth } = drag.current;
    const dialog = ref.current;
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    if (dx || dy) drag.current.moved = true;
    if (!corner) {
      dialog.style.setProperty("--player-left", `${bounds.left + dx}px`);
      dialog.style.setProperty("--player-top", `${bounds.top + dy}px`);
      return;
    }
    const west = corner.includes("w");
    const north = corner.includes("n");
    // Project the pointer movement onto the video's diagonal so both axes resize it smoothly.
    const change = ((west ? -dx : dx) + (north ? -dy : dy) / VIDEO_RATIO) / (1 + 1 / VIDEO_RATIO ** 2);
    const width = Math.min(maxWidth, Math.max(222, bounds.width + change));
    dialog.style.setProperty("--player-size", `${width}px`);
    dialog.style.setProperty("--player-left", west ? `calc(${bounds.right}px - var(--player-width))` : `${bounds.left}px`);
    dialog.style.setProperty("--player-top", north ? `calc(${bounds.bottom}px - var(--player-height))` : `${bounds.top}px`);
  }

  function endDrag() {
    // Save the actual, viewport-clamped rectangle only after a user adjustment.
    if (drag.current?.moved && minimized) {
      saveLecturePlayerLayout(profile, ref.current.getBoundingClientRect());
    }
    drag.current = null;
  }

  const dragHandlers = {
    onPointerDown: startDrag,
    onPointerMove: movePlayer,
    onLostPointerCapture: endDrag,
  };

  async function dismiss() {
    const dialog = ref.current;
    if (dialog.classList.contains("is-closing")) return;
    dialog.classList.add("is-closing");
    // Keep the player mounted through the fade. Reduced motion skips the wait.
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
    if (dialog.open) onClose();
  }

  return createPortal(
    <dialog ref={ref} className={`notebook-lecture-player${minimized ? " is-minimized" : ""}`}
      role="dialog" aria-modal={!minimized} aria-label={video.title}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onKeyDown={(event) => { if (minimized && event.key === "Escape") dismiss(); }}
      onClick={(event) => { if (!minimized && event.target === event.currentTarget) dismiss(); }}>
      <div className="notebook-lecture-player-heading" {...dragHandlers}>
        {minimized && <GripVertical size={16} aria-hidden="true" />}
        <strong>{video.title}</strong>
        {startOver && (
          <button type="button" className="notebook-lecture-restart" aria-label="Start over"
            title="Play from the beginning" onClick={startOver}>
            <RotateCcw size={16} aria-hidden="true" />{!minimized && "Start over"}
          </button>
        )}
        <LectureNotes player={livePlayer} profile={profile} video={video}/>
        <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={toggleSize}>
          {minimized ? <Maximize2 size={16} aria-hidden="true" /> : <Minus size={19} aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Close video" onClick={dismiss}><X size={19} aria-hidden="true" /></button>
      </div>
      <iframe ref={frame} title={video.title} src={embedUrl}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin" />
      {minimized && ["nw", "ne", "se", "sw"].map((corner) => (
        <span key={corner} className="notebook-lecture-resize" data-corner={corner}
          aria-hidden="true" title="Drag to resize" {...dragHandlers} />
      ))}
    </dialog>,
    document.body,
  );
}

function LectureCard({ video, onPlay }) {
  const [missingImage, setMissingImage] = useState(false);
  return (
    <button type="button" className="notebook-lecture" aria-haspopup="dialog" aria-label={`Play ${video.title}`}
      title={video.title} onClick={() => onPlay(video)}>
      <span className="notebook-lecture-cover">
        {missingImage ? <Play size={20} aria-hidden="true" /> : (
          <img src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`} alt="" width="320" height="180"
            loading="lazy" referrerPolicy="no-referrer" onError={() => setMissingImage(true)} />
        )}
        <span>{video.duration}</span>
      </span>
      <span className="notebook-lecture-info">
        <strong>{video.title}</strong>
        <small>{video.channel}</small>
      </span>
    </button>
  );
}

function LectureResults({ profile, notebookId, topic, language, visible, onPlay }) {
  const container = useRef(null);
  const [videos, setVideos] = useState(null);
  const query = lectureQuery(topic.title, topic.subjectName, language);

  useEffect(() => {
    if (!visible || videos) return undefined;
    let active = true;
    let observer;
    async function load() {
      observer?.disconnect();
      const params = new URLSearchParams({ topicId: topic.id, language });
      try {
        const result = await api.get(`/api/learning-notebooks/${encodeURIComponent(notebookId)}/lectures?${params}`, {
          academicProfileId: profile, timeoutMs: 9000,
        });
        if (active) setVideos(result.videos.filter((video) => validYoutubeId(video.id)).slice(0, 2));
      } catch {
        if (active) setVideos([]);
      }
    }
    // Long notebooks can contain many topics. Only request nearby suggestions.
    if (typeof IntersectionObserver === "undefined") void load();
    else {
      observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) void load();
      }, { rootMargin: "180px 0px" });
      observer.observe(container.current);
    }
    return () => { active = false; observer?.disconnect(); };
  }, [profile, notebookId, topic.id, language, visible, videos]);

  return (
    <div className="notebook-lecture-results" ref={container} aria-live="polite" aria-busy={!videos}>
      {!videos && <span className="notebook-lecture-loading">Finding {LECTURE_LANGUAGES[language]} lectures…</span>}
      {visible && videos?.map((video) => <LectureCard key={video.id} video={video} onPlay={onPlay} />)}
      {videos && videos.length < 2 && (
        <a className="notebook-lecture-search" href={youtubeSearchUrl(query).href} target="_blank" rel="noopener noreferrer">
          Search YouTube for {LECTURE_LANGUAGES[language]} lectures <ExternalLink size={14} aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

export default function NotebookLectures({ profile, notebookId, topic, language, onLanguage, visible, onPlay }) {
  return (
    <aside className="notebook-lectures" aria-label={`YouTube lectures for ${topic.title}`}>
      <div className="notebook-lectures-heading">
        <h4><span><Play size={11} strokeWidth={0} fill="currentColor" aria-hidden="true" /></span>YouTube lectures</h4>
        <label>
          <select aria-label={`Lecture language for ${topic.title}`} value={language}
            onChange={(event) => onLanguage(event.target.value)}>
            {Object.entries(LECTURE_LANGUAGES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
      </div>
      <LectureResults key={`${profile}/${notebookId}/${topic.id}/${language}`}
        profile={profile} notebookId={notebookId} topic={topic} language={language} visible={visible} onPlay={onPlay} />
    </aside>
  );
}
