import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Clock3, GripVertical, Layers, Maximize2, Minus, Pause, Play, RotateCcw, SkipForward, Timer, X } from "lucide-react";
import { StudyDialog } from "./StudyShare";
import { addCards, focusSummary, readStudy, saveStudy } from "../utils/studyProgress";
import { toLocalDateKey } from "../utils/scheduleDates";

const practice = "/shared?tab=Practice";
const time = seconds => [Math.floor(seconds / 60), seconds % 60].map(v => String(v).padStart(2,"0")).join(":");
function useStored(profile, kind, fallback) {
  const [value, setValue] = useState(() => readStudy(profile, kind, fallback));
  useEffect(() => {
    function sync(e) {
      if (e.type === "storage" || (e.detail.profile === profile && e.detail.kind === kind)) setValue(readStudy(profile, kind, fallback));
    }
    window.addEventListener("storage", sync);
    window.addEventListener("study-change", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("study-change", sync);
    };
  }, [profile, kind, fallback]);
  return value;
}

export function StudyButtons({ profile, item, focusOnly = false, resume }) {
  const [setup, setSetup] = useState(false);
  const [work, setWork] = useState(25);
  const [rest, setRest] = useState(5);
  const [quiet, setQuiet] = useState(false);
  const [sound, setSound] = useState(false);
  const [notify, setNotify] = useState(false);
  const [notice, setNotice] = useState("");
  const current = useStored(profile, "timer", null);
  const source = () => typeof item === "function" ? item() : item;
  const start = () => {
    const { title, type, subject } = source();
    const ok = saveStudy(profile, "timer", {
      title, type, subject, work, rest, quiet, sound, notify, phase: "focus", end: Date.now() + work * 60000,
      resume: resume || window.location.pathname + window.location.search, rounds: 0,
    });
    if (!ok) setNotice("Unable to store a timer on this device.");
    else setSetup(false);
  };
  return <>
    <button className="study-trigger" type="button" onClick={() => setSetup(true)}><Timer size={16}/> Focus</button>
    {!focusOnly && <button className="study-trigger" type="button" onClick={() => {
      try { setNotice(addCards(profile, source()) + " new cards added."); } catch (e) { setNotice(e.message); }
    }}><Layers size={15}/> Flashcards</button>}
    {notice && <small role="status">{notice} <Link to={practice}>Review cards</Link></small>}
    {setup && <StudyDialog title="Focus timer" close={() => setSetup(false)}>
      <div className="study-actions">{[[15,3],[25,5],[50,10],[90,15]].map(([a,b]) =>
        <button type="button" key={a} aria-pressed={a === work && b === rest} onClick={() => { setWork(a); setRest(b); }}>{a} / {b}</button>)}</div>
      <div className="study-actions">
        <label>Focus minutes<input type="number" min={1} max={180} value={work} onChange={e => setWork(Number(e.target.value))}/></label>
        <label>Break minutes<input type="number" min={1} max={60} value={rest} onChange={e => setRest(Number(e.target.value))}/></label>
      </div>
      <label><input type="checkbox" checked={quiet} onChange={e => setQuiet(e.target.checked)}/> Hide sidebar while focusing</label>
      <label><input type="checkbox" checked={sound} onChange={e => setSound(e.target.checked)}/> Play a chime</label>
      {"Notification" in window && <label><input type="checkbox" checked={notify} onChange={async e => {
        setNotify(e.target.checked && await Notification.requestPermission() === "granted");
      }}/> Desktop notification</label>}
      {current && <small>Starting a new timer will replace your session for {current.title}.</small>}
      <button type="button" className="study-primary" disabled={![work, rest].every(Number.isInteger) || work < 1 || work > 180 || rest < 1 || rest > 60} onClick={start}>
        <Play size={16}/> {current ? "Replace session" : "Start focus"}
      </button>
    </StudyDialog>}
  </>;
}

function alertStudent(timer) {
  const message = timer.phase === "focus" ? "Focus complete. Take a break or try recall." : "Break complete. Ready for another round?";
  if (timer.notify && window.Notification?.permission === "granted") {
    try { new Notification("PrepMatrix", { body: message }); } catch { /* Some mobile browsers require a service worker. */ }
  }
  if (timer.sound && window.AudioContext) {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 620;
    gain.gain.value = 0.08;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.32);
    oscillator.onended = () => context.close();
  }
}

