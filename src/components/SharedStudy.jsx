import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { BookOpen, BookPlus, CalendarDays, CalendarPlus, ChevronLeft, Star } from "lucide-react";
import api from "../utils/apiClient";
import { buildLoginRedirect } from "../utils/authReturnTo";
import { addCards, readStudy, saveStudy } from "../utils/studyProgress";
import { formatScheduleDate, getScheduleDateKey, toLocalDateKey } from "../utils/scheduleDates";
import { hasSharedSchedule, shiftedSchedule } from "../utils/sharedSchedule";
import { studyHistories } from "../utils/studyContent";
import StudyShare, { AccessFields, Expiry, LinkActions, sharePath, StudyDialog } from "./StudyShare";
import { StudyButtons } from "./StudyFocus";
import { Explain } from "./StudyPractice";

function Management({ doc, manage, busy }) {
  const [access, setAccess] = useState({ account: "", role: "viewer" });
  const [days, setDays] = useState(7);
  const [confirm, setConfirm] = useState(false);
  const privateItem = doc.audience === "private";
  const history = studyHistories[doc.type];
  return <details className="study-panel">
    <summary>{privateItem ? "Manage private copy" : "Share and manage access"}</summary>
    <div className="study-stack">
      {!privateItem && <>
        <LinkActions {...doc}/>
        {history && <div className="study-stack">
          <small>{doc.allowCopy
            ? `Friends can save independent copies in ${history.name} and Study Hub. Disabling copying keeps existing copies intact.`
            : `Friends need permission to save this ${history.item} in ${history.name} or Study Hub.`}</small>
          <button type="button" disabled={busy} onClick={() => manage({
            action: history.action, allowCopy: !doc.allowCopy,
          })}>
            {doc.allowCopy ? "Disable" : "Allow"} {history.item} copies
          </button>
        </div>}
        <p>{doc.audience === "invite" ? "Invited accounts only" : doc.audience === "link" ? "Signed-in accounts with this link" : "Public read access"} · {doc.expiresAt ? "Expires " + new Date(doc.expiresAt).toLocaleString() : "No expiry"}</p>
        <div className="study-actions">
          <button disabled={busy} onClick={() => manage({ action: "access", audience: doc.audience === "invite" ? "link" : "invite" })}>
            {doc.audience === "invite" ? "Allow signed-in link access" : "Restrict to invited accounts"}
          </button>
          <Expiry days={days} setDays={setDays}/>
          <button disabled={busy} onClick={() => manage({ action: "expiry", days })}>Update expiry</button>
        </div>
        <AccessFields value={access} change={setAccess}/>
        <button disabled={busy || !access.account.trim()} onClick={() => manage({ action: "invite", ...access })}>Invite or update access</button>
        {doc.invites?.map(i => <div key={i.name} className="study-row">
          <span>{i.name} · {i.role}</span><button disabled={busy} onClick={() => manage({ action: "remove", name: i.name })}>Remove invitation</button>
        </div>)}
        {doc.audience !== "invite" && <small>Removing an invitation leaves general link access in place.</small>}
      </>}
      {confirm ? <div className="study-actions"><span>Delete this shared copy and end access? Independent copies stay available.</span>
        <button disabled={busy} onClick={() => manage({ action: "revoke" })}>Confirm deletion</button>
        <button onClick={() => setConfirm(false)}>Cancel</button></div>
        : <button onClick={() => setConfirm(true)}>{privateItem ? "Delete private copy" : "Revoke link and delete shared copy"}</button>}
    </div>
  </details>;
}

