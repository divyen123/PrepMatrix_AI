import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { BookOpen, BookPlus, CalendarDays, CalendarPlus, ChevronLeft, FilePlus2, StickyNote } from "lucide-react";
import api from "../utils/apiClient";
import { buildLoginRedirect } from "../utils/authReturnTo";
import { readStudy, saveStudy } from "../utils/studyProgress";
import { formatScheduleDate, getScheduleDateKey, toLocalDateKey } from "../utils/scheduleDates";
import { hasSharedSchedule, shiftedSchedule } from "../utils/sharedSchedule";
import { studyHistories } from "../utils/studyContent";
import { selectedChatText } from "../utils/chatMath";
import { AccessFields, Expiry, LinkActions, sharePath, StudyDialog } from "./StudyShare";
import { FocusButton } from "./StudyFocus";
import { Explain } from "./StudyPractice";
import { TextWithMath } from "./visuals/MathText";

function Management({ doc, manage, busy }) {
  const [account, setAccount] = useState("");
  const [days, setDays] = useState(7);
  const [confirm, setConfirm] = useState(false);
  const history = studyHistories[doc.type];
  return <details className="study-panel">
    <summary>Share and manage access</summary>
    <div className="study-stack">
      {doc.audience !== "private" && <>
        <LinkActions {...doc}/>
        {history && !doc.collaborative && <div className="study-stack">
          <small>{doc.allowCopy
            ? `Friends can save independent copies in ${history.name}. Disabling copying keeps existing copies intact.`
            : `Friends need permission to save this ${history.item} in ${history.name}.`}</small>
          <button type="button" disabled={busy} onClick={() => manage({
            action: history.action, allowCopy: !doc.allowCopy,
          })}>
            {doc.allowCopy ? "Disable" : "Allow"} {history.item} copies
          </button>
        </div>}
        <p>{doc.audience === "invite" ? "Invited accounts only" : doc.audience === "link" ? "Signed-in accounts with this link" : "Public read access"} · {doc.expiresAt ? "Expires " + new Date(doc.expiresAt).toLocaleString() : "No expiry"}</p>
        <div className="study-actions">
          {!doc.collaborative && <button disabled={busy} onClick={() => manage({ action: "access", audience: doc.audience === "invite" ? "link" : "invite" })}>
            {doc.audience === "invite" ? "Allow signed-in link access" : "Restrict to invited accounts"}
          </button>}
          <Expiry days={days} setDays={setDays}/>
          <button disabled={busy} onClick={() => manage({ action: "expiry", days })}>Update expiry</button>
        </div>
        {!doc.collaborative && <>
          <AccessFields value={account} change={setAccount}/>
          <button disabled={busy || !account.trim()} onClick={() => manage({ action: "invite", account })}>Invite viewer</button>
        </>}
        {doc.invites?.map(i => <div key={i.name} className="study-row">
          <span>{i.name} · {doc.collaborative ? "Editor" : "Viewer"}</span>
          {!doc.collaborative && <button disabled={busy} onClick={() => manage({ action: "remove", name: i.name })}>Remove invitation</button>}
        </div>)}
        {doc.audience !== "invite" && <small>Removing an invitation leaves general link access in place.</small>}
      </>}
      {confirm ? <div className="study-actions"><span>{doc.collaborative
        ? "Stop sharing? You will each keep your saved copy and future edits will be private."
        : "Delete this shared copy and end access? Independent copies stay available."}</span>
        <button disabled={busy} onClick={() => manage({ action: "revoke" })}>Confirm deletion</button>
        <button onClick={() => setConfirm(false)}>Cancel</button></div>
        : <button onClick={() => setConfirm(true)}>{doc.collaborative ? "Stop sharing note" : "Revoke link and delete shared copy"}</button>}
    </div>
  </details>;
}

