import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Boxes, ChartColumn, ChevronLeft, ChevronRight, Crosshair, FileCode2, Layers3, Lightbulb, LoaderCircle, Maximize2, Minimize2, MousePointer2,
  Orbit, Play, RotateCcw, Square, Table2, Terminal, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { createCodeMatrixBrowserRun } from "../utils/codeMatrixRuntime.js";
import { traceProgram, readCodeTrace } from "../utils/labCodeTrace.js";
import { visualExamples } from "../utils/labVisualExamples.js";
import {
  buildSeries, chooseVariable, CONSOLE, displayValue, lineSummary, nextPrediction, PAGE_SIZE, samplePointers,
} from "../utils/labVisualData.js";
import CodeMatrixEditor from "./CodeMatrixEditor";
import LabTransport from "./LabTransport";
import { createValueScene } from "./labValueScene.js";
import useBoardFullscreen from "./useBoardFullscreen";
import "./LabCoding.css";
import "./LabVisualizer.css";

const diagnostics = [];
const blank = { line: 0, scope: "main", variables: {}, output: "" };
const idle = { frames: [blank], output: "", error: "" };

function Predict({ series, step, name, trace, pause, seek }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(null);
  const question = !trace.truncated && nextPrediction(series, step, name);
  if (!question) return null;
  const { label, next, choices, answer } = question;
  if (!open) return <button className="pl-btn lv-predict" onClick={() => { pause(); setOpen(true); }}>
    <Lightbulb size={14}/>Predict</button>;
  return <div className="lv-quiz">
    <strong>What will {label} hold after line {trace.frames[next].line} at step {next + 1}?</strong>
    <div>{choices.map(value => <button key={value} className="pl-btn" aria-pressed={choice === value}
      data-incorrect={choice === value && choice !== answer} onClick={() => setChoice(value)}>{value}</button>)}
      <button className="pl-btn pl-run" onClick={() => seek(next)}>Show step<ChevronRight size={14}/></button>
    </div>
    <small role="status">{choice === null ? "Pick a value to check your prediction." :
      choice === answer ? "Correct! Show the step to see why." : "Try again or reveal this step."}</small>
    <button aria-label="Close prediction" className="pl-btn pl-quiet" onClick={() => { setOpen(false); setChoice(null); }}><X size={15}/></button>
  </div>;
}