function SaveToHistory({ doc, profile, canCopy }) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState("");
  const notebook = doc.type === "notebook";
  const { name, view, open } = studyHistories[doc.type];
  const destination = item => "/learn?" + new URLSearchParams({
    resume: item.notebookId, view, history: item.historyId || "",
  });
  async function save() {
    setSaving(true);
    setError("");
    try {
      const path = sharePath + "/" + doc.id + (notebook ? "/notebook" : "/preparation");
      setSaved(await api.post(path, {}, { academicProfileId: profile }));
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }
  if (saved) return <Navigate to={destination(saved)}/>;
  if (doc.notebookId) return <Link to={destination(doc)}><BookOpen size={16}/> {open}</Link>;
  if (doc.saveUnavailable) return <small>{doc.saveUnavailable}</small>;
  if (!canCopy) return <small>To save this in {name}, ask the owner to allow independent copies.</small>;
  const hasTextOnlySections = !notebook && doc.sections.some(part => !part.detail && part.kind !== "overview");
  return <>
    <button className="study-primary" type="button" disabled={saving} onClick={save}
      title={notebook ? "Save a personal copy in Notebook Preparation with your own recall sessions and mastery map"
        : `Save an independent copy in your ${name} history and open it now`}>
      <BookPlus size={16}/> {saving ? "Saving…" : notebook ? "Save to my notebooks" : "Save to " + name}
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

function Room({ doc, act, busy }) {
  const [now, setNow] = useState(() => Date.now());
  const [progress, setProgress] = useState("");
  const [minutes, setMinutes] = useState(25);
  useEffect(() => {
    if (!doc.clock) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [doc.clock]);
  const seconds = Math.max(0, Math.ceil((Date.parse(doc.clock) - now - doc.offset) / 1000));
  return <div className="study-stack study-panel">
    <div className="study-row">
      <strong>{doc.clock ? seconds ? Math.floor(seconds / 60) + "m " + seconds % 60 + "s" : "Session complete" : "Waiting to start"}</strong>
      <small>Room code · {doc.id}</small>
    </div>
    {doc.role === "owner" && <div className="study-actions">
      <select aria-label="Focus minutes" value={minutes} onChange={e => setMinutes(Number(e.target.value))}>{[15,25,50,90].map(n => <option key={n} value={n}>{n} min</option>)}</select>
      <button disabled={busy} onClick={() => act({ action: "clock", minutes: seconds ? 0 : minutes })}>{seconds ? "Stop timer" : "Start together"}</button>
    </div>}
    <form className="study-actions" onSubmit={e => { e.preventDefault(); act({ progress }); }}>
      <input aria-label="My progress" placeholder="Optional progress update" maxLength={100} value={progress} onChange={e => setProgress(e.target.value)}/>
      <button disabled={busy}>Share progress</button>
      <Link to="/quiz?tab=battles">Create quiz battle</Link>
    </form>
    <small>Post a 10-character battle invite code in the discussion so others can join.</small>
  </div>;
}

function Discussion({ doc, busy, act, section, setSection }) {
  const [message, setMessage] = useState("");
  return <div className="study-panel study-stack">
    <strong>Discussion</strong>
    {section && <div className="study-row"><small>Commenting on {section}</small><button onClick={() => setSection("")}>Clear topic</button></div>}
    {doc.role !== "viewer" && <form className="study-actions" onSubmit={async e => {
      e.preventDefault();
      if (await act({ action: "comment", message })) setMessage("");
    }}>
      <input aria-label="Discussion message" maxLength={1200} placeholder={section ? "Comment on " + section : "Write a message"} value={message} onChange={e => setMessage(e.target.value)}/>
      <button disabled={busy || !message.trim()}>Post</button>
    </form>}
    <div className="study-scroll" aria-live="polite">
      {[...doc.messages].reverse().map((m, i) => <div className="study-line" key={m.at + i}>
        <small>{m.name} · {m.section || "General"} · {new Date(m.at).toLocaleString()}</small>
        <p>{m.message}</p>
        {doc.type === "room" && /^[A-Z2-9]{10}$/.test(m.message) && <Link to={"/quiz#battle-invite=" + m.message}>Join quiz battle</Link>}
      </div>)}
    </div>
  </div>;
}

function StudySection({ doc, section, index, profile, editable, act, busy, setSection, saveBookmark, canCopy }) {
  const [draft, setDraft] = useState(null);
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
  const history = doc.history?.filter(h => h.index === index) || [];
  const body = <div className="study-stack">
    <p ref={content}>{start < 0 ? section.text : <>{section.text.slice(0, start)}<mark>{mark.quote}</mark>{section.text.slice(start + mark.quote.length)}</>}</p>
    {section.href && <div className="study-actions">
      <a href={section.href} target="_blank" rel="noreferrer">Open · {new URL(section.href).hostname}</a>
      {canCopy && <button onClick={() => saveBookmark({ href: section.href, subject: section.group || "Study materials", provider: new URL(section.href).hostname, title: section.title })}>Save material</button>}
    </div>}
    {doc.role !== "guest" && <>
      <div className="study-actions">
        {editable && <button onClick={() => { setDraft(section); setSection(section.title); }}>Edit</button>}
        {doc.role !== "viewer" && doc.audience !== "private" && <button onClick={() => {
          setSection(section.title);
          document.querySelector('[aria-label="Discussion message"]')?.focus();
        }}>Comment</button>}
        <button aria-pressed={!!mark.done} onClick={() => update({ done: !mark.done })}>{mark.done ? "Studied" : "Mark studied"}</button>
        <Explain section={section}/>
      </div>
      {draft && <div className="study-stack">
        <textarea aria-label="Section text" rows={7} maxLength={30000} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })}/>
        {draft.version !== section.version && <p role="alert">A newer edit is shown above. Copy any changes you want to keep before reopening the editor.</p>}
        <div className="study-actions">
          <button disabled={busy || draft.version !== section.version || !draft.text.trim()} onClick={async () => {
            if (await act({ action: "edit", index, version: draft.version, text: draft.text })) {
              setDraft(null);
              setSection("");
            }
          }}>Save section</button>
          <button onClick={() => { setDraft(null); setSection(""); }}>Cancel</button>
        </div>
      </div>}
      {!!history.length && <details><summary>Versions · {history.length}</summary>
        {history.map(h => <div key={h.at} className="study-line"><small>Before {h.name} edited · {new Date(h.at).toLocaleString()}</small>
          <p>{h.previous}</p><button onClick={() => setDraft({ ...section, text: h.previous })}>Restore to editor</button>
        </div>)}
      </details>}
      <details><summary>Private notes and highlight {mark.note || mark.quote ? "· Saved on this device" : ""}</summary>
        <textarea aria-label="Private note" rows={3} maxLength={4000} value={mark.note || ""} onChange={e => update({ note: e.target.value })}/>
        <button onMouseDown={e => e.preventDefault()} onClick={() => {
          const selection = window.getSelection();
          if (mark.quote) update({ quote: "" });
          else if (content.current?.contains(selection.anchorNode) && content.current.contains(selection.focusNode)) update({ quote: selection.toString().trim().slice(0, 600) });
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
  const { id, guest, profile } = props;
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState("");
  const path = sharePath + "/" + encodeURIComponent(id);
  const state = useRef({});
  const latest = useRef(0);
  const refresh = useCallback(async (body = {}) => {
    const request = ++latest.current;
    try {
      const result = guest ? await api.get(path + "/public") : await api.post(path + "/session", {
        revision: state.current.revision, role: state.current.role, section, ...body,
      });
      if (request !== latest.current) return;
      state.current = { revision: result.revision, role: result.role };
      setDoc(old => ({ ...(result.sections ? {} : old), ...result, offset: result.now - Date.now() }));
      setError("");
      return true;
    } catch (e) {
      if (request === latest.current) {
        if ([403,404,401].includes(e.status)) {
          setDoc(null);
          setUnavailable(true);
          state.current = {};
        }
        if (body.action) setNotice(e.message);
        setError(e.message);
      }
      return false;
    }
  }, [path, guest, section]);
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
  async function act(body) {
    setBusy(true);
    try { return await refresh(body); } finally { setBusy(false); }
  }
  async function manage(body) {
    setBusy(true);
    try {
      await api.post(path + "/manage", body);
      if (body.action === "revoke") navigate("/shared", { replace: true });
      else setNotice("Access updated.");
    } catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }
  async function copy() {
    setBusy(true);
    try {
      if (doc.type === "chat") {
        const result = await api.createChatSession({ title: doc.title, messages: doc.sections.map(s => ({
          id: crypto.randomUUID(), role: s.role === "assistant" ? "assistant" : "user", text: s.text,
        })) });
        window.dispatchEvent(new CustomEvent("prepmatrixOpenChatSession", { detail: { sessionId: result.session.id } }));
      } else {
        const result = await api.post(path + "/session", { action: "copy" });
        navigate("/shared/" + result.id);
      }
    } catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }
  const canCopy = !guest && (doc?.role === "owner" || doc?.allowCopy);
  const editable = ["owner", "editor"].includes(doc?.role);
  return <section className="study-ui study-stack">
    <div className="study-row">
      {guest ? <Link to={buildLoginRedirect("/shared/" + id)}>Sign in to PrepMatrix to open private links</Link> : <Link to="/shared"><ChevronLeft size={16}/> Study Hub</Link>}
      {doc && !guest && <button disabled={busy} aria-pressed={doc.favorite} onClick={() => act({ favorite: !doc.favorite })}><Star size={16}/> Favorite</button>}
    </div>
    {error && <p role="alert">{guest ? "Sign in with the invited account, or ask the owner for a current link." : error}</p>}
    {unavailable && <button type="button" onClick={() => setUnavailable(false)}>Check access again</button>}
    {notice && <p role="status">{notice}</p>}
    {!doc && !error && <p>Opening shared study…</p>}
    {doc && <>
      <header className="study-stack study-panel">
        <small>{doc.type.toUpperCase()} · {doc.ownerName} · {doc.role}</small>
        <h2>{doc.title}</h2>
        {doc.type === "notebook" && doc.subject && <small>{doc.subject}</small>}
        {doc.type === "medical" && <small>Fictional training cases for educational practice only</small>}
        {!guest && <div className="study-actions">
          {doc.type === "schedule" && <ScheduleImport doc={doc} canCopy={canCopy} {...props}/>}
          {studyHistories[doc.type]?.view && <SaveToHistory doc={doc} profile={profile} canCopy={canCopy}/>}
          {canCopy && doc.type !== "room" && <>
            <button disabled={busy} onClick={copy}>{doc.type === "chat" ? "Continue in my AI Chat" : studyHistories[doc.type] ? "Copy to Study Hub" : "Make a private copy"}</button>
            <button onClick={() => { try { setNotice(addCards(profile, doc) + " review cards added to Practice."); } catch (e) { setNotice(e.message); } }}>Create flashcards</button>
            {doc.audience === "private" && <StudyShare item={doc}/>}
          </>}
          <StudyButtons profile={profile} item={doc} focusOnly/>
        </div>}
        {!!doc.participants?.length && <div className="study-actions">{doc.participants.map((p, i) => <small className="study-presence" key={i}>{p.name} {p.section} {p.progress}</small>)}</div>}
      </header>
      {doc.role === "owner" && <Management doc={doc} manage={manage} busy={busy}/>}
      {doc.type === "room" && <Room doc={doc} act={act} busy={busy}/>}
      {!guest && doc.audience !== "private" && <Discussion doc={doc} busy={busy} act={act} section={section} setSection={setSection}/>}
      <StudyOutline doc={doc} profile={profile} editable={editable} act={act} busy={busy}
        setSection={setSection} canCopy={canCopy} saveBookmark={props.saveBookmark}/>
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
