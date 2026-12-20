import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Box, ChartNoAxesColumn, Check, ChevronLeft, ChevronRight, Code2, Copy, Crosshair, Info,
  Layers3, Link2, ListStart, Maximize2, Minimize2, MousePointer2, Pause, Play, RotateCcw, Shuffle, X,
} from "lucide-react";
import { buildTrace, LABS } from "../utils/placementLab.js";
import { dataIssue, inspectPart, trackPart } from "../utils/placementInspector.js";
import { stateAt } from "./placementLabModel.js";

const Scene = lazy(() => import("./PlacementLabScene"));
const icons = { stack: Layers3, queue: ListStart, linked: Link2, sorting: ChartNoAxesColumn };
const descriptions = { stack: "Last in, first out", queue: "First in, first out", linked: "One link per node", sorting: "Ascending order" };

function prepare(labId, operation, values, input) {
  const data = labId === "sorting" ? input.array.split(",").map(Number) : values;
  return { operation, input, trace: buildTrace(labId, data, operation.id, input), step: 0, selected: null };
}

function initialSession(id) {
  const { initial, operations } = LABS[id];
  return prepare(id, operations[0], initial, { value: "42", index: "1", array: initial.join(", ") });
}

function atStep(session, step) {
  const { frames } = session.trace;
  const selected = trackPart(session.selected, frames[session.step], frames[step]);
  return { ...session, step, selected };
}

function quantity(n, noun) {
  return n + " " + noun + (n === 1 ? "" : "s");
}

function pythonTokens(line) {
  return line.split(/("[^"]*"|\b(?:from|import|for|in|if|else|not|is|raise|class|def|while|None|return|break)\b|\b(?:len|range|reversed|print|deque|Node)\b|\b\d+\b)/gu)
    .map((text, i) => {
      if (!(i % 2)) return text;
      const color = text.startsWith('"') ? "string" : /^\d/u.test(text) ? "number"
        : /^(len|range|reversed|print|deque|Node)$/u.test(text) ? "call" : "keyword";
      return <span key={i} className={"pl-" + color}>{text}</span>;
    });
}

function CodePanel({ trace, frame }) {
  const code = useRef(null);
  const [copied, setCopied] = useState("");
  useLayoutEffect(() => {
    const box = code.current;
    const line = box.children[frame.line - 1];
    const centerLine = () => { box.scrollTop = line.offsetTop - (box.clientHeight - line.offsetHeight) / 2; };
    centerLine();
    const observer = new ResizeObserver(centerLine);
    observer.observe(box);
    return () => observer.disconnect();
  }, [trace, frame.line]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(trace.code.join("\n"));
      setCopied("Copied");
    } catch {
      setCopied("Select code to copy");
    }
  }

  return (
    <section className="pl-code" aria-label="Python code">
      <div className="pl-code-header">
        <Code2 size={17} /> Python
        <button className="pl-btn pl-quiet" type="button" onClick={copy} aria-label="Copy Python code">
          {copied === "Copied" ? <Check size={15}/> : <Copy size={15}/>} {copied || "Copy"}
        </button>
      </div>
      <pre ref={code} tabIndex={0} aria-label="Python example">{trace.code.map((line, index) => (
        <code key={index} data-line={index + 1} aria-current={frame.line === index + 1 ? "step" : undefined}>
          {pythonTokens(line)}
        </code>
      ))}</pre>
      <div className="pl-output"><span>Output</span><samp>{frame.result ?? "—"}</samp></div>
    </section>
  );
}

function Diagram({ labId, frame, selected, onSelect }) {
  const part = (id, label, name, state) => <button type="button" className="pl-btn" aria-pressed={selected === id}
    aria-label={name} data-state={state}
    onClick={() => onSelect(id)}>{label}</button>;
  const items = frame.values.map((v, i) => (
    <Fragment key={frame.ids[i]}>
      {part("item:" + i, v, `Value ${v} at index ${i}`, stateAt(frame, i))}
      {labId === "linked" && part("link:" + i, "→", "Next pointer at index " + i, frame.links?.includes(i) ? "active" : undefined)}
    </Fragment>
  ));
  return (
    <div className="pl-diagram">
      <span>WebGL unavailable · Interactive diagram</span>
      <div className={labId}>
        {labId === "stack" && part("top", "Top")}
        {labId === "queue" && part("front", "Front")}
        {labId === "linked" && part("head", "Head")}
        {labId === "stack" ? items.reverse() : items}
        {labId === "queue" && part("rear", "Rear")}
        {labId === "linked" && part("null", "None")}
      </div>
    </div>
  );
}

