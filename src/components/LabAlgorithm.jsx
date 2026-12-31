import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Crown, Flame, Heart, Lightbulb, LockKeyhole,
  Maximize2, Minimize2, MousePointer2, Pause, Play, RotateCcw, Shuffle, Star, Swords, Trophy, Zap } from "lucide-react";
import { algorithmStatus, algorithmTrial, tiers } from "../utils/labAlgorithms.js";
import { challengeTurn } from "../utils/labCampaign.js";
import { AlgorithmSelect } from "./LabModes";
import LabViewTools from "./LabViewTools";
import PlacementLabScene from "./PlacementLabScene";
import useBoardFullscreen from "./useBoardFullscreen";
import { stateAt } from "./placementLabModel.js";
import "./LabAlgorithm.css";

function ModelDiagram({ frame, subject, pick, focus }) {
  const { values, jobs } = frame;
  return <div className="algo-diagram" data-topic={subject}>
    {values.map((v,i) => {
      const id = "item:" + i;
      const job = jobs?.[v];
      return <button type="button" key={id} onClick={() => pick(id)} className="pl-btn"
        data-tone={stateAt(frame,i)} aria-pressed={id === focus} data-item={i}>
        {frame.marks?.[i] && <small>{frame.marks[i]}</small>}
        {subject === "sorting" && <i style={{height: 8 + v * 1.15}}/>}
        {job ? <><b>J{v} · {job.remaining} ms</b><small>Arrives {job.release}
          {frame.algorithm === "priority" ? " · P" + job.priority : frame.algorithm === "edf" ? " · Due " + job.deadline : ""}</small></> :
          <><b>{v}</b><small>[{i}]</small></>}
      </button>;
    })}
    {!values.length && <strong>All jobs complete</strong>}
  </div>;
}

function BoardStrip({ frame, goal, seek }) {
  const line = useRef(null);
  useEffect(() => {
    if (line.current) line.current.scrollLeft = line.current.scrollWidth;
  }, [frame.timeline?.length, frame.results?.length]);
  if (frame.jobs) return <div className="algo-strip algo-schedule">
    <strong>{frame.clock} ms</strong>
    <div className="algo-gantt" aria-label="CPU timeline" ref={line}>
      {!frame.timeline.length && <span>CPU timeline</span>}
      {frame.timeline.map(({ id, start, end }, i) => <button type="button" key={i} disabled={!seek}
        onClick={() => seek(i)} title={(id ? "J" + id : "Idle") + " · " + start + "–" + end + " ms"}
        style={{ flexGrow: end - start, "--job-color": (id * 47 + 128) % 360 }}>
        {id ? "J" + id : "Idle"}<small>{start}–{end}</small>
      </button>)}
    </div>
  </div>;
  if (frame.results) return <div className="algo-strip">
    <strong>Find <b>{frame.target}</b></strong>
    <span>{frame.results.length} {frame.results.length === 1 ? "probe" : "probes"}</span>
    <div className="algo-cells algo-history" ref={line}>
      {frame.results.map(i => <b key={i} data-done={frame.values[i] === frame.target}>[{i}] {frame.values[i]}</b>)}
    </div>
  </div>;
  return <div className="algo-strip">
    <strong>Target order</strong>
    <div className="algo-cells">{goal.map((v,i) => <b key={i} data-done={frame.sorted.includes(i)}>{v}</b>)}</div>
  </div>;
}

