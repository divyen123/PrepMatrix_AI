import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen, Check, ChevronRight, ListTree, Plus, X } from "lucide-react";
import api from "../utils/apiClient";
import {
  addSyllabusTopic, assignSyllabusTopic, buildSubjectSyllabus, notebookOutline, toggleSyllabusCheck,
} from "../utils/subjectSyllabus";
import "./SubjectSyllabus.css";

function AddTopic({ group, hasActiveSchedule, subject, onChange }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  if (!editing) return (
    <button className="syllabus-add" onClick={() => setEditing(true)} type="button">
      <Plus size={15} /> Add topic
    </button>
  );
  return <form className="syllabus-add-form" onSubmit={event => {
    event.preventDefault();
    const result = addSyllabusTopic(subject, event.currentTarget.elements.topic.value, group.id);
    if (result.error) return setError(result.error);
    onChange(result.subject);
    setEditing(false);
  }}>
    <input autoFocus name="topic" aria-label={`New topic in ${group.title}`} placeholder="Topic name"
      required maxLength={120} onChange={() => setError("")} />
    <button type="submit">Add</button>
    <button type="button" aria-label="Cancel adding topic" onClick={() => { setEditing(false); setError(""); }}><X size={16} /></button>
    {hasActiveSchedule && <small>New focus topics also update your timetable.</small>}
    {error && <small role="alert">{error}</small>}
  </form>;
}

function Chapter({ group, chapters, subject, kidsMode, hasActiveSchedule, onChange }) {
  const [expanded, setExpanded] = useState(group.id === "focus" || group.number === 1);
  const complete = group.done === group.entries.length;
  const chapterLabel = group.number && group.title !== `Chapter ${group.number}` ? `Chapter ${group.number}` : "";
  return <li className={`syllabus-chapter${complete ? " is-complete" : ""}`}>
    <button type="button" className="syllabus-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <ChevronRight size={16} aria-hidden="true" />
      <span>
        {chapterLabel && <small>{chapterLabel}</small>}
        {!group.number && group.id !== "focus" && <small>Notebook</small>}
        <strong>{group.title}</strong>
      </span>
      <span className="syllabus-count">
        {complete && <Check size={15} aria-label="Complete" />}
        {group.done} / {group.entries.length}
      </span>
    </button>
    {expanded && <div className="syllabus-branch">
      <ul>
        {group.entries.map(item => (
          <li className="syllabus-topic" key={item.id}>
            <button type="button" className="syllabus-check"
              aria-pressed={item.checked} disabled={item.learned}
              aria-label={`${item.learned ? "Completed in notebook" : "Self-check"} · ${item.title}`}
              onClick={() => onChange(toggleSyllabusCheck(subject, item.id))}>
              <span aria-hidden="true">{item.checked && <Check size={14} strokeWidth={3}/>}</span>
              <span>{item.title}
                <small>
                  {item.score != null && `${item.score}% mastery · `}
                  {item.learned ? "Notebook complete" : item.checked ? "Self-checked" : "To review"}
                </small>
              </span>
            </button>
            {item.configurable && chapters.length > 0 && (
              <select aria-label={`Move ${item.title} to chapter`} value={group.number ? group.id : "focus"}
                onChange={event => onChange(assignSyllabusTopic(subject, item.title, event.target.value))}>
                <option value="focus">Focus topics</option>
                {chapters.map(chapter => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}
              </select>
            )}
            {!kidsMode && item.notebookId && <Link aria-label={`Study ${item.title} in notebook`}
              to={"/learn?" + new URLSearchParams({ resume: item.notebookId, topic: item.topicId })}>
              <BookOpen size={14} /> Study <ArrowUpRight size={13} />
            </Link>}
          </li>
        ))}
      </ul>
      {(group.number || group.id === "focus") && <AddTopic group={group} hasActiveSchedule={hasActiveSchedule} subject={subject} onChange={onChange}/>}
    </div>}
  </li>;
}

export default function SubjectSyllabus({ academicProfileDataId, subject, kidsMode, hasActiveSchedule, onChange, onClose }) {
  const dialog = useRef(null);
  const [outlines, setOutlines] = useState([]);
  const [status, setStatus] = useState("");
  const [retry, setRetry] = useState(0);
  const tree = useMemo(() => buildSubjectSyllabus(subject, outlines), [subject, outlines]);
  const chapters = tree.sections.filter(group => group.number);
  const complete = tree.total > 0 && tree.total === tree.done;
  const subjectName = subject.name;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (!academicProfileDataId || kidsMode) return;
    let current = true;
    setStatus("loading");
    api.get("/api/learning-notebooks", { academicProfileId: academicProfileDataId, timeoutMs: 30000 })
      .then(payload => {
        if (!current) return;
        setOutlines(notebookOutline({ name: subjectName }, payload.notebooks));
        setStatus("");
      })
      .catch(() => { if (current) setStatus("error"); });
    return () => { current = false; };
  }, [academicProfileDataId, subjectName, kidsMode, retry]);

  return createPortal(
    <dialog className="subject-syllabus" ref={dialog} aria-labelledby="syllabus-title" onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div>
        <header>
          <div>
            <span><ListTree size={17} /> Interactive syllabus</span>
            <h2 id="syllabus-title">{subject.name}</h2>
          </div>
          <button className="syllabus-close" type="button" aria-label="Close syllabus" onClick={onClose}><X size={18}/></button>
        </header>
        <div className="syllabus-progress" role="status">
          <strong>{complete ? "Syllabus complete" : `${tree.done} of ${tree.total} items complete`}</strong>
          <b>{tree.percent}%</b>
          <span><i style={{ width: tree.percent + "%" }}/></span>
        </div>
        <p>Check off topics you can explain. Mastery scores come from notebook recall. Self-checks leave notebook and planner results unchanged.</p>
        {status === "loading" && <small role="status">Loading notebook mastery…</small>}
        {status === "error" && <small role="status">Notebook progress unavailable. <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button></small>}
        <ul className="syllabus-tree">
          {tree.sections.map(group => <Chapter key={group.id} group={group} chapters={chapters}
            subject={subject} kidsMode={kidsMode} hasActiveSchedule={hasActiveSchedule} onChange={onChange} />)}
        </ul>
      </div>
    </dialog>,
    document.body,
  );
}