function OperationControls({ labId, session, change, issue }) {
  const { input, operation } = session;
  const field = (key, label, minimum = 0) => (
    <label>{label}
      <input type="number" inputMode="numeric" min={minimum} max={99} step="1" value={input[key]}
        onChange={event => change(operation, { ...input, [key]: event.target.value })} />
    </label>
  );
  function shuffle() {
    const data = Array.from({ length: LABS.sorting.initial.length }, () => 1 + Math.floor(Math.random() * 99));
    change(operation, { ...input, array: data.join(", ") });
  }
  return (
    <div className="pl-operations">
      <div className="pl-options" role="group" aria-label={labId === "sorting" ? "Sorting algorithm" : "Operation"}>
        {LABS[labId].operations.map(op => (
          <button type="button" key={op.id} className="pl-btn" aria-pressed={op.id === operation.id}
            onClick={() => change(op, input)}>{op.label}</button>
        ))}
      </div>
      {operation.usesValue && field("value", "Value", 1)}
      {operation.usesIndex && field("index", "Index")}
      {labId === "sorting" && (
        <div className="pl-array">
          <label>Values<input type="text" value={input.array} placeholder="9, 6, 12"
            onChange={event => change(operation, { ...input, array: event.target.value })} /></label>
          <button type="button" className="pl-btn" onClick={shuffle} title="Randomize values" aria-label="Randomize values"><Shuffle size={16}/></button>
        </div>
      )}
      {issue && <span role="alert">{issue}</span>}
    </div>
  );
}

