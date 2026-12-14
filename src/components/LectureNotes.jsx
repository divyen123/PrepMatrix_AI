import { useState } from "react";
import { NotebookPen } from "lucide-react";
import { readStudy, saveStudy } from "../utils/studyProgress";
import { StudyDialog } from "./StudyShare";

export default function LectureNotes({ profile, video, player }) {
  const key = "video-" + video.id;
  const [opened, setOpened] = useState(false);
  const [notes, setNotes] = useState(() => readStudy(profile, key, []));
  const [draft, setDraft] = useState("");
  const [second, setSecond] = useState(null);
  const [error, setError] = useState("");
  function open() {
    const api = player.current;
    const value = Math.floor(api?.getCurrentTime?.());
    const matching = api?.getVideoUrl?.() && new URL(api.getVideoUrl()).searchParams.get("v") === video.id;
    setSecond(matching && Number.isFinite(value) ? value : null);
    setError("");
    setOpened(true);
  }
  function update(items) {
    if (!saveStudy(profile, key, items)) return setError("Device storage is unavailable.");
    setNotes(items);
    setDraft("");
  }
  function label(s) {
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  return <>
    <button type="button" aria-label="Lecture notes" title="Lecture notes" onClick={open}><NotebookPen size={16}/></button>
    {opened && <StudyDialog title="Lecture notes" close={() => setOpened(false)}>
      <small>{video.title} · Private on this device</small>
      {second !== null ? <>
        <textarea aria-label="Timestamp note" rows={3} maxLength={1500} value={draft} placeholder={"Add a note at " + label(second)} onChange={e => setDraft(e.target.value)}/>
        <button type="button" disabled={!draft.trim()} onClick={() => update([...notes, { second, text: draft.trim() }].sort((a,b) => a.second - b.second))}>
          Save at {label(second)}
        </button>
      </> : <p>Play the lecture and reopen notes to capture a timestamp.</p>}
      {error && <p role="alert">{error}</p>}
      {notes.map((n, i) => <div className="study-line" key={i}>
        <p>{n.text}</p>
        <div className="study-actions">
          <button type="button" disabled={second === null} onClick={() => {
            player.current?.seekTo?.(n.second, true);
            player.current?.playVideo?.();
            setOpened(false);
          }}>Play from {label(n.second)}</button>
          <button type="button" onClick={() => update(notes.filter((_, j) => i !== j))}>Remove</button>
        </div>
      </div>)}
    </StudyDialog>}
  </>;
}
