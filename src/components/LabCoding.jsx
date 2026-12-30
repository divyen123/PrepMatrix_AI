import { useEffect, useRef, useState } from "react";
import { ArrowRight, Braces, CheckCheck, Code2, LoaderCircle, Play, RotateCcw, Square } from "lucide-react";
import { createCodeMatrixBrowserRun } from "../utils/codeMatrixRuntime.js";
import { actionText, missionInputs, missionProgram, missionStarter, readMissionRun } from "../utils/labMissionCode.js";
import { makeMission } from "../utils/labMissions.js";
import CodeMatrixEditor from "./CodeMatrixEditor";
import LabTransport from "./LabTransport";
import LabMissionStage from "./LabMissionStage";
import LabMentor from "./LabMentor";
import "./LabCoding.css";

const noDiagnostics = [];

function Inputs({ problem, language, state }) {
  const format = value => language === "python" ? JSON.stringify(value).replaceAll("null", "None") : JSON.stringify(value);
  const current = state.path ? { path: state.path, cost: state.cost } : {
    values: state.values,
    ...(state.next ? { successors: state.next.map(i => state.values[i] ?? null) } : {}),
    ...(state.arrivals ? { arrivals: state.arrivals } : {}),
    ...(state.split != null ? { split: state.split } : {}),
    ...(state.results ? { probe: state.probe, candidate: state.candidate, results: state.results } : {}),
    ...(state.clock != null ? { clock: state.clock, wait: state.wait, missed: state.missed } : {}),
    ...(state.low != null ? { low: state.low, high: state.high } : {}),
    ...(state.output.length ? { output: state.output } : {}),
  };
  return <details className="lab-inputs">
    <summary>Program inputs &amp; board state</summary>
    <small>Initial variables</small>
    {Object.entries(missionInputs(problem)).map(([name, value]) => <code key={name}>{name} = {format(value)}</code>)}
    <small>Current board</small>
    {Object.entries(current).map(([name, value]) => <code key={name}>{name} = {format(value)}</code>)}
  </details>;
}

