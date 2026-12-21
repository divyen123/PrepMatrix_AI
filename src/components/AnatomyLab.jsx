import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight, ChevronLeft, ChevronRight, ChevronDown, Pause, Play, Focus, Globe2, Info,
  ListFilter, LoaderCircle, Maximize2, Minimize2, Minus, Plus, RotateCcw, ScanHeart,
  Tags, X, Bone, Activity,
} from "lucide-react";
import { ANATOMY_ORGANS } from "../utils/anatomyOrgans.js";
import { CyclePlayer, CycleLesson } from "./AnatomyCycle.jsx";
import { cycles, perMinute } from "../utils/anatomyCycles.js";

import { motionGuide } from "../utils/anatomyGuide.js";

const count = ANATOMY_ORGANS.length;
const bySystem = new Map();
for (const organ of ANATOMY_ORGANS) {
  if (!bySystem.has(organ.system)) bySystem.set(organ.system, []);
  bySystem.get(organ.system).push(organ);
}

function AtlasButton({ label, children, ...props }) {
  return <button type="button" className="atlas-btn" aria-label={label} title={label} {...props}>{children}</button>;
}

function Credits() {
  return (
    <details className="atlas-credits">
      <summary><Info size={14}/> Model credits</summary>
      <div>
        <p><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">
          BodyParts3D</a>, © The Database Center for Life Science licensed under{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC Attribution 4.0 International</a>.</p>
        <p>Adapted in Blender. Surfaces are grouped, simplified and color-coded. The thyroid is schematic.
          Flow paths, valves and cellular events are simplified. Blue indicates oxygen-poor blood, which is dark red in the body.</p>
      </div>
    </details>
  );
}

const stepTime = 4;
const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Transport({ player, total, onSample, setPhase, onPlayChange }) {
  const slider = useRef(null);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(player.playing);
  const [ended, setEnded] = useState(false);
  const pos = useRef(player.start);
  const limit = total * stepTime;
  const running = playing && !ended;

  const sample = useCallback(time => {
    const i = Math.min(total - 1, Math.floor(time / stepTime));
    pos.current = time;
    setPhase(i);
    slider.current.value = time;
    slider.current.setAttribute("aria-valuetext", "Step " + (i + 1) + " of " + total);
    slider.current.style.setProperty("--played", (time / limit * 100) + "%");
    onSample(i, time / stepTime - i);
  }, [limit, total, setPhase, onSample]);

  // The viewer switches meshes in its layout effect before we seek.
  useEffect(() => {
    sample(player.start);
    setPlaying(player.playing);
    setEnded(false);
  }, [player, sample]);
  useEffect(() => {
    onPlayChange(running);
    if (!running) return;
    let request, before = performance.now();
    function advance(now) {
      const elapsed = Math.min(.16, Math.max(0, now - before) / 1000);
      before = now;
      const next = Math.min(limit, pos.current + elapsed * speed);
      sample(next);
      if (next === limit) setEnded(true);
      else request = requestAnimationFrame(advance);
    }
    request = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(request);
  }, [running, sample, speed, limit, onPlayChange]);

  function play() {
    if (ended) {
      sample(0);
      setEnded(false);
    }
    setPlaying(!running);
  }
  const action = running ? "Pause" : ended ? "Replay" : "Play";
  return <div className="atlas-transport">
    <AtlasButton label={action} onClick={play}>
      {running ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}{action}
    </AtlasButton>
    <input type="range" ref={slider} aria-label="Animation timeline" min={0} max={limit} step=".01"
      onChange={event => {
        const time = Number(event.target.value);
        setPlaying(false);
        setEnded(time === limit);
        sample(time);
      }}/>
    <select value={speed} aria-label="Playback speed" onChange={e => setSpeed(Number(e.target.value))}>
      {[.5,1,1.5,2].map(n => <option value={n} key={n}>{n}×</option>)}
    </select>
  </div>;
}

function OrganViewer({ organ, select, mode, setMode, status, setStatus, player, phase, setPhase, setPlaying, jump, simulation }) {
  const host = useRef(null);
  const view = useRef(null);
  const onSample = useCallback((i, t) => view.current?.sample(i, t), []);
  const onCycle = useCallback(state => view.current?.sampleCycle(state), []);
  const [labels, setLabels] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [bones, setBones] = useState("idle");
  const selection = organ.id;
  const ready = status === "ready";
  const animating = mode === "motion" || mode === "cycle";
  const isolated = mode === "isolated" || animating;
  const skeleton = mode === "skeleton";
  const visible = ready && labels && !isolated;
  const total = organ.steps.length;

  useEffect(() => {
    let closed = false;
    import("./anatomyScene.js").then(({ createAnatomyScene }) => {
      if (!closed) view.current = createAnatomyScene(host.current, select, setStatus, setBones);
    }).catch(() => { if (!closed) setStatus("error"); });
    return () => {
      closed = true;
      view.current?.dispose();
      view.current = null;
    };
  }, [attempt, select, setStatus]);

  useLayoutEffect(() => {
    if (ready) view.current?.update({ selection, isolated, animating, labels, bones: skeleton });
  }, [selection, isolated, animating, labels, skeleton, ready]);

  return (
    <section className="atlas-viewer" aria-label="Interactive 3D organ model">
      <div className="atlas-stage" ref={host}>
        <div hidden className="atlas-pin"/>
        <div className="atlas-labels" hidden={!visible}>
          <svg aria-hidden="true" width="100%" height="100%">
            {ANATOMY_ORGANS.map(({ id }) => (
              <g key={id} data-leader={id} className={id === selection ? "active" : undefined}>
                <path/><circle r={id === selection ? 4.6 : 2.9} onClick={() => select(id)}/>
              </g>
            ))}
          </svg>
          {ANATOMY_ORGANS.map(({ id, name }) => (
            <button type="button" key={id} data-landmark={id} aria-pressed={id === selection}
              onClick={() => select(id)}>{name}</button>
          ))}
        </div>
        {ready && skeleton && bones !== "ready" && <div role="status" className="atlas-bone-status">
          {bones === "error" ? "Skeleton unavailable. Select All organs and try again." : "Loading skeleton…"}
        </div>}
        {!ready && <div className="atlas-loading" role="status">
          {status === "loading" ? <><LoaderCircle size={20} className="spinner"/> Preparing the 3D model…</> :
            <><strong>3D view unavailable</strong>
              <span>Choose an organ above to read its lesson. The model requires WebGL and a successful download.</span>
              <AtlasButton label="Retry 3D view" onClick={() => { setStatus("loading"); setAttempt(n => n + 1); }}>Retry</AtlasButton>
            </>}
        </div>}
      </div>
      {ready && animating && <>
        <div className="atlas-key">
          {motionGuide[selection].colors.map(([hex,name]) => (
            <span key={name}><i style={{background: "#" + hex.toString(16).padStart(6,"0")}}/>{name}</span>
          ))}
        </div>
        {mode === "cycle" ? <CyclePlayer key={selection} {...simulation} onSample={onCycle}/> :
        <div className="atlas-playback">
          <div className="atlas-now">
            <AtlasButton label="Previous step" disabled={phase === 0} onClick={() => jump(phase - 1)}><ChevronLeft size={17}/></AtlasButton>
            <div><span>Step {phase + 1} of {total}</span><strong>{organ.phases[phase]}</strong></div>
            <AtlasButton label="Next step" disabled={phase === total - 1} onClick={() => jump(phase + 1)}><ChevronRight size={17}/></AtlasButton>
          </div>
          <div className="atlas-caption" aria-live="polite">{organ.steps[phase]}</div>
          <Transport player={player} total={total} onSample={onSample} setPhase={setPhase} onPlayChange={setPlaying}/>
        </div>}
      </>}
      {ready && <div className="atlas-controls">
        {mode !== "body" && <AtlasButton label="Show all organs" onClick={() => setMode("body")}><Globe2 size={16}/>All organs</AtlasButton>}
        {!skeleton && <AtlasButton label="View skeleton" onClick={() => setMode("skeleton")}><Bone size={16}/>View skeleton</AtlasButton>}
        {!isolated && <AtlasButton label="Organ labels" aria-pressed={labels} onClick={() => setLabels(!labels)}><Tags size={16}/>Labels</AtlasButton>}
        <span className="atlas-hint">Drag to rotate · Scroll to zoom</span>
        <div>
          <AtlasButton label="Zoom out" onClick={() => view.current.zoom(1 / 1.3)}><Minus size={16}/></AtlasButton>
          <AtlasButton label="Zoom in" onClick={() => view.current.zoom(1.3)}><Plus size={16}/></AtlasButton>
          <AtlasButton label="Reset view" onClick={() => view.current.reset()}><RotateCcw size={16}/></AtlasButton>
        </div>
      </div>}
    </section>
  );
}

export default function AnatomyLab({ onClose, labsNav, onFocusOrgan }) {
  const [selection, setSelection] = useState("heart");
  const [mode, setMode] = useState("body");
  const [player, setPlayer] = useState({ start: 0, playing: false });
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState(0);
  const [cyclePhase, setCyclePhase] = useState(0);
  const [settings, setSettings] = useState(cycles.heart.defaults);
  const [command, setCommand] = useState({ start: 0, playing: false });
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState("loading");
  const lesson = useRef(null);
  const animated = mode === "motion" && status === "ready";
  const simulating = mode === "cycle" && status === "ready";
  const simulation = {
    id: selection, settings, setSettings, command, setCommand,
    phase: cyclePhase, setPhase: setCyclePhase,
  };
  const index = ANATOMY_ORGANS.findIndex(organ => organ.id === selection);
  const organ = ANATOMY_ORGANS[index];
  const focus = useEffectEvent(value => onFocusOrgan?.(value));
  useEffect(() => {
    if (!simulating) {
      focus(organ);
      return;
    }
    const info = cycles[selection];
    const context = info.title + " with " + settings.rate + " " + info.unit + "s/min and " +
      settings.volume + " mL/" + info.unit + ". " + info.output + " is " + perMinute(settings).toFixed(2) + " L/min.";
    focus({ ...organ, simulator: context });
  }, [organ, selection, simulating, settings]);
  function simulate(id) {
    setSelection(id);
    setSettings(cycles[id].defaults);
    setCyclePhase(0);
    setCommand({ start: 0, playing: !prefersStill() });
    setMode("cycle");
  }
  const jump = useCallback((i, play = false) => {
    setMode("motion");
    setPhase(i);
    setPlayer({ start: stepTime * (i + (play ? 0 : .48)), playing: play });
  }, []);
  const select = useCallback(id => {
    setSelection(id);
    jump(0, !prefersStill());
  }, [jump]);
  useLayoutEffect(() => {
    lesson.current.scrollTop = 0;
    lesson.current.parentElement.scrollTop = 0;
  }, [selection, mode]);
  useLayoutEffect(() => {
    const pane = lesson.current;
    if (!animated || pane.scrollHeight <= pane.clientHeight) return;
    const current = pane.querySelector('[aria-current="step"]').getBoundingClientRect();
    const bounds = pane.getBoundingClientRect();
    if (current.bottom > bounds.bottom) pane.scrollTop += current.bottom - bounds.bottom + 12;
    else if (current.top < bounds.top) pane.scrollTop += current.top - bounds.top - 12;
  }, [animated, phase, selection]);
  const step = delta => select(ANATOMY_ORGANS[(index + delta + count) % count].id);

  return (
    <div className="atlas" data-expanded={expanded || undefined}>
      <header className="atlas-header">
        <h2><ScanHeart size={24}/> Human anatomy</h2>
        {labsNav}
        <label className="atlas-picker">
          <ListFilter size={17}/>
          <select aria-label="Choose an organ" value={simulating ? "cycle-" + selection : selection}
            onChange={event => {
              const id = event.target.value;
              if (id.startsWith("cycle-")) simulate(id.slice(6));
              else select(id);
            }}>
            {status === "ready" && <optgroup label="Live simulators">
              {Object.entries(cycles).map(([id, info]) =>
                <option key={id} value={"cycle-" + id}>{info.title}</option>)}
            </optgroup>}
            {Array.from(bySystem, ([system, entries]) => (
              <optgroup key={system} label={system + " system"}>
                {entries.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </optgroup>
            ))}
          </select>
          <ChevronDown size={15}/>
        </label>
        <AtlasButton label={expanded ? "Restore size" : "Expand lab"} onClick={() => setExpanded(!expanded)}>
          {expanded ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}
        </AtlasButton>
        <AtlasButton label="Close anatomy lab" onClick={onClose}><X size={20}/></AtlasButton>
      </header>
      <div className="atlas-content">
        <OrganViewer organ={organ} select={select} mode={mode} setMode={setMode} status={status} setStatus={setStatus}
          player={player} phase={phase} setPhase={setPhase} setPlaying={setPlaying} jump={i => jump(i,playing)}
          simulation={simulation}/>
        <aside className="atlas-lesson" aria-label="Organ details" ref={lesson}>
          <div className="atlas-stepper">
            <span>{organ.system} system</span>
            <small>{index + 1} / {count}</small>
            <AtlasButton label="Previous organ" onClick={() => step(-1)}><ChevronLeft size={17}/></AtlasButton>
            <AtlasButton label="Next organ" onClick={() => step(1)}><ChevronRight size={17}/></AtlasButton>
          </div>
          <div>
            <div className="atlas-title">
              <h3 aria-live="polite">{organ.name}</h3>
              {status === "ready" && <AtlasButton label={mode === "isolated" ? "Show full model" : "Isolate organ"}
                onClick={() => setMode(mode === "isolated" ? "body" : "isolated")}>
                {mode === "isolated" ? <><Globe2 size={16}/>Full model</> : <><Focus size={16}/>Isolate</>}
              </AtlasButton>}
            </div>
            {cycles[selection] && status === "ready" && <div className="atlas-modes">
              <AtlasButton label={simulating || animated ? "Guided lesson" : "Play animation"} aria-pressed={animated}
                onClick={() => jump(0, true)}><Play size={14}/>Guided lesson</AtlasButton>
              <AtlasButton label={cycles[selection].title} aria-pressed={simulating}
                onClick={() => simulate(selection)}><Activity size={16}/>{cycles[selection].title}</AtlasButton>
            </div>}
            {simulating ? <CycleLesson {...simulation}/> : <>
            <p>{organ.description}</p>
            {selection === "thyroid" && <small>Schematic model</small>}
            {!cycles[selection] && !animated && status === "ready" && <AtlasButton label="Play animation" onClick={() => jump(0,true)}>
              <Play size={14} fill="currentColor"/>Watch how it works
            </AtlasButton>}
            <h4>How it works</h4>
            <ol>{organ.steps.map((text,i) => (
              <li key={text} aria-current={animated && phase === i ? "step" : undefined}>
                <button type="button" disabled={status !== "ready"} onClick={() => jump(i,animated ? playing : !prefersStill())}>
                  <strong>{organ.phases[i]}</strong>{text}
                </button>
              </li>
            ))}</ol>
            <a className="atlas-reading" href={organ.source.url} target="_blank" rel="noreferrer">
              {organ.source.label} <ArrowUpRight size={15}/>
            </a>
            </>}
          </div>
          <div className="atlas-foot">
            <span>{simulating ? "Illustrative cycle · Independent settings" :
              animated ? "Illustrative paths · Time and scale adjusted" : "Selection shows through other organs"}</span>
            <Credits />
          </div>
        </aside>
      </div>
    </div>
  );
}
