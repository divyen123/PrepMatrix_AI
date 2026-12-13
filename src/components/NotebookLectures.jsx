import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ExternalLink, GripVertical, Maximize2, Minus, Play, X } from "lucide-react";
import api from "../utils/apiClient.js";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock.js";
import { LECTURE_LANGUAGES, lectureQuery, validYoutubeId, youtubeSearchUrl } from "../utils/notebookLectures.js";
import "./NotebookLectures.css";

export function LecturePlayer({ video, minimized, onToggle, onClose }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const previousBounds = useRef(null);
  const toggleLabel = minimized ? "Restore video" : "Minimize video";

  useLayoutEffect(() => {
    const dialog = ref.current;
    // Change the dialog's modality in place so YouTube keeps the same playback session.
    if (minimized) dialog.show();
    else dialog.showModal();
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
  }, [minimized]);

  function toggleSize() {
    previousBounds.current = ref.current.getBoundingClientRect();
    onToggle();
  }

  function startDrag(event) {
    if (!minimized || !event.isPrimary || event.button !== 0 || event.target.closest("button")) return;
    const bounds = ref.current.getBoundingClientRect();
    drag.current = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePlayer(event) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dialog = ref.current;
    dialog.style.setProperty("--player-left", `${event.clientX - drag.current.x}px`);
    dialog.style.setProperty("--player-top", `${event.clientY - drag.current.y}px`);
  }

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
      <div className="notebook-lecture-player-heading" onPointerDown={startDrag} onPointerMove={movePlayer}
        onLostPointerCapture={() => { drag.current = null; }}>
        {minimized && <GripVertical size={16} aria-hidden="true" />}
        <strong>{video.title}</strong>
        <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={toggleSize}>
          {minimized ? <Maximize2 size={16} aria-hidden="true" /> : <Minus size={19} aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Close video" onClick={dismiss}><X size={19} aria-hidden="true" /></button>
      </div>
      <iframe title={video.title} src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin" />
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
