import { useEffect, useRef, useState } from "react";
import { ArrowRight, Boxes, Check, ChevronDown, CloudCheck, CloudOff, Code2, Compass, Flame, Gamepad2, Globe2, GraduationCap, Joystick, RefreshCw, Star, Swords, Trophy, X, Zap } from "lucide-react";
import { SUBJECTS } from "../utils/labMissions.js";
import { ARCADE_KEYS, AWARDS, labStats } from "../utils/labProgress.js";
import "./LabModes.css";

const modes = {
  explore: ["Explore", Compass], play: ["Play", Gamepad2], arcade: ["Arcade", Joystick], code: ["Code", Code2],
  visualize: ["Visualizer", Boxes], challenge: ["Challenge", Swords], mastery: ["Mastery", GraduationCap], online: ["Online", Globe2],
};

function Progress({ stats, progress, close, navigate, status, retry, today }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const { xp, streak, stars, level, next } = stats;
  const levels = ARCADE_KEYS.map(key => progress.records[key]);
  return <dialog className="lab-records" aria-label="Lab progress" ref={dialog} onCancel={close}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <section>
      <header><h3><Trophy size={20}/>Lab progress</h3>
        <button className="pl-btn pl-quiet" onClick={close} aria-label="Close progress"><X size={17}/></button></header>
      <div className="lab-metrics">
        <strong><Zap size={17}/>{xp} XP</strong><strong><Star size={17}/>{stars} stars</strong><strong><Flame size={17}/>{streak}d streak</strong>
      </div>
      <div className="lab-level"><span>Level {level}</span><progress value={xp % 150} max={150}/><span>{150 - xp % 150} XP to go</span></div>
      <div className="lab-grid">
        <span>Topic</span>
        {Object.keys(AWARDS).map(key => <span key={key}>{modes[key][0]}</span>)}
        {Object.entries(SUBJECTS).map(([id, topic]) => <div key={id}>
          <strong>{topic.title}</strong>
          {Object.keys(AWARDS).map(mode => {
            const rating = progress.records[id + "." + mode];
            const label = topic.title + " · " + modes[mode][0];
            return <button className="pl-btn" key={mode} data-earned={!!rating} title={label}
              aria-label={label + (rating ? " · " + rating + " stars" : "")} onClick={() => navigate(mode, id)}>
              {rating ? <>{rating}<Star size={12} fill="currentColor"/></> : <ArrowRight size={14}/>}
            </button>;
          })}
        </div>)}
      </div>
      <button className="pl-btn lab-arcade-link" onClick={() => navigate("arcade")}>
        <Joystick size={16}/>Arcade <span>{levels.filter(Boolean).length} / {levels.length} cleared</span><ArrowRight size={15}/>
      </button>
      <p>Earn XP once per mode in each topic and once per difficulty in each arcade game. Complete a daily challenge for 10 bonus XP and a streak day.
        {progress.days.includes(today) && " Today’s bonus collected."}</p>
      <footer><small role="status" className="lab-sync">
        {status === "synced" ? <><CloudCheck size={16}/>Saved to your academic profile</> :
          status === "syncing" ? <><RefreshCw size={15}/>Syncing progress…</> :
          status === "offline" ? <><CloudOff size={16}/>Saved locally · sync pending
            <button className="pl-btn" onClick={retry}>Retry sync</button></> :
          "Progress is available for this session only"}
      </small>
        {next && <button className="pl-btn pl-run" onClick={() => navigate(next.mode, next.id)}>
          {modes[next.mode][0]} · {SUBJECTS[next.id].title}<ArrowRight size={14}/></button>}</footer>
    </section>
  </dialog>;
}

export default function LabModes({ mode, subject, progress, today, navigate, status, retry }) {
  const [open, setOpen] = useState(false);
  const stats = labStats(progress, today);
  return <div className="lab-modes">
    <nav aria-label="Lab mode">
      {Object.entries(modes).map(([key, info]) => {
        const [label, Icon] = info;
        const completed = progress.records[subject + "." + key];
        return <button type="button" key={key} className="pl-btn" aria-pressed={mode === key}
          aria-label={label + " mode"} title={completed ? label + " · " + completed + " stars" : label}
          onClick={() => { if (key !== mode) navigate(key, subject); }}><Icon size={16}/>{label}{completed && <Check size={12}/>}</button>;
      })}
    </nav>
    <button type="button" className="pl-btn lab-xp" aria-haspopup="dialog" aria-label="Lab progress" onClick={() => { setOpen(true); retry(); }}>
      {status === "offline" ? <CloudOff size={16}/> : <Trophy size={16}/>}<span>Level {stats.level}</span><b>{stats.xp} XP</b><ChevronDown size={14}/>
    </button>
    {open && <Progress {...{ stats, progress, status, retry, today }} close={() => setOpen(false)}
      navigate={(key, id) => { setOpen(false); navigate(key, id ?? subject); }}/>}
  </div>;
}
