import { useEffect, useRef, useState } from "react";
import { ChevronDown, ExternalLink, Play } from "lucide-react";
import api from "../utils/apiClient.js";
import { LECTURE_LANGUAGES, lectureQuery, validYoutubeId, youtubeSearchUrl } from "../utils/notebookLectures.js";
import "./NotebookLectures.css";

function LectureLink({ video }) {
  const [missingImage, setMissingImage] = useState(false);
  return (
    <a className="notebook-lecture" href={`https://www.youtube.com/watch?v=${video.id}`}
      target="_blank" rel="noopener noreferrer" title={video.title}>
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
    </a>
  );
}

function LectureResults({ profile, notebookId, topic, language, visible }) {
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
      {videos?.map((video) => <LectureLink key={video.id} video={video} />)}
      {videos && videos.length < 2 && (
        <a className="notebook-lecture-search" href={youtubeSearchUrl(query).href} target="_blank" rel="noopener noreferrer">
          Search YouTube for {LECTURE_LANGUAGES[language]} lectures <ExternalLink size={14} aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

export default function NotebookLectures({ profile, notebookId, topic, language, onLanguage, visible }) {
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
        profile={profile} notebookId={notebookId} topic={topic} language={language} visible={visible} />
    </aside>
  );
}
