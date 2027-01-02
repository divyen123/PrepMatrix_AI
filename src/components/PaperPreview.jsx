import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Clock3, Download, Highlighter, Minus, Pause, Play, Plus, RotateCcw, StickyNote, X } from "lucide-react";
import { paperQuestions, exportQuestionPaperPdf } from "../utils/examPaperPdf";
import { practiceSeconds, previewKey, previewPages, restorePreview } from "../utils/examPaperPreview";
import { TextWithMath } from "./visuals/MathText";
import "./PaperPreview.css";

function readPreview(key) {
  try { return key && JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

function PreviewQuestion({ question, number, entry = {}, practicing, finished, showKey, update }) {
  const [editing, setEditing] = useState(Boolean(entry.note));
  const marks = question.marks || question.mark || question.points;
  const options = question.options || question.choices;
  const answer = question.modelAnswer ?? question.answer ?? question.correctAnswer ?? question.correctOption;
  return (
    <section className={`paper-question${entry.highlight ? " is-highlighted" : ""}`}>
      <div className="paper-question-heading">
        <strong>Q{number}</strong>
        {marks && <span>{marks} {Number(marks) === 1 ? "mark" : "marks"}</span>}
        <button aria-label={`Highlight question ${number}`} aria-pressed={Boolean(entry.highlight)} onClick={() => update({ highlight: !entry.highlight })} title="Highlight" type="button"><Highlighter size={15} /></button>
        <button aria-expanded={editing} aria-label={`Note for question ${number}`} className={entry.note ? "has-note" : ""} onClick={() => setEditing(!editing)} title="Personal note" type="button"><StickyNote size={15} /></button>
      </div>
      <p><TextWithMath text={question.question || question.text || question.prompt || "Untitled question"} /></p>
      {Array.isArray(options) && <ol type="A">{options.map((option, index) =>
        <li key={index}><TextWithMath text={String(option?.text ?? option)} /></li>
      )}</ol>}
      {editing && <textarea className="paper-personal-note" aria-label={`Personal note for question ${number}`} maxLength={2000} onChange={(event) => update({ note: event.target.value })} placeholder="Add a personal note…" rows={2} value={entry.note || ""} />}
      {(practicing || finished) && (
        <textarea aria-label={`Answer to question ${number}`} maxLength={10000} onChange={(event) => update({ answer: event.target.value })} placeholder={finished ? "No typed answer" : "Type your answer, or work on paper…"} readOnly={!practicing} rows={3} value={entry.answer || ""} />
      )}
      {showKey && answer != null && (
        <details>
          <summary>Review model answer</summary>
          <p><TextWithMath text={String(answer)} /></p>
          {question.markingScheme && <p><TextWithMath text={question.markingScheme} /></p>}
        </details>
      )}
    </section>
  );
}

export default function PaperPreview({ paper, academicProfileDataId, onClose }) {
  const dialog = useRef(null);
  const key = previewKey(academicProfileDataId, paper.id || paper._id);
  const minutes = Number(paper.recommendedTimeMinutes || paper.durationMinutes) || 60;
  const duration = minutes * 60;
  const questions = useMemo(() => paperQuestions(paper), [paper]);
  const pages = useMemo(() => previewPages(questions), [questions]);
  const [state, setState] = useState(() => restorePreview(readPreview(key), questions.length, pages.length, duration));
  const { entries, page, timer } = state;
  const [saved, setSaved] = useState(Boolean(key));
  const [zoom, setZoom] = useState(100);
  const [now, setNow] = useState(Date.now);
  const [confirm, setConfirm] = useState("");
  const seconds = practiceSeconds(timer, now);
  const finished = timer.finished || seconds === 0;
  const practicing = Boolean(timer.endsAt) && !finished;
  const paused = !finished && !practicing && timer.paused;
  const title = paper.paperTitle || paper.title || "Question paper";

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);

  useEffect(() => {
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(state));
      setSaved(true);
    } catch { setSaved(false); }
  }, [key, state]);

  useEffect(() => {
    if (!practicing) return;
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, [practicing]);

  function updateTimer(finish = false) {
    const time = Date.now();
    const remaining = practiceSeconds(timer, time);
    setNow(time);
    setState({ ...state, timer: {
      endsAt: practicing || finish ? null : time + remaining * 1000,
      remaining,
      finished: finish,
      paused: practicing && !finish,
    } });
    setConfirm("");
  }

  function reset() {
    const clean = restorePreview({ entries }, questions.length, pages.length, duration);
    Object.values(clean.entries).forEach((entry) => { entry.answer = ""; });
    setState(clean);
    setConfirm("");
  }

  function move(offset) {
    if (pages[page + offset]) setState({ ...state, page: page + offset });
  }

  return createPortal(
    <dialog
      aria-label={`Preview ${title}`}
      className="paper-preview"
      onCancel={onClose}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.target.tagName === "TEXTAREA" || !["PageUp", "PageDown"].includes(event.key)) return;
        event.preventDefault();
        move(event.key === "PageUp" ? -1 : 1);
      }}
      ref={dialog}
    >
      <div className="paper-preview-head">
        <h2>{title}</h2>
        <button aria-label="Download original paper" title="Download original paper" type="button" onClick={() => exportQuestionPaperPdf(paper)}><Download size={16} /></button>
        <button aria-label="Close preview" title="Close preview" type="button" onClick={onClose}><X size={17} /></button>
      </div>
      <div className="paper-preview-tools">
        <div role="group" aria-label="Page navigation">
          <button aria-label="Previous page" disabled={!page} type="button" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
          <span aria-live="polite">Page {page + 1} of {pages.length || 1}</span>
          <button aria-label="Next page" disabled={!pages[page + 1]} type="button" onClick={() => move(1)}><ChevronRight size={16} /></button>
        </div>
        <div role="group" aria-label="Zoom">
          <button aria-label="Zoom out" disabled={zoom <= 75} type="button" onClick={() => setZoom(zoom - 25)}><Minus size={16} /></button>
          <button aria-label="Reset zoom" type="button" onClick={() => setZoom(100)}>{zoom}%</button>
          <button aria-label="Zoom in" disabled={zoom >= 200} type="button" onClick={() => setZoom(zoom + 25)}><Plus size={16} /></button>
        </div>
      </div>
      <div className="paper-preview-body" key={page}>
        <article style={{ fontSize: `${zoom}%` }}>
          <header>
            {paper.institutionName && <strong>{paper.institutionName}</strong>}
            <h3>{title}</h3>
            <div>{[paper.subjectNames?.join(", "), paper.totalMarks && `${paper.totalMarks} marks`, `${minutes} min`].filter(Boolean).join(" · ")}</div>
            {!page && paper.instructions && <p>{paper.instructions}</p>}
          </header>
          {!questions.length && <p>No questions were included in this paper.</p>}
          {pages[page]?.map(({ question, number }, index, items) => (
            <div key={number}>
              {question.sectionTitle && items[index - 1]?.question.sectionTitle !== question.sectionTitle && <h4>{question.sectionTitle}</h4>}
              <PreviewQuestion
                question={question}
                number={number}
                entry={entries[number]}
                practicing={practicing}
                finished={finished}
                showKey={finished && paper.includeAnswerKey !== false}
                update={(fields) => setState({ ...state, entries: { ...entries, [number]: { ...entries[number], ...fields } } })}
              />
            </div>
          ))}
        </article>
      </div>
      <div className="paper-preview-footer">
        <span role="status">{!saved ? "Changes won't be saved on this device." : finished ? (seconds === 0 ? "Time’s up" : "Practice complete") : practicing ? "Timer continues when closed" : paused ? "Practice paused" : "Notes saved on this device"}</span>
        {questions.length > 0 && <div className="paper-practice">
          {confirm ? <>
            <strong>{confirm === "reset" ? "Clear answers and reset?" : "Finish practice?"}</strong>
            <button type="button" onClick={() => setConfirm("")}>Cancel</button>
            <button className="is-primary" type="button" onClick={confirm === "reset" ? reset : () => updateTimer(true)}>Confirm</button>
          </> : <>
            <strong role="timer"><Clock3 size={15} />{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</strong>
            {finished ? <button type="button" onClick={() => setConfirm("reset")}><RotateCcw size={15} />Reset practice</button> : <>
              <button type="button" className="is-primary" onClick={() => updateTimer()}>{practicing ? <Pause size={14} /> : <Play size={14} />}{practicing ? "Pause" : paused ? "Resume" : "Timed practice"}</button>
              {(practicing || paused) && <button type="button" onClick={() => setConfirm("finish")}>Finish</button>}
            </>}
          </>}
        </div>}
      </div>
    </dialog>, document.body,
  );
}
