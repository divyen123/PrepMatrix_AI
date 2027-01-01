import { useEffect, useRef, useState } from "react";
import { ArrowRight, Boxes, Check, ChevronDown, CloudCheck, CloudOff, Code2, Compass, Flame, Gamepad2, RefreshCw, Star, Swords, Trophy, X, Zap } from "lucide-react";
import { SUBJECTS } from "../utils/labMissions.js";
import { AWARDS, labStats, liveStars } from "../utils/labProgress.js";
import { campaignStatus, isCampaign, levels } from "../utils/labCampaign.js";
import { algorithms, algorithmStatus, tiers } from "../utils/labAlgorithms.js";
import "./LabModes.css";

const modes = {
  explore: ["Explore", Compass], play: ["Play", Gamepad2], code: ["Code", Code2],
  visualize: ["Visualizer", Boxes], challenge: ["Challenge", Swords],
};

export function LabSelect({ label, value, onChange, children }) {
  return <label className="lab-select">
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
      {children}
    </select>
    <ChevronDown size={16}/>
  </label>;
}

export function AlgorithmSelect({ subject, algorithm, selectMethod }) {
  const name = subject === "cpu" ? "CPU scheduling" : SUBJECTS[subject].title + " algorithm";
  return <LabSelect label={name} value={algorithm} onChange={selectMethod}>
    <optgroup label={name}>
      {Object.entries(algorithms[subject]).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
    </optgroup>
    <option value="">Classic missions</option>
  </LabSelect>;
}

function LiveRecord({ id, title, records, open }) {
  const stars = liveStars(records, id).reduce((a, b) => a + b, 0), label = title + " · Live game · " + stars + " of 9 stars";
  return <button className="pl-btn" data-earned={!!stars} title={label} aria-label={label} onClick={open}>
    {stars ? <>{stars}/9<Star size={12} fill="currentColor"/></> : <ArrowRight size={14}/>}</button>;
}

function Progress({ stats, progress, close, navigate, status, retry, today }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const { xp, streak, stars, level, next } = stats;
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
        <span>Topic</span><span>Live</span>
        {Object.keys(AWARDS).map(key => <span key={key}>{modes[key][0]}</span>)}
        {Object.entries(SUBJECTS).map(([id, topic]) => <div key={id}>
          <strong>{topic.title}</strong>
          <LiveRecord id={id} title={topic.title} records={progress.records} open={() => navigate("play", id, "", true)}/>
          {Object.keys(AWARDS).map(mode => {
            const campaign = isCampaign(mode);
            const rating = campaign ? campaignStatus(progress.records, id, mode).completed : progress.records[id + "." + mode];
            const label = topic.title + " · " + modes[mode][0];
            const detail = campaign ? (rating + " of " + levels.length + " missions") : (rating || 0) + " stars";
            return <button className="pl-btn" key={mode} data-earned={!!rating} title={label + " · " + detail}
              aria-label={label + " · " + detail} onClick={() => navigate(mode, id)}>
              {campaign ? <>{rating}/{levels.length}{rating === levels.length && <Check size={13}/>}</> :
                rating ? <>{rating}<Star size={12} fill="currentColor"/></> : <ArrowRight size={14}/>}
            </button>;
          })}
        </div>)}
      </div>
      <details className="lab-algorithm-records">
        <summary>Algorithm progress</summary>
        <div className="lab-grid">
          <span>Algorithm</span><span>Play</span><span>Challenge</span>
          {Object.entries(algorithms).flatMap(([id, methods]) => Object.entries(methods).map(([method, { label }]) =>
            <div key={method}>
              <strong title={label}>{label.split(" · ")[0]}</strong>
              {["play","challenge"].map(mode => {
                const { completed } = algorithmStatus(progress.records, id, mode, method);
                return <button key={mode} className="pl-btn" data-earned={!!completed}
                  aria-label={label + " " + modes[mode][0] + " " + completed + " of " + tiers.length}
                  onClick={() => navigate(mode, id, method)}>{completed}/{tiers.length}</button>;
              })}
            </div>))}
        </div>
      </details>
      <p>Earn XP once per live game level, mission, algorithm level, scenario stage and code exercise. Replays can improve your stars.
        Complete a daily challenge for 10 bonus XP and a streak day.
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

export default function LabModes({ mode, subject, progress, today, navigate, status, retry, algorithm, openProgressItem, children }) {
  const [open, setOpen] = useState(false);
  const stats = labStats(progress, today);
  return <div className="lab-modes">
    <nav aria-label="Lab mode">
      {Object.entries(modes).map(([key, info]) => {
        const [label, Icon] = info;
        const total = algorithm ? tiers.length : levels.length;
        const count = isCampaign(key) ? (algorithm ? algorithmStatus(progress.records, subject, key, algorithm) :
          campaignStatus(progress.records, subject, key)).completed : null;
        const completed = count != null ? count === total : progress.records[subject + "." + key];
        const title = count != null ? label + " · " + count + "/" + total + " missions" :
          completed ? label + " · " + completed + " stars" : label;
        return <button type="button" key={key} className="pl-btn" aria-pressed={mode === key}
          aria-label={label + " mode"} title={title}
          onClick={() => { if (key !== mode) navigate(key, subject); }}><Icon size={16}/>{label}{completed && <Check size={12}/>}</button>;
      })}
    </nav>
    <div className="lab-mode-actions">
      {children}
      <button type="button" className="pl-btn lab-xp" aria-haspopup="dialog" aria-label={`Level ${stats.level}, lab progress`} onClick={() => { setOpen(true); retry(); }}>
        {status === "offline" ? <CloudOff size={16}/> : <Trophy size={16}/>}<b>Level {stats.level}</b><ChevronDown size={14}/>
      </button>
    </div>
    {open && <Progress {...{ stats, progress, status, retry, today }} close={() => setOpen(false)}
      navigate={(...item) => { setOpen(false); openProgressItem(...item); }}/>}
  </div>;
}