function StepDetail({ frame, done, strict }) {
  if (frame.jobs) return <>
    <div className="algo-row"><span>{done ? "Average wait" : strict ? "Ready jobs" : "Ready queue"}</span>
      <b>{done ? (frame.wait / Object.keys(frame.jobs).length).toFixed(1) + " ms" : frame.ready.length + " jobs"}</b></div>
    {!done && <div className="algo-cells">
      {(strict ? [...frame.ready].sort((a,b) => a-b) : frame.ready).map(id =>
        <b key={id}>J{id}</b>)}
    </div>}
    {frame.quantum && <small>Time slice · {frame.quantum} ms</small>}
    <small>t = arrival · ms = time left{frame.algorithm === "priority" && " · P1 first"}
      {frame.algorithm === "edf" && " · d = deadline"}</small>
  </>;
  if (frame.results) return <>
    <div className="algo-row"><span>Search range</span><b>{done ? frame.title : "[" + frame.low + " … " + frame.high + "]"}</b></div>
    <div className="algo-map">{frame.values.map((v, i) =>
      <i key={i} data-tone={stateAt(frame,i)} title={"[" + i + "] " + v}/>)}</div>
  </>;
  const { active, marks, runs } = frame;
  return <>
    <div className="algo-row"><span>{!done && runs.length > 1 ? "Active groups" : "In final position"}</span>
      <b>{!done && runs.length > 1 ? runs.map(([a,b]) => b-a+1).join(" + ") : frame.sorted.length + " / " + frame.values.length}</b></div>
    <div className="algo-map" data-sorting="true">
      {frame.values.map((v,i) => <i key={i} style={{height: (8 + v * .72) + "%"}} title={"[" + i + "] " + v} data-tone={stateAt(frame,i)}/>)}
    </div>
    {!done && <div className="algo-cells">{active.filter(i => marks[i]).map(i =>
      <b key={i}>{marks[i]} · {frame.values[i]}</b>)}</div>}
  </>;
}