function SaveToHistory({ doc, profile, canCopy }) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState("");
  const { name, view, open, endpoint, save: saveLabel } = studyHistories[doc.type];
  const isNote = doc.type === "note";
  const destination = item => isNote
    ? "/notes?" + new URLSearchParams({ note: item.noteId })
    : "/learn?" + new URLSearchParams({ resume: item.notebookId, view, history: item.historyId || "" });
  async function save() {
    setSaving(true);
    setError("");
    try {
      const path = sharePath + "/" + doc.id + "/" + endpoint;
      setSaved(await api.post(path, {}, { academicProfileId: profile }));
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }
  if (saved) return <Navigate to={destination(saved)}/>;
  if (isNote ? doc.noteId : doc.notebookId) return <Link to={destination(doc)}>
    {isNote ? <StickyNote size={16}/> : <BookOpen size={16}/>} {doc.collaborative ? "Open shared copy in Notes" : open}
  </Link>;
  if (doc.saveUnavailable) return <small>{doc.saveUnavailable}</small>;
  if (!canCopy && !doc.collaborative) return <small>To save this in {name}, ask the owner to allow independent copies.</small>;
  const hasTextOnlySections = endpoint === "preparation" && doc.sections.some(part => !part.detail && part.kind !== "overview");
  return <>
    <button className="study-primary" type="button" disabled={saving} onClick={save}
      title={doc.collaborative ? "Add this shared copy to your current profile and edit it together"
        : isNote ? "Open an editable copy in Notes without changing the shared note"
        : doc.type === "notebook" ? "Save a personal copy in Notebook Preparation with your own recall sessions and mastery map"
        : `Save an independent copy in your ${name} history and open it now`}>
      {isNote ? <FilePlus2 size={16}/> : <BookPlus size={16}/>} {saving ? "Saving…" : doc.collaborative ? "Edit together in Notes" : saveLabel || "Save to " + name}
    </button>
    {hasTextOnlySections && <small>Some sections will save as plain text. Ask the owner to share the original guide again to include interactive exercises.</small>}
    {error && <small role="alert">{error}</small>}
  </>;
}

