import { useCallback, useEffect, useState } from "react";
import { BookOpen, ChevronRight, Library, Search, Star, Users } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../utils/apiClient";
import StudyShare, { sharePath } from "../components/StudyShare";
import SharedStudy from "../components/SharedStudy";
import StudyPractice from "../components/StudyPractice";
import { focusSummary, readStudy } from "../utils/studyProgress";

function Buddies({ profile }) {
  const [items, setItems] = useState([]);
  const [account, setAccount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = "/api/study-buddies";
  const summary = focusSummary(readStudy(profile, "log", []));
  const stats = summary.minutes + " min this week · " + summary.streak + " day streak";
  const refresh = useCallback(async () => {
    try { setItems((await api.get(path)).items); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  async function send(payload) {
    setBusy(true);
    setError("");
    try {
      await api.post(path, payload);
      setAccount("");
      await refresh();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="study-stack">
    <form className="study-actions" onSubmit={e => { e.preventDefault(); send({ action: "request", account }); }}>
      <input aria-label="Study buddy" placeholder="Username or email" required maxLength={160} value={account} onChange={e => setAccount(e.target.value)}/>
      <button disabled={busy}><Users size={16}/> Invite buddy</button>
      <button type="button" onClick={refresh}>Refresh</button>
    </form>
    <small>Only an accepted buddy can see a goal or focus summary you choose to share. Details stay private until you update them.</small>
    {error && <p role="alert">{error}</p>}
    {items.map(item => <article className="study-panel study-stack" key={item.id}>
      <div className="study-row">
        <strong>{item.name}</strong>
        <div className="study-actions">
          {!item.accepted && (item.sender ? <small>Awaiting approval</small> : <button disabled={busy} onClick={() => send({ id: item.id, action: "accept" })}>Accept</button>)}
          <button disabled={busy} onClick={() => send({ id: item.id, action: "remove" })}>{item.accepted ? "Remove" : item.sender ? "Cancel invitation" : "Decline"}</button>
        </div>
      </div>
      {item.accepted && <>
        <p>{item.theirs.goal || "No goal posted yet"} {item.theirs.stats}</p>
        {item.theirs.reaction && <small>{item.name} sent you “{item.theirs.reaction}”</small>}
        <div className="study-actions">
          {["Keep going!", "Well done!", "Let’s study"].map(reaction => <button key={reaction} aria-pressed={item.mine.reaction === reaction} disabled={busy}
            onClick={() => send({ id: item.id, action: "update", reaction })}>{reaction}</button>)}
        </div>
        <form className="study-stack" onSubmit={e => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          send({ action: "update", id: item.id, goal: data.get("goal"), stats: data.has("share") ? stats : "" });
        }}>
          <input aria-label="My goal" placeholder="My goal" name="goal" defaultValue={item.mine.goal} maxLength={180}/>
          <label><input name="share" type="checkbox" defaultChecked={!!item.mine.stats}/> Include my current focus summary · {stats}</label>
          <button disabled={busy}>Update my goal</button>
        </form>
      </>}
    </article>)}
  </div>;
}

function LibraryView({ tab, items, refresh }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState([]);
  const [bundle, setBundle] = useState(null);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const rooms = tab === "Rooms";
  const packs = tab === "Study packs";
  const shown = items.filter(s => {
    if (rooms !== (s.type === "room")) return false;
    if (packs && (s.type === "resume" || !(s.allowCopy || s.role === "owner"))) return false;
    if (tab === "Shared with me" && s.role === "owner") return false;
    if (tab === "My links" && (s.role !== "owner" || s.audience === "private")) return false;
    if (filter === "Favorites" && !s.favorite) return false;
    if (filter === "Recent" && !s.opened) return false;
    if (filter === "Private" && s.audience !== "private") return false;
    return [s.title, s.type, s.ownerName].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  if (filter === "Recent") shown.sort((a, b) => Date.parse(b.opened) - Date.parse(a.opened));
  async function prepare() {
    setBusy(true);
    setError("");
    try {
      const docs = await Promise.all(selected.map(id => api.post(sharePath + "/" + id + "/session", {})));
      if (docs.some(d => d.role !== "owner" && !d.allowCopy)) throw Error("A link owner disabled copying.");
      setBundle({
        title: goal || "Study pack", type: rooms ? "room" : "pack", medical: docs.some(d => d.type === "medical"),
        sections: [
          ...(goal ? [{ title: rooms ? "Room objective" : "Study goal", text: goal }] : []),
          ...docs.flatMap(d => d.sections.map(s => ({ ...s, group: d.title }))),
        ],
      });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const choices = items.filter(s => s.type !== "room" && s.type !== "resume" && (s.role === "owner" || s.allowCopy));
  function toggle(id) {
    setSelected(old => old.includes(id) ? old.filter(v => v !== id) : [...old, id]);
    setBundle(null);
  }
  return <div className="study-stack">
    {rooms && <form className="study-actions" onSubmit={e => {
      e.preventDefault();
      const id = code.trim().split("/").pop();
      if (!/^[\w-]{24}$/.test(id)) return setError("Enter a valid room code or link.");
      navigate("/shared/" + id);
    }}>
      <input placeholder="Room code or link" aria-label="Room code or link" required value={code} onChange={e => setCode(e.target.value)}/>
      <button>Join room</button>
    </form>}
    {(rooms || packs) && <div className="study-stack study-panel">
      <strong>{rooms ? "Start a study room" : "Build a study pack"}</strong>
      <p>{rooms ? "Set a shared objective and optionally attach study materials." : "Choose items below. To add more, use Share on a study page and save privately for a pack."}</p>
      <input aria-label="Study goal" placeholder={rooms ? "What will you study together?" : "Pack title or study goal"} maxLength={180} value={goal}
        onChange={e => { setGoal(e.target.value); setBundle(null); }}/>
      {rooms && !!choices.length && <details><summary>Attach study materials</summary>
        {choices.map(s => <label key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)}/>{s.title}</label>)}
      </details>}
      <div className="study-actions">
        <button disabled={busy || (rooms ? !goal.trim() : !selected.length)} onClick={prepare}>Prepare {rooms ? "room" : "pack"} · {selected.length} items</button>
        {bundle && <StudyShare item={bundle} label={rooms ? "Room settings" : "Review and share"} onCreated={refresh}/>}
      </div>
    </div>}
    <div className="study-actions">
      <Search size={16}/>
      <input type="search" aria-label="Search library" placeholder="Search by name, subject or type" value={query} onChange={e => setQuery(e.target.value)}/>
      <select aria-label="Filter library" value={filter} onChange={e => setFilter(e.target.value)}>
        {["All", "Favorites", "Recent", "Private"].map(f => <option key={f}>{f}</option>)}
      </select>
      <button onClick={refresh}>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!shown.length && <div className="study-panel"><p>{rooms ? "No rooms here yet." : "No matching items. Use Share in a study workspace to create a link or save a private copy."}</p></div>}
    <div className="study-grid">
      {shown.map(s => <article key={s.id} className="study-panel study-stack">
        <div className="study-row">
          <small>{s.type.toUpperCase()} · {s.audience === "private" ? "Private" : s.role}</small>
          {s.favorite && <Star size={16} fill="currentColor"/>}
          {packs && <label><input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)}/> Include</label>}
        </div>
        <Link className="study-row" to={s.type === "resume" ? "/resume-builder?shared=" + s.id : "/shared/" + s.id}>
          <strong>{s.title}</strong><ChevronRight size={17}/>
        </Link>
        <small>{s.ownerName}{s.expiresAt && " · Expires " + new Date(s.expiresAt).toLocaleDateString()}</small>
      </article>)}
    </div>
  </div>;
}

function HubHome({ profile }) {
  const [params, setParams] = useSearchParams();
  const tabs = ["Library", "Shared with me", "My links", "Study packs", "Rooms", "Buddies", "Practice"];
  const tab = tabs.includes(params.get("tab")) ? params.get("tab") : tabs[0];
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setError("");
    try {
      const [library, resumes] = await Promise.all([api.get(sharePath), api.listSharedResumes().catch(() => null)]);
      setItems([...library.items, ...(resumes?.documents || []).map(s => ({ ...s, type: "resume", title: s.name, role: s.role || "editor" }))]);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return <section className="study-ui study-stack">
    <header className="study-row">
      <div><span className="section-tag"><Library size={15}/> Learn together</span><h2>Study Hub</h2></div>
      <Link to="/learn"><BookOpen size={16}/> Start learning</Link>
    </header>
    <nav aria-label="Study Hub" className="study-actions">
      {tabs.map(t => <button key={t} aria-pressed={t === tab} onClick={() => setParams({ tab: t })}>{t}</button>)}
    </nav>
    {error && <p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
    {tab === "Buddies" ? <Buddies profile={profile}/> : tab === "Practice" ? <StudyPractice profile={profile}/>
      : items ? <LibraryView key={tab} tab={tab} items={items} refresh={refresh}/> : !error && <p>Loading study resources…</p>}
  </section>;
}

export default function StudyHub(props) {
  const { id } = useParams();
  return id ? <SharedStudy key={id} id={id} {...props}/> : <HubHome {...props}/>;
}