export default function LabCoding({ m, drafts, setDrafts, board, setLanguage, record, advance, progress, review, setReview, fullscreen }) {
  const { language } = board;
  const key = [m.id, ...(m.size ? [m.variant, m.size, m.seed] : []), language].join(".");
  const source = review ? review.map(action => actionText(action, language)).join("\n") : drafts[key] ?? missionStarter(m, language);
  const [run, setRun] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [step, setStep] = useState(0);
  const [stopLine, setStopLine] = useState("");
  const [cases, setCases] = useState([]);
  const [variant, setVariant] = useState(null);
  const [assisted, setAssisted] = useState(false);
  const task = useRef(null);
  const lineCount = source.split("\n").length;
  const problem = variant ?? m;
  const last = (run?.frames.length || 1) - 1;
  const frame = run?.frames[step];
  const state = frame?.state ?? problem.initial;
  const complete = run?.complete && step === last;
  const commands = Object.entries(m.commands).map(([name, args]) => name + "(" + args.join(", ") + ")");
  useEffect(() => () => task.current?.cancel(), []);
  useEffect(() => {
    if (!playing || !run) return;
    const timer = setTimeout(() => {
      const next = step + 1;
      setStep(next);
      if (next >= last || (stopLine && run.frames[next].line === Number(stopLine))) setPlaying(false);
    }, 1050 / speed);
    return () => clearTimeout(timer);
  }, [last, playing, speed, step, run, stopLine]);
  function stop() {
    task.current?.cancel();
    task.current = null;
    setBusy(false);
    setPlaying(false);
  }
  function clear() {
    stop();
    setStep(0);
    setRun(null);
    setError("");
    setCases([]);
  }
  function edit(value) {
    clear();
    setDrafts(all => ({ ...all, [key]: value }));
  }
  function replay(test, autoplay = true) {
    const { input, trace } = test;
    setVariant(input === m ? null : input);
    setRun(trace);
    setStep(0);
    const playNow = autoplay && trace.frames.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPlaying(playNow);
    if (!playNow) setStep(trace.frames.length - 1);
  }
  async function execute(all = false) {
    if (task.current || !source.trim()) return;
    clear();
    setBusy(true);
    const extra = offset => makeMission(m.id, m.seed + offset, m.hard, m.size ? { size: m.size, variant: m.variant } : null);
    const tests = all ? [m, extra(137), extra(791)] : [problem];
    const results = [];
    try {
      for (const input of tests) {
        const code = missionProgram(input, language, source);
        // Fast programs finish before a frame can be drawn. For slower ones,
        // show verified moves as they arrive, then keep the final trace for replay.
        let firstOutput, streamed = 0;
        const runner = createCodeMatrixBrowserRun({ language, code, onEvent: event => {
          if (all || stopLine || event.type !== "output" || task.current !== runner) return;
          firstOutput ??= performance.now();
          if (performance.now() - firstOutput < 160) return;
          const stdout = event.result.stdout;
          const partial = readMissionRun(input, { stdout: stdout.slice(0, stdout.lastIndexOf("\n") + 1), status: "success" }, lineCount, language);
          if (partial.frames.length <= streamed + 1) return;
          streamed = partial.frames.length - 1;
          setRun({ ...partial, complete: false, error: "" });
          setStep(streamed);
        } });
        task.current = runner;
        const result = await runner.promise;
        if (task.current !== runner) return;
        task.current = null;
        const trace = readMissionRun(input, result, lineCount, language);
        results.push({ input, trace, streamed });
        if (all) setCases([...results]);
        if (result.status !== "success") break;
      }
      const selected = results.find(test => !test.trace.complete) || results[0];
      replay(selected, !selected.streamed);
      const baseline = results.find(test => test.input === m)?.trace;
      if (!review && baseline?.complete) {
        const passedAll = all && results.length === tests.length && results.every(test => test.trace.complete);
        record({ id: m.id, mode: "code", stars: 1 + Number(baseline.optimal && !assisted) + Number(passedAll) });
      }
    } catch (reason) {
      setError(reason.message);
    }
    setBusy(false);
  }
  function seek(next) {
    setPlaying(false);
    setStep(next);
  }
  function play() {
    if (step === last) setStep(0);
    setPlaying(!playing);
  }
  return <div className="pl-content mission-layout mission-coding">
    <LabMissionStage key={problem.seed} {...{ m: problem, state, complete, fullscreen }} {...board}
      message={frame?.message || "Run your code to replay each board command."} error={frame?.failed ? frame.message : ""}>
      <LabTransport {...{ step, last, playing, speed, setSpeed, play, seek }} reset={() => seek(0)} disabled={!last || busy}/>
    </LabMissionStage>
    <aside className="mission-panel lab-program">
      <header className="mission-info">
        <div className="mission-type"><Code2 size={16}/>CodeMatrix<span>{progress.records[m.id + ".code"] ? "Cleared" : "40 XP"}</span></div>
        <h3>{m.game}</h3><p>{problem.task}</p>
      </header>
      <div className="lab-editor">
        <div className="pl-code-header">
          <select aria-label="Coding language" value={language} disabled={busy} onChange={e => { clear(); setLanguage(e.target.value); }}>
            <option value="python">Python</option><option value="javascript">JavaScript</option>
          </select>
          <button className="pl-btn pl-quiet" aria-label="Restore starter" title="Restore starter"
            onClick={() => edit(missionStarter(m, language))} disabled={busy || !!review}><RotateCcw size={14}/></button>
          <button className="pl-btn pl-run" disabled={!busy && !source.trim()} onClick={() => busy ? clear() : execute()}>
            {busy ? <Square size={13}/> : <Play size={13} fill="currentColor"/>}{busy ? "Stop" : "Run code"}
          </button>
        </div>
        <div className="lab-api">
          <div><Braces size={14}/>{commands.map(name => <code key={name}>{name}</code>)}</div>
          {problem.initial.split != null && <small>Lane A = 0, B = 1. The first split items form A. The rest form B.</small>}
          {review ? <div className="lab-review"><small id="code-matrix-editor-help">Your Play moves · Run to replay</small>
            <button className="pl-btn" onClick={() => { clear(); setReview({ mission: m, actions: null }); }}>My draft</button></div> :
          <small id="code-matrix-editor-help">Commands animate the board. Inputs stay unchanged. Ctrl / ⌘ + Enter runs.</small>}
          <Inputs {...{ problem, language, state }}/>
        </div>
        <CodeMatrixEditor key={key + !!review} readOnly={!!review} value={source} language={language} forceDark onChange={edit} diagnostics={noDiagnostics}
          onLimit={() => setError("Code limit reached.")} onRun={() => execute()} replayLine={frame?.line || 0}/>
        <div className="lab-code-step">
          <samp>{frame?.action ? actionText(frame.action, language) : "Step " + step + " / " + last}</samp>
          <label title="Pause replay when this line issues a board command">Pause at line <input type="number" min="1" max={lineCount} placeholder="–"
            value={stopLine} onChange={event => setStopLine(event.target.value)}/></label>
        </div>
      </div>
      <div className="lab-run-feedback" aria-live="polite">
        {busy ? <strong><LoaderCircle className="lab-spin" size={15}/>Running in CodeMatrix…</strong> :
          error || run?.error ? <p role="alert">{error || run.error}</p> :
          run ? <strong><CheckCheck size={16}/>Goal passed · {last} moves{run.optimal ? " · Optimal" : ""}</strong> :
          <small>Complete the sequence to pass the objective and aim for {problem.budget} moves.</small>}
        {run?.output && <pre>{run.output}</pre>}
        {cases.length > 0 && <div className="lab-cases">
          {cases.map((test, i) => <button key={test.input.seed} disabled={busy} className="pl-btn"
            aria-pressed={test.input === problem} data-passed={test.trace.complete} onClick={() => replay(test)}>
            {test.trace.complete ? "✓" : "×"} Case {i + 1}</button>)}
        </div>}
        {busy && cases.length > 0 && <small>{cases.length} / 3 checked</small>}
        {!busy && !review && (run?.complete || variant || cases.length > 0) && <>
          <div>
            <button className="pl-btn" onClick={() => execute(true)}>Test 3 inputs</button>
            {variant && <button className="pl-btn" onClick={() => { clear(); setVariant(null); }}>Original input</button>}
            {progress.records[m.id + ".code"] && <button className="pl-btn pl-run" onClick={advance}>Challenge<ArrowRight size={15}/></button>}
          </div>
          <small>Earn stars for solving the original board, doing it optimally without hints and passing all three inputs.</small>
        </>}
      </div>
      {!review && !run?.complete && !busy && <LabMentor key={step} m={problem} state={state} onHint={() => setAssisted(true)}/>}
    </aside>
  </div>;
}