function ScheduleImport({ doc, schedule, scheduleStartDate, onImportSchedule, canCopy }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState(toLocalDateKey(new Date()));
  const [hours, setHours] = useState(2);
  const [minutes, setMinutes] = useState(30);
  const [keep, setKeep] = useState(true);
  if (saved) return <Navigate to="/planner/schedule"/>;
  if (hasSharedSchedule(schedule, doc.scheduleKey)) return <Link to="/planner/schedule"><CalendarDays size={16}/> Open in Planner</Link>;
  if (!canCopy) return <small>To save this in Planner, ask the owner to allow independent copies.</small>;
  if (!open) return <button type="button" className="study-primary" onClick={() => { setError(""); setOpen(true); }}>
    <CalendarPlus size={16}/> Save to Planner
  </button>;

  const options = { start, keep, hours, minutes };
  const preview = shiftedSchedule(doc.sections, options);
  const taskCounts = new Map(schedule.map((day, i) => [getScheduleDateKey(day, i, scheduleStartDate), day.tasks?.length]));
  async function save() {
    setSaving(true);
    setError("");
    try {
      await onImportSchedule(doc.id, options);
      setSaved(true);
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }
  return <StudyDialog title="Save to Planner" close={event => {
    if (saving) event?.preventDefault();
    else setOpen(false);
  }}>
      <label className="study-row">Start date <input type="date" required value={start} disabled={saving}
        onChange={e => { setError(""); setStart(e.target.value); }}/></label>
      <label><input type="checkbox" checked={keep} disabled={saving} onChange={e => setKeep(e.target.checked)}/> Keep the original time slots and gaps between study days</label>
      {!keep && <div className="study-actions">
        <label>Hours per day <input min={1} max={12} type="number" value={hours || ""} disabled={saving} onChange={e => setHours(Number(e.target.value))}/></label>
        <select aria-label="Study pace" value={minutes} disabled={saving} onChange={e => setMinutes(Number(e.target.value))}>
          <option value={20}>Quick revision · 20 min</option><option value={30}>Standard · 30 min</option>
          <option value={45}>Challenging · 45 min</option><option value={60}>Deep practice · 60 min</option>
        </select>
      </div>}
      {preview.length ? <>
        <div className="study-row" aria-live="polite">
          <strong>{doc.sections.length} {doc.sections.length === 1 ? "task" : "tasks"}</strong>
          <small>{formatScheduleDate(start)}{preview.length > 1 && " – " + formatScheduleDate(preview.at(-1).date)}</small>
        </div>
        <div className="study-parts" aria-label="Adjusted schedule" role="region">
          {preview.map(day => <div className="study-part" key={day.date}>
            <details>
              <summary>{formatScheduleDate(day.date)} · {day.tasks.length} {day.tasks.length === 1 ? "new task" : "new tasks"}
                {taskCounts.get(day.date) > 0 && <small> · {taskCounts.get(day.date)} existing</small>}
              </summary>
              {day.tasks.map((task, index) => <p key={index}><small>{task.time}</small> · {task.task}</p>)}
            </details>
          </div>)}
        </div>
        <small>Your existing tasks and completion records will stay in place.</small>
      </> : <small role="alert">Choose a valid start date{!keep && " and 1 to 12 whole hours per day"}.</small>}
      {error && <small role="alert">{error}</small>}
      <button type="button" className="study-primary" disabled={saving || !preview.length} onClick={save}>
        <CalendarPlus size={16}/> {saving ? "Saving…" : "Add to Planner"}
      </button>
  </StudyDialog>;
}

function StudySection({ doc, section, index, profile, saveBookmark, canCopy }) {
  const key = "annotation-" + doc.id + "-" + index;
  const [mark, setMark] = useState(() => readStudy(profile, key, {}));
  const [failed, setFailed] = useState(false);
  const content = useRef();
  const update = value => {
    const next = { ...mark, ...value };
    setMark(next);
    setFailed(!saveStudy(profile, key, next));
  };
  const start = mark.quote ? section.text.indexOf(mark.quote) : -1;
  const show = text => doc.type === "chat" ? <TextWithMath text={text}/> : text;
  const body = <div className="study-stack">
    <p ref={content}>{start < 0 ? show(section.text) : <>{show(section.text.slice(0, start))}<mark>{show(mark.quote)}</mark>{show(section.text.slice(start + mark.quote.length))}</>}</p>
    {section.href && <div className="study-actions">
      <a href={section.href} target="_blank" rel="noreferrer">Open · {new URL(section.href).hostname}</a>
      {canCopy && <button onClick={() => saveBookmark({ href: section.href, subject: section.group || "Study materials", provider: new URL(section.href).hostname, title: section.title })}>Save material</button>}
    </div>}
    {doc.role !== "guest" && <>
      <div className="study-actions">
        <button aria-pressed={!!mark.done} onClick={() => update({ done: !mark.done })}>{mark.done ? "Studied" : "Mark studied"}</button>
        <Explain section={section}/>
      </div>
      <details><summary>Private notes and highlight {mark.note || mark.quote ? "· Saved on this device" : ""}</summary>
        <textarea aria-label="Private note" rows={3} maxLength={4000} value={mark.note || ""} onChange={e => update({ note: e.target.value })}/>
        <button onMouseDown={e => e.preventDefault()} onClick={() => {
          const selection = window.getSelection();
          if (mark.quote) update({ quote: "" });
          else if (content.current?.contains(selection.anchorNode) && content.current.contains(selection.focusNode)) update({ quote: selectedChatText(selection).trim().slice(0, 600) });
        }}>{mark.quote ? "Remove highlight" : "Highlight selected text"}</button>
        {failed && <p role="alert">Device storage is unavailable.</p>}
      </details>
    </>}
  </div>;
  if (doc.type === "map") return <details className="study-panel"><summary>{section.title}</summary>{body}</details>;
  return <article className="study-panel study-stack">
    {section.group && <small>{section.group}</small>}<h3>{section.title}</h3>{body}
  </article>;
}

export default function SharedStudy(props) {
  const { id } = useParams();
  return <SharedLink key={id} id={id} {...props}/>;
}

function SharedLink(props) {
  const { id, guest, profile } = props;
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const path = sharePath + "/" + encodeURIComponent(id);
  const state = useRef({});
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = guest ? await api.get(path + "/public") : await api.post(path + "/session", {
        revision: state.current.revision, role: state.current.role,
      });
      if (request !== latest.current) return;
      state.current = { revision: result.revision, role: result.role };
      setDoc(old => ({ ...(result.sections ? {} : old), ...result }));
      setError("");
      return true;
    } catch (e) {
      if (request === latest.current) {
        if ([403,404,401].includes(e.status)) {
          setDoc(null);
          setUnavailable(true);
          state.current = {};
        }
        setError(e.message);
      }
      return false;
    }
  }, [path, guest]);
  useEffect(() => {
    if (busy || unavailable) return;
    let canceled = false;
    let running = false;
    let timer;
    async function poll() {
      if (running || canceled) return;
      running = true;
      if (!document.hidden) await refresh();
      running = false;
      if (!canceled) timer = setTimeout(poll, guest ? 30000 : 4000);
    }
    poll();
    document.addEventListener("visibilitychange", resume);
    function resume() {
      if (document.hidden) return;
      clearTimeout(timer);
      poll();
    }
    return () => { canceled = true; clearTimeout(timer); document.removeEventListener("visibilitychange", resume); };
  }, [refresh, busy, guest, unavailable]);
  async function manage(body) {
    setBusy(true);
    try {
      await api.post(path + "/manage", body);
      if (body.action === "revoke") navigate("/", { replace: true });
      else setNotice("Access updated.");
    } catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }
  async function continueChat() {
    setBusy(true);
    try {
      const result = await api.createChatSession({ title: doc.title, messages: doc.sections.map(s => ({
        id: crypto.randomUUID(), role: s.role === "assistant" ? "assistant" : "user", text: s.text,
      })) });
      window.dispatchEvent(new CustomEvent("prepmatrixOpenChatSession", { detail: { sessionId: result.session.id } }));
    } catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }
  const canCopy = !guest && (doc?.role === "owner" || doc?.allowCopy);
  return <section className="study-ui study-stack">
    <div className="study-row">
      {guest ? <Link to={buildLoginRedirect("/shared/" + id)}>
        {doc?.type === "note" && doc.allowCopy ? "Sign in to save this note" : "Sign in to PrepMatrix to open private links"}
      </Link> : <Link to="/"><ChevronLeft size={16}/> Dashboard</Link>}
    </div>
    {error && <p role="alert">{guest ? "Sign in with the invited account, or ask the owner for a current link." : error}</p>}
    {unavailable && <button type="button" onClick={() => setUnavailable(false)}>Check access again</button>}
    {notice && <p role="status">{notice}</p>}
    {!doc && !error && <p>Opening shared study…</p>}
    {doc && <>
      <header className="study-stack study-panel">
        <small>{doc.type.toUpperCase()} · {doc.ownerName} · {doc.role === "owner" ? "Owner" : doc.role === "editor" ? "Editor" : "Viewer"}</small>
        <h2>{doc.title}</h2>
        {doc.collaborative && <small>Edits saved in Notes update the shared copy for both of you. The original stays private.</small>}
        {doc.type === "notebook" && doc.subject && <small>{doc.subject}</small>}
        {doc.type === "medical" && <small>Fictional training cases for educational practice only</small>}
        {!guest && <div className="study-actions">
          {doc.type === "schedule" && <ScheduleImport doc={doc} canCopy={canCopy} {...props}/>}
          {studyHistories[doc.type]?.endpoint && <SaveToHistory doc={doc} profile={profile} canCopy={canCopy}/>}
          {canCopy && doc.type === "chat" && <button disabled={busy} onClick={continueChat}>Continue in my AI Chat</button>}
          <FocusButton profile={profile} item={doc}/>
        </div>}
      </header>
      {doc.role === "owner" && <Management doc={doc} manage={manage} busy={busy}/>}
      <StudyOutline doc={doc} profile={profile} canCopy={canCopy} saveBookmark={props.saveBookmark}/>
    </>}
  </section>;
}

function StudyOutline({ doc, ...props }) {
  const sections = doc.sections.map((section, index) =>
    <StudySection key={index} doc={doc} section={section} index={index} {...props}/>);
  if (doc.type !== "map") return <div className="study-stack">{sections}</div>;
  const groups = new Map();
  doc.sections.forEach(({ group }, i) => {
    const key = group || doc.title;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(sections[i]);
  });
  return <div className="study-grid">
    {[...groups].map(([title, children]) => <details className="study-panel" open key={title}>
      <summary>{title}</summary>
      <div className="study-stack study-branches">{children}</div>
    </details>)}
  </div>;
}