export function StudyTimer({ profile }) {
  const timer = useStored(profile, "timer", null);
  const [now, setNow] = useState(Date.now);
  const [point, setPoint] = useState(null);
  const drag = useRef(null);
  const box = useRef(null);
  const update = change => saveStudy(profile, "timer", { ...timer, ...change });
  const quiet = !!timer?.quiet && timer.phase === "focus" && !timer.finished;
  useEffect(() => {
    document.body.classList.toggle("study-quiet", quiet);
    return () => document.body.classList.remove("study-quiet");
  }, [quiet]);
  useEffect(() => {
    if (!timer?.end || timer.finished) return;
    const tick = () => {
      setNow(Date.now());
      if (timer.end > Date.now() || readStudy(profile, "timer")?.end !== timer.end) return;
      const focus = timer.phase === "focus";
      saveStudy(profile, "timer", { ...timer, end: null, finished: true, mini: false, rounds: timer.rounds + Number(focus) });
      if (focus) {
        const log = readStudy(profile, "log", []);
        const entry = { title: timer.title, date: toLocalDateKey(new Date(timer.end)), minutes: timer.work, end: timer.end };
        if (!log.some(v => v.end === timer.end)) saveStudy(profile, "log", [entry, ...log].slice(0, 800));
      }
      alertStudent(timer);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [timer, profile]);
  const fit = (x, y) => {
    const rect = box.current.getBoundingClientRect();
    setPoint({ left: Math.max(0, Math.min(x, innerWidth - rect.width)), top: Math.max(0, Math.min(y, innerHeight - rect.height)) });
  };
  useEffect(() => {
    const reset = () => setPoint(null);
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, []);
  if (!timer) return null;
  const focus = timer.phase === "focus";
  const remaining = timer.finished ? 0 : timer.end ? Math.max(0, Math.ceil((timer.end - now) / 1000)) : timer.remaining;
  const begin = nextFocus => update({ phase: nextFocus ? "focus" : "break", finished: false, end: Date.now() + (nextFocus ? timer.work : timer.rest) * 60000 });
  return <aside ref={box} className={"study-ui study-float study-stack" + (timer.mini ? " mini" : "")} aria-label="Study timer" style={point || {}}>
    <div className="study-row">
      <span className="study-drag" onPointerDown={e => {
        const rect = box.current.getBoundingClientRect();
        drag.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={e => { if (drag.current) fit(e.clientX - drag.current.x, e.clientY - drag.current.y); }}>
        <GripVertical size={16}/> {time(remaining)}
      </span>
      <button aria-label={timer.mini ? "Expand timer" : "Minimize timer"} onClick={() => { setPoint(null); update({ mini: !timer.mini }); }}>{timer.mini ? <Maximize2 size={15}/> : <Minus size={15}/>}</button>
      {!timer.mini && <button aria-label="End timer" onClick={() => saveStudy(profile, "timer", null)}><X size={15}/></button>}
    </div>
    {!timer.mini && <>
      <small>{focus ? "Focus" : "Break"} {timer.finished ? "complete" : !timer.end ? "paused" : ""} · {timer.rounds} done</small>
      <strong>{timer.title}</strong>
      <div className="study-actions">
        {!timer.finished && <button aria-label={timer.end ? "Pause" : "Resume"} onClick={() => update(timer.end
          ? { remaining, end: null } : { end: Date.now() + remaining * 1000 })}>{timer.end ? <Pause size={15}/> : <Play size={15}/>}</button>}
        <button aria-label="Reset timer" onClick={() => begin(focus)}><RotateCcw size={15}/></button>
        <button onClick={() => begin(!focus)}><SkipForward size={15}/> {focus ? "Break" : "Focus"}</button>
      </div>
      {timer.finished && <div className="study-actions">
        <Link to={timer.type === "notebook" && timer.resume?.startsWith("/learn?") ? timer.resume + "&recall=1" : practice}>Recall</Link>
        <Link to={timer.subject ? "/quiz?subject=" + encodeURIComponent(timer.subject) : "/quiz"}>Quiz</Link>
      </div>}
    </>}
  </aside>;
}

export function StudyProgress({ profile, detailed = false }) {
  const log = useStored(profile, "log", null) || [];
  const cards = useStored(profile, "cards", null) || [];
  const last = useStored(profile, "last", null);
  const summary = focusSummary(log);
  const due = cards.filter(c => c.due <= toLocalDateKey(new Date())).length;
  if (!log.length && !cards.length && !last) return null;
  return <section className="study-ui study-panel study-stack">
    <div className="study-row"><strong><Clock3 size={15}/> {summary.minutes} focus minutes in 7 days · {summary.streak} day streak</strong>
      <Link to={practice}>{due} cards due</Link>
    </div>
    {detailed && <div className="study-grid">{summary.week.map(d => <div key={d.date} className="study-row">
      <small>{d.date}</small><meter min={0} max={Math.max(60, ...summary.week.map(v => v.minutes))} value={d.minutes}/>{d.minutes} min
    </div>)}</div>}
    {last && !detailed && <Link to={last.url}><BookOpen size={15}/> Continue learning · {last.title}</Link>}
  </section>;
}