function DataStage({ series, step, name, pointers, pause, busy, empty, trace, seek }) {
  const [fallback, setFallback] = useState(false);
  const [table, setTable] = useState(false);
  const [vertical, setVertical] = useState(null);
  const [page, setPage] = useState(null);
  const [picked, setPicked] = useState(null);
  const [displayed, setDisplayed] = useState(name);
  if (displayed !== name) {
    setDisplayed(name);
    setPicked(null);
    setPage(null);
  }
  const host = useRef(null);
  const view = useRef(null);
  const handler = useRef(null);
  const cells = series[step];
  const pages = Math.max(1, Math.ceil(cells.length / PAGE_SIZE));
  // Follow the current index on longer boards until a student chooses a page.
  const follow = Math.max(0, picked ?? pointers.points[0] ?? 0);
  const start = Math.min(page ?? Math.floor(follow / PAGE_SIZE), pages - 1) * PAGE_SIZE;
  const visible = useMemo(() => cells.slice(start, start + PAGE_SIZE), [cells, start]);
  const flat = table || fallback;
  const selected = cells[picked];
  const caption = name === CONSOLE ? "Output" : name;
  const stack = vertical ?? name === "stack";
  const capacity = stack ? Math.min(PAGE_SIZE, Math.max(1, ...series.map(items => items.length))) : 0;

  function pick(index) {
    pause();
    setPicked(current => current === index ? null : index);
  }
  useLayoutEffect(() => {
    handler.current = i => pick(i === null ? null : start + i);
  });
  useLayoutEffect(() => {
    if (flat) return;
    try {
      view.current = createValueScene(host.current, i => handler.current(i), () => setFallback(true));
    } catch { setFallback(true); }
    return () => { view.current?.dispose(); view.current = null; };
  }, [flat]);
  useLayoutEffect(() => {
    view.current?.update(visible, name, picked, pointers, capacity);
  }, [visible, name, picked, pointers, flat, capacity]);

  return <div className="lv-stage">
    <div className="lv-bar">
      <strong title={caption}>{caption}</strong>
      <span>{cells.length} {cells.length === 1 ? "value" : "values"}</span>
      {!flat && <>
        <button className="pl-btn pl-quiet" title={stack ? "Show columns" : "Show stack"}
          aria-label={stack ? "Show columns" : "Show stack"} onClick={() => setVertical(!stack)}>
          {stack ? <ChartColumn size={16}/> : <Layers3 size={16}/>}
        </button>
        <button className="pl-btn pl-quiet" aria-label="Zoom out" title="Zoom out" onClick={() => view.current.zoom(.85)}><ZoomOut size={16}/></button>
        <button className="pl-btn pl-quiet" aria-label="Zoom in" title="Zoom in" onClick={() => view.current.zoom(1.18)}><ZoomIn size={16}/></button>
        <button className="pl-btn pl-quiet" aria-label="Reset camera" title="Reset camera" onClick={() => view.current.reset()}><Crosshair size={16}/></button>
      </>}
      {!fallback && <button className="pl-btn" onClick={() => setTable(!table)}>
        {table ? <><Boxes size={15}/>3D</> : <><Table2 size={15}/>Table</>}
      </button>}
    </div>
    <div className="lv-viewport">
      {flat ? <div className="lv-flat" key="flat">
        {visible.map(cell => <button className="pl-btn" key={cell.index} data-new={cell.changed}
          aria-pressed={cell.index === picked} onClick={() => pick(cell.index)}>
          <small>{displayValue(cell.label, 10)}</small>{displayValue(cell.value, 18)}</button>)}
      </div> : <div className="lv-canvas" key="webgl" ref={host}/>}
      {(!cells.length || busy) && <div className="lv-empty">
        {busy ? <><LoaderCircle className="lv-spinner" size={24}/>Tracing your program…</> :
        <><Boxes size={29}/>{empty || (name === CONSOLE ? "Nothing printed at this step." : "This collection is empty.")}</>}
      </div>}
      {pages > 1 && <div className="lv-pages">
        <button className="pl-btn" aria-label="Previous values" disabled={!start} onClick={() => { setPicked(null); setPage(start / PAGE_SIZE - 1); }}><ChevronLeft size={15}/></button>
        {start + 1}–{start + visible.length} of {cells.length}
        <button className="pl-btn" aria-label="Next values" disabled={start + PAGE_SIZE >= cells.length} onClick={() => { setPicked(null); setPage(start / PAGE_SIZE + 1); }}><ChevronRight size={15}/></button>
      </div>}
    </div>
    <div className="lv-inspect">
      {selected ? <>
        <MousePointer2 size={14}/><code title={displayValue(selected.value, 512)}>
          {caption}{selected.label !== name && "[" + selected.label + "]"} = {selected.previous !== undefined && selected.changed && displayValue(selected.previous, 20) + " → "}{displayValue(selected.value, 62)}
        </code>
        <button className="pl-btn pl-quiet" aria-label="Clear inspected value" onClick={() => setPicked(null)}><X size={15}/></button>
      </> : <>
        {flat ? <Table2 size={14}/> : <Orbit size={14}/>}
        {fallback ? "WebGL unavailable · Select a cell to inspect it" : flat ? "Select a value to inspect it" : "Drag to orbit · Select a value to inspect"}
        <Predict key={name + step} {...{ series, step, name, trace, pause, seek }}/>
      </>}
    </div>
  </div>;
}

function Variables({ frame, focus, select, before }) {
  return <div className="lv-variables">
    <div><strong>Variables</strong><span>{frame.scope === "main" ? "Main scope" : frame.scope + "()"}</span></div>
    <div>{Object.entries(frame.variables).map(([name, value]) => {
      const text = displayValue(value, 220);
      return <button className="pl-btn" key={name} aria-pressed={focus === name} title={name + " = " + text}
        data-changed={!!before && JSON.stringify(before.variables[name]) !== JSON.stringify(value)} onClick={() => select(name)}>
        <b>{name}</b><samp>{displayValue(value, 30)}</samp>
      </button>;
    })}
    {!Object.keys(frame.variables).length && <small>Assigned variables appear here. Select one to follow it.</small>}</div>
  </div>;
}