const initial = { step: 0, mistakes: 0, hints: 0, combo: 0 };
export default function LabAlgorithm({ subject, algorithm, mode, round, saveRound, selectMethod, record, progress,
  calendar, language, world, setWorld, navigate }) {
  const guided = mode === "explore";
  const strict = mode === "challenge";
  const status = algorithmStatus(progress.records, subject, mode, algorithm);
  const tier = round?.tier ?? (status.next < 0 ? 0 : status.next);
  const level = tiers[tier];
  const game = round?.[tier] ?? initial;
  const { step, quantum, target, problem, hinted, combo, mistakes, hints } = game;
  const seed = strict ? calendar.day : game.seed ?? 0;
  const { size, method, frames } = useMemo(() =>
    algorithmTrial(subject, algorithm, tier, { seed, quantum, target }), [subject, algorithm, tier, seed, quantum, target]);
  const frame = frames[step];
  const last = frames.length - 1;
  const done = step === last;
  const hearts = game.hearts ?? level.hearts;
  const lost = strict && hearts === 0;
  const comboLimit = 4 + 2 * tier;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [camera, setCamera] = useState(0);
  const [flat, setFlat] = useState(false);
  const { expanded, board, button, toggle } = useBoardFullscreen();
  const focus = (guided || hinted) && frame.action?.startsWith("item:") ? frame.action : null;
  const xp = status.stars[tier] ? 0 : level[mode];
  function save(next) {
    saveRound(previous => ({ ...previous, tier, [tier]: next }));
  }
  function setTier(next) {
    if (next >= status.unlocked || next < 0) return;
    setPlaying(false);
    saveRound(previous => ({ ...previous, tier: next }));
  }
  function restart(changes = {}) {
    setPlaying(false);
    save({ ...initial, seed, target, quantum, ...changes });
  }
  function seek(next) {
    if (!guided) return;
    setPlaying(false);
    save({ ...game, step: next, problem: "" });
  }
  useEffect(() => {
    if (!playing || !guided || done) return;
    const timer = setTimeout(() => {
      saveRound(previous => ({ ...previous, tier, [tier]: { ...game, step: step + 1, problem: "" } }));
      if (step + 1 === last) setPlaying(false);
    }, 1900 / speed);
    return () => clearTimeout(timer);
  }, [playing, guided, done, game, last, step, tier, speed, saveRound]);

  function pick(id) {
    if (done || lost || !id || id === "CPU" || id === "base") return;
    setPlaying(false);
    const eligible = frame.choices.some(c => c.id === id);
    if (!eligible && id.startsWith("item:") && !frame.action.startsWith("item:")) {
      save({ ...game, problem: "Choose an answer below the board." });
      return;
    }
    const correct = frame.action === id;
    const turn = strict ? challengeTurn(game, { ...level, combo: comboLimit }, correct) : {};
    if (!correct) {
      const message = !eligible ? "That item is outside the active group." : guided ? frame.why : method.rule;
      save({ ...game, ...turn, restored: false, mistakes: mistakes + 1, problem: message });
      return;
    }
    const next = { ...game, ...turn, step: step + 1, problem: "", restored: strict && turn.hearts > hearts, hinted: false };
    if (step + 1 === last && !guided) {
      next.stars = 1 + Number(!mistakes) + Number(!hints);
      next.earned = xp + (strict && !progress.days.includes(calendar.day) ? 10 : 0);
      record({ id: subject, mode, algorithm, variant: tier, daily: strict, stars: next.stars });
    }
    save(next);
  }
  const detail = problem || (hinted ? frame.why : step ? "Last move · " + frames[step-1].why : expanded ? method.rule :
    guided ? "Select a part or press Play to watch." : "Select a part or choose below.");
  const timelineSeek = guided ? i => seek(frames.findIndex(f => f.timeline.length === i)) : null;
  const choices = frame.choices ?? [];
  const canPick = frame.action?.startsWith("item:");
  const ordered = frame.jobs && canPick ? [...choices].sort((a,b) => Number(a.label.slice(1)) - Number(b.label.slice(1))) : choices;
  const showChoices = !guided || !canPick;
  return <div className="algo-layout">
    <section className="algo-board" ref={board} data-board-expanded={expanded || undefined} aria-label={method.label + " board"}>
      <div className="algo-toolbar">
        {expanded ? <AlgorithmSelect {...{ subject, algorithm, selectMethod }}/> :
          <strong>{method.label.split(" · ")[0]}</strong>}
        <div className="algo-view">
          <LabViewTools flat={flat} world={world} setWorld={setWorld} reset={world ? () => setCamera(c => c + 1) : null}/>
          <button type="button" ref={button} className="pl-btn pl-quiet" onClick={toggle} aria-pressed={expanded}
            aria-label={expanded ? "Exit fullscreen board" : "Fullscreen board"} title="Toggle fullscreen">
            {expanded ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}
          </button>
        </div>
      </div>
      <div className="algo-hud">
        <strong>{frame.title}</strong>
        {strict && <span className="algo-health" aria-label={hearts + " hearts left"}>
          {Array.from({length:level.hearts}, (_,i) => <Heart key={i} size={14} fill={i < hearts ? "currentColor" : "none"}/>)}
          <span title={"Restore a heart with " + comboLimit + " correct moves in a row."}><Flame size={14}/>{game.restored ? "+1 heart" : combo + "/" + comboLimit}</span>
        </span>}
        <span>{step} / {last}</span>
      </div>
      <progress value={step} max={last} aria-label="Steps complete"/>
      <div className="algo-stage">
        {flat || !world ? <ModelDiagram {...{frame, subject, pick, focus}}/> :
          <PlacementLabScene labId={subject} frame={frame} capacity={size} selected={focus} onSelect={pick}
            resetKey={camera} onUnavailable={() => setFlat(true)} speed={1.3} language={language} world/>}
        {(lost || (done && !guided)) && <div className="algo-finish" role="status">
          {lost ? <Heart size={24}/> : <div>{[1,2,3].map(i => <Star key={i} size={24} fill={i <= game.stars ? "currentColor" : "none"}/>)}</div>}
          <strong>{lost ? "Out of hearts" : tier === tiers.length - 1 ? "Expert cleared" : "Level cleared"}</strong>
          <span>{lost ? method.rule : (game.earned ? "+" + game.earned + " XP · " : "") + step + " decisions · " + mistakes + " mistakes"}</span>
          <div>
            {!lost && tier < tiers.length - 1 && <button className="pl-btn pl-run" onClick={() => setTier(tier + 1)}>Next level<ChevronRight size={15}/></button>}
            <button className="pl-btn" onClick={() => restart()}><RotateCcw size={14}/>Retry</button>
          </div>
        </div>}
      </div>
      <BoardStrip frame={frame} goal={frames[last].values} seek={timelineSeek}/>
      <div className="algo-question" role="status" data-error={!!problem}>
        <strong>{done ? <Check size={17}/> : <MousePointer2 size={16}/>}{lost ? "Try again" : done ? frame.title : frame.prompt}</strong>
        <span>{detail}</span>
      </div>
      <div className="algo-actions">
        {guided && <>
          <button className="pl-btn" aria-label="Previous step" disabled={!step} onClick={() => seek(step-1)}><ChevronLeft size={17}/></button>
          <button className="pl-btn pl-run" aria-label={playing ? "Pause walkthrough" : "Play walkthrough"} onClick={() => {
            if (done) seek(0);
            setPlaying(!playing);
          }}>{playing ? <Pause size={15}/> : <Play size={15}/>}{playing ? "Pause" : done ? "Replay" : "Play"}</button>
          <button className="pl-btn" aria-label="Next step" disabled={done} onClick={() => seek(step+1)}><ChevronRight size={17}/></button>
          <input type="range" aria-label="Walkthrough step" min={0} max={last} value={step} onChange={e => seek(Number(e.target.value))}/>
          <select aria-label="Playback speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
            {[.5,1,1.5,2].map(n => <option key={n} value={n}>{n}×</option>)}
          </select>
        </>}
        {!lost && !done && showChoices && (canPick && subject === "search" ?
          <select aria-label="Probe index" value="" onChange={e => pick(e.target.value)}>
            <option value="" disabled>Pick index</option>
            {ordered.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select> : <div className="algo-choices">{ordered.map(choice =>
          <button className="pl-btn" key={choice.id} data-choice={choice.id} onClick={() => pick(choice.id)}
            aria-pressed={(guided || hinted) && choice.id === frame.action}>{choice.label}</button>)}</div>)}
        {!guided && !done && !lost && <button className="pl-btn algo-hint" onClick={() =>
          save({ ...game, hinted: true, hints: hints + 1, problem: "" })} disabled={hinted}><Lightbulb size={15}/>Hint</button>}
        {!guided && (done || lost) && <strong>{method.label}</strong>}
        <button className="pl-btn pl-quiet" aria-label="Restart board" title="Restart board" onClick={() => restart()}><RotateCcw size={16}/></button>
      </div>
    </section>
    <aside className="algo-panel" inert={expanded}>
      <section>
        <div className="algo-row"><strong>{strict ? <Swords size={16}/> : <Trophy size={16}/>}{guided ? "Explore" : strict ? "Challenge" : "Practice"}</strong>
          {!guided && <b><Zap size={14}/>{xp ? xp + " XP" : "XP earned"}</b>}
          {guided && <span>{method.complexity}</span>}
        </div>
        <div className="algo-tiers" role="group" aria-label="Difficulty">
          {tiers.map((entry,i) => <button key={entry.label} type="button" className="pl-btn" aria-pressed={tier === i}
            disabled={i >= status.unlocked} title={i >= status.unlocked ? "Clear " + tiers[i-1].label + " first" : entry.label}
            onClick={() => setTier(i)}>
            {i >= status.unlocked ? <LockKeyhole size={12}/> : status.stars[i] ? <Check size={13}/> : i === 2 && <Crown size={13}/>}
            {entry.label}
          </button>)}
        </div>
        <p>{method.rule}</p>
        {!strict && <div className="algo-row algo-config">
          {subject === "search" ? <label>Target<select aria-label="Search target" value={frame.target}
            onChange={e => restart({target:Number(e.target.value)})}>
            {frame.values.map(v => <option key={v}>{v}</option>)}
            <option value={frame.values.includes(frame.target) ? 99 : frame.target}>Absent</option>
          </select></label> : algorithm === "rr" ? <label>Slice<select aria-label="Time slice" value={frame.quantum}
            onChange={e => restart({quantum:Number(e.target.value)})}>
            {[1,2,3,4,5].map(v => <option key={v} value={v}>{v} ms</option>)}
          </select></label> : <span>{size} {subject === "cpu" ? "jobs" : "bars"}</span>}
          <button className="pl-btn" onClick={() => restart({ seed: seed + 1, target: undefined })}><Shuffle size={14}/>Shuffle</button>
        </div>}
      </section>
      <section><StepDetail {...{frame, done, strict}}/></section>
      <section className="algo-notes">
        {guided ? <><strong>Next move</strong><p>{done ? "Ready to take the controls?" : frame.why}</p></> :
          <><div className="algo-row"><strong>Best score</strong><b>{[1,2,3].map(i => <Star key={i} size={15}
            fill={status.stars[tier] >= i ? "currentColor" : "none"}/>)}</b></div>
          <small>One star each for finishing, no mistakes and no hints.</small>
          {strict && <small>{comboLimit} correct moves in a row restore one heart.</small>}</>}
        <button className="pl-btn pl-run" onClick={() => strict
          ? navigate("explore", subject, { page: "walk" }) : navigate(guided ? "play" : "challenge", subject)}>
          {strict ? "Watch walkthrough" : guided ? "Try it yourself" : "Start challenge"}<ArrowRight size={15}/></button>
      </section>
    </aside>
  </div>;
}