export default function PlacementLabs({ onClose }) {
  const [labId, setLabId] = useState("stack");
  const [sessions, setSessions] = useState(() => ({ stack: initialSession("stack") }));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [resetKey, setResetKey] = useState(0);
  const [flat, setFlat] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const session = sessions[labId];
  const { input, operation, trace, step, selected } = session;
  const lab = LABS[labId];
  const frame = trace.frames[step];
  const last = trace.frames.length - 1;
  const ended = step === last;
  const inspected = inspectPart(labId, frame, selected);
  const issue = dataIssue(labId, operation, input);
  const repeat = labId !== "sorting" && !["traverse", "peek", "front"].includes(operation.id);

  function update(next) {
    setSessions(current => ({ ...current, [labId]: next }));
  }
  function switchLab(id) {
    if (labId === id) return;
    setPlaying(false);
    setSessions(current => current[id] ? current : { ...current, [id]: initialSession(id) });
    setLabId(id);
    setResetKey(key => key + 1);
  }
  function change(op, fields) {
    setPlaying(false);
    update(dataIssue(labId, op, fields)
      ? { ...session, operation: op, input: fields }
      : prepare(labId, op, frame.values, fields));
  }
  function selectPart(id) {
    setPlaying(false);
    update({ ...session, selected: id });
  }
  function seek(next) {
    setPlaying(false);
    update(atStep(session, next));
  }
  function play() {
    if (issue) return;
    if (playing) return setPlaying(false);
    if (ended) update(repeat ? prepare(labId, operation, frame.values, input) : atStep(session, 0));
    setPlaying(true);
  }
  function reset() {
    setPlaying(false);
    update(initialSession(labId));
    setResetKey(key => key + 1);
  }
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setSessions(current => ({ ...current, [labId]: atStep(current[labId], step + 1) }));
      if (step + 1 >= last) setPlaying(false);
    }, (labId === "sorting" ? 950 : 1550) / speed);
    return () => clearTimeout(timer);
  }, [labId, playing, speed, step, last]);

  return (
    <div className="pl-shell" data-expanded={expanded || undefined}>
      <header className="pl-header">
        <h2><Box size={22} /> Interactive labs</h2>
        <nav aria-label="Choose a lab">
          {Object.entries(LABS).map(([id, info]) => {
            const Icon = icons[id];
            return <button type="button" key={id} className="pl-btn" aria-pressed={labId === id}
              onClick={() => switchLab(id)}><Icon size={16} />{info.title}</button>;
          })}
        </nav>
        <div>
          <button type="button" className="pl-btn pl-quiet pl-expand" onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? "Restore lab size" : "Expand labs"} title={expanded ? "Restore" : "Expand"}>
            {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
          <button type="button" className="pl-btn pl-quiet" aria-label="Close labs" title="Close labs" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
      </header>
      <div className="pl-content">
        <section className="pl-workbench" aria-label={lab.title + " simulation"}>
          <div className="pl-model">
            <div className="pl-model-bar">
              <div><strong>{lab.title}</strong><span>{descriptions[labId]}</span></div>
              <div>
                <span>{frame.stats ? quantity(frame.stats.comparisons, "comparison") + " · " + quantity(frame.stats.swaps, "swap")
                  : frame.values.length + " / " + lab.capacity + (labId === "linked" ? " nodes" : " slots")}</span>
                {!flat && <button type="button" className="pl-btn pl-quiet" onClick={() => setResetKey(k => k + 1)}
                  aria-label="Reset camera" title="Reset camera"><Crosshair size={17} /></button>}
              </div>
            </div>
            <div className="pl-stage">
              {flat ? <Diagram labId={labId} frame={frame} selected={selected} onSelect={selectPart} /> :
                <Suspense fallback={<div className="pl-loading">Preparing 3D model…</div>}>
                  <Scene labId={labId} frame={frame} capacity={lab.capacity} onSelect={selectPart}
                    selected={selected} resetKey={resetKey} onUnavailable={() => setFlat(true)} />
                </Suspense>}
            </div>
            <div className="pl-model-foot">
              <span><i />Active</span>
              {frame.stats && <><span><i />Comparing</span><span><i />Sorted</span></>}
              {!flat && <span className="pl-hint"><MousePointer2 size={13} /> Drag to rotate · Scroll to zoom</span>}
            </div>
          </div>
          <OperationControls labId={labId} session={session} change={change} issue={issue}/>
          <div className="pl-transport">
            <button type="button" className="pl-btn pl-run" onClick={play} disabled={!!issue}>
              {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              {playing ? "Pause" : ended ? (repeat ? "Run again" : "Replay") : step ? "Resume" : "Play"}
            </button>
            <button type="button" className="pl-btn" aria-label="Previous step" title="Previous step"
              onClick={() => seek(step - 1)} disabled={!step || !!issue}><ChevronLeft size={18} /></button>
            <button type="button" className="pl-btn" aria-label="Next step" title="Next step"
              onClick={() => seek(step + 1)} disabled={ended || !!issue}><ChevronRight size={18} /></button>
            <input aria-label="Go to step" type="range" min={0} max={last} value={step}
              aria-valuetext={`Step ${step + 1} of ${last + 1}`} disabled={!!issue}
              onChange={event => seek(Number(event.target.value))} />
            <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
              {[0.5, 1, 1.5, 2, 3].map(s => <option key={s} value={s}>{s}×</option>)}
            </select>
            <button type="button" className="pl-btn pl-quiet" aria-label="Reset lab" title="Reset lab" onClick={reset}>
              <RotateCcw size={17}/>
            </button>
          </div>
        </section>
        <aside className="pl-inspector" aria-label="Step by step">
          <div className="pl-explain" aria-live="polite">
            <div className="pl-counter"><span>Step {step + 1} of {last + 1}</span><span>Line {frame.line}</span></div>
            <h3>{frame.title}</h3><p>{frame.description}</p>
          </div>
          <CodePanel frame={frame} trace={trace}/>
          <section className="pl-detail" aria-live="polite" aria-label="Inspect a part">
            <h4><Info size={15}/>{selected ? inspected.title : "Inspect the model"}
              {selected && <button type="button" className="pl-btn pl-quiet" onClick={() => selectPart(null)} aria-label="Clear selection"><X size={15}/></button>}
            </h4>
            <p>{inspected.description}</p>
            {selected && <code>{inspected.code}</code>}
          </section>
        </aside>
      </div>
    </div>
  );
}