export default function LabVisualizer({ sample, setSample, language, setLanguage, drafts, setDrafts }) {
  const { expanded, board, button, toggle } = useBoardFullscreen();
  const example = visualExamples[sample];
  const key = "visual." + sample + "." + language;
  const source = drafts[key] ?? example[language];
  const demo = source === example[language] && sample !== "custom";
  const [prepare] = useState(demo);
  const [trace, setTrace] = useState(idle);
  const [busy, setBusy] = useState(prepare);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pin, setPin] = useState(null);
  const [breakpoint, setBreakpoint] = useState(0);
  const [stdin, setStdin] = useState("");
  const task = useRef(null);
  const consoleBox = useRef(null);
  const last = trace.frames.length - 1;
  const frame = trace.frames[step];
  const before = trace.frames[step - 1];
  const focus = chooseVariable(frame, pin, demo ? example.focus : null);
  const series = useMemo(() => buildSeries(trace.frames, focus), [trace.frames, focus]);
  const pointers = useMemo(() => samplePointers(demo && focus === example.focus ? sample : "", frame, focus),
    [demo, focus, example, frame, sample]);
  const codeLine = source.split("\n")[frame.line - 1]?.trim();
  const run = useCallback(async (code, input, autoplay, stopAt = 0) => {
    if (task.current || !code.trim()) return;
    setPlaying(false);
    setStep(0);
    setTrace(idle);
    setPin(null);
    setError("");
    setBusy(true);
    let runner;
    try {
      runner = createCodeMatrixBrowserRun({ code: traceProgram(code, language), input, language });
      task.current = runner;
      const result = await runner.promise;
      if (task.current !== runner) return;
      const data = readCodeTrace(result, language);
      if (!data.frames.length) data.frames = [{ ...blank, output: data.output }];
      setTrace(data);
      setError(data.error || "");
      if (autoplay && !data.error && !matchMedia("(prefers-reduced-motion: reduce)").matches && data.frames.length > 1) {
        setPlaying(data.frames[0].line !== stopAt);
      } else if (data.error) {
        setStep(data.frames.length - 1);
      }
    } catch (reason) {
      setError(reason.message);
    } finally {
      if (!runner || task.current === runner) {
        task.current = null;
        setBusy(false);
      }
    }
  }, [language]);

  const stop = useCallback(() => {
    task.current?.cancel();
    task.current = null;
    setBusy(false);
    setPlaying(false);
  }, []);
  // Only prepare the built-in sample automatically. Student edits and restored
  // drafts never run until the student explicitly requests execution.
  useEffect(() => {
    if (prepare) run(example[language], "", false);
    return () => { task.current?.cancel(); task.current = null; };
  }, [run, prepare, example, language]);

  useEffect(() => {
    if (!playing) return;
    const timeout = setTimeout(() => {
      const next = Math.min(last, step + 1);
      setStep(next);
      if (next === last || trace.frames[next].line === breakpoint) setPlaying(false);
    }, 900 / speed);
    return () => clearTimeout(timeout);
  }, [trace, playing, step, last, speed, breakpoint]);
  useEffect(() => {
    if (consoleBox.current) consoleBox.current.scrollTop = consoleBox.current.scrollHeight;
  }, [frame.output]);

  function invalidate() {
    stop();
    setTrace(idle);
    setStep(0);
    setError("");
    setPin(null);
  }
  function edit(value) {
    invalidate();
    setDrafts(current => ({ ...current, [key]: value }));
    if (breakpoint > value.split("\n").length) setBreakpoint(0);
  }
  function seek(index) {
    setPlaying(false);
    setStep(index);
  }
  function play() {
    if (step === last) setStep(0);
    setPlaying(!playing);
  }
  function watch(name) {
    setPin(name === pin ? null : name);
    if (name === CONSOLE && !frame.output) {
      const first = trace.frames.findIndex(f => f.output);
      if (first >= 0) seek(first);
    }
  }
  const execute = () => run(source, stdin, true, breakpoint);
  const ready = trace !== idle;
  const message = !ready ? busy ? "Collecting steps in CodeMatrix…" : "Run your code to inspect each step." :
    !frame.line ? "No line events captured." : lineSummary(before, frame, codeLine || "");
  return <div className="pl-content lv-layout">
    <section ref={board} className="lv-view" aria-label="3D code visualizer" data-board-expanded={expanded || undefined}>
      <header className="lv-heading">
        <div><Boxes size={18}/>3D code visualizer</div>
        <select aria-label="Example program" value={sample} onChange={e => setSample(e.target.value)}>
          {Object.entries(visualExamples).map(([id, ex]) => <option key={id} value={id}>{ex.title}</option>)}
        </select>
        <button ref={button} type="button" className="pl-btn pl-quiet"
          aria-label={expanded ? "Exit fullscreen visualizer" : "Fullscreen visualizer"}
          title={expanded ? "Exit fullscreen visualizer" : "Fullscreen visualizer"}
          aria-pressed={expanded} onClick={toggle}>
          {expanded ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}
        </button>
      </header>
      <DataStage {...{ series, step, pointers, busy, trace, seek }} name={focus} pause={() => setPlaying(false)}
        empty={!ready ? error ? "Fix the error and run again." : "Enter a program and run it to see values here." : ""}/>
      <div className="lv-explanation" role="status">
        <div><strong>{frame.line ? "Line " + frame.line : "Ready"}</strong><span>{message}</span></div>
        {ready && <small>Step {step + 1} / {last + 1}</small>}
      </div>
      <LabTransport {...{ step, last, speed, setSpeed, play, playing, seek }} reset={() => seek(0)} disabled={!last || busy}/>
      <Variables frame={frame} before={before} focus={focus} select={watch}/>
    </section>
    <aside className="lv-source" aria-label="Visualizer editor">
      <div className="lab-editor">
        <div className="pl-code-header">
          <FileCode2 size={16}/>
          <select aria-label="Visualizer language" value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="python">Python</option><option value="javascript">JavaScript</option>
          </select>
          {sample !== "custom" && <button className="pl-btn pl-quiet" title="Restore example" aria-label="Restore example"
            onClick={() => { edit(example[language]); setBreakpoint(0); setStdin(""); run(example[language], "", false); }}><RotateCcw size={15}/></button>}
          <button className="pl-btn pl-run" onClick={busy ? stop : execute} disabled={!busy && !source.trim()}>
            {busy ? <Square size={14}/> : <Play size={13} fill="currentColor"/>}{busy ? "Stop" : "Run & visualize"}
          </button>
        </div>
        <CodeMatrixEditor value={source} language={language} forceDark onChange={edit} onRun={execute} diagnostics={diagnostics}
          onLimit={() => setError("Code limit reached.")} replayLine={frame.line}
          breakpoint={breakpoint} onBreakpoint={setBreakpoint}/>
        <div className="lab-code-step">
          <small id="code-matrix-editor-help">{breakpoint ? "Pause on line " + breakpoint : "Click a line number to pause there"}</small>
          <label>Pause at line<input type="number" min="1" max={source.split("\n").length} value={breakpoint || ""} placeholder="–"
            onChange={e => setBreakpoint(Math.max(0, Math.min(source.split("\n").length, Math.trunc(Number(e.target.value)))))}/></label>
        </div>
      </div>
      <details className="lv-input"><summary>Standard input</summary>
        <textarea aria-label="Standard input" rows={2} value={stdin} onChange={e => { invalidate(); setStdin(e.target.value); }} placeholder="One input per line"/>
      </details>
      <section className="lv-console">
        <div><strong><Terminal size={15}/>Output</strong>
          <button className="pl-btn" disabled={!trace.output} aria-pressed={focus === CONSOLE && !!trace.output}
            onClick={() => watch(CONSOLE)}><Boxes size={14}/>{pin === CONSOLE ? "Follow variables" : "Show in 3D"}</button>
        </div>
        {error && <pre role="alert">{error}</pre>}
        {trace.truncated && <small>Long trace · Intermediate steps may be omitted. Breakpoints apply to recorded steps.</small>}
        {frame.output ? <pre ref={consoleBox}>{frame.output}</pre> : !error && <small>
          {trace.output ? "Step forward to see output, or jump to it with Show in 3D." : "Printed values appear here as you step."}
        </small>}
      </section>
      <div className="lv-lesson"><Lightbulb size={17}/><div>
        <p>{demo ? example.lesson : visualExamples.custom.lesson}</p>
        <details><summary>Try an experiment</summary><p>{example.experiment}</p></details>
        <details><summary>What gets traced?</summary><p>Use short, self-contained programs. Inspect up to 200 recorded steps, 16 variables and the first 24 items of a collection. Nested values are previews. Output shows a printed list or the latest 64 lines. Ctrl / ⌘ + Enter runs the editor.</p></details>
      </div></div>
    </aside>
  </div>;
}

