import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Binary, Box, Cpu, ChartNoAxesColumn, Check, Code2, Copy, Info,
  Layers3, Link2, ListStart, Maximize2, Minimize2, MousePointer2, Network, Play, Shuffle, X,
} from "lucide-react";
import { buildTrace, LABS } from "../utils/placementLab.js";
import { javascriptExample } from "../utils/labExamples.js";
import CodeMatrixWindow from "./CodeMatrixWindow";
import { dataIssue, inspectPart, trackPart } from "../utils/placementInspector.js";
import { stateAt } from "./placementLabModel.js";
import { SUBJECTS } from "../utils/labMissions.js";
import { labScenarios } from "../utils/labScenarios.js";
import { labCalendar } from "../utils/labProgress.js";
import { algorithms, defaults } from "../utils/labAlgorithms.js";
import { exampleIds, visualSample } from "../utils/labAlgorithmPrograms.js";
import useLabProgress from "../hooks/useLabProgress.js";
import LabModes, { AlgorithmSelect, LabSelect } from "./LabModes";
import LabViewTools from "./LabViewTools";
import LabTransport from "./LabTransport";
import LabTopicGuide from "./LabTopicGuide";

const LabMission = lazy(() => import("./LabMission"));
const LabAlgorithm = lazy(() => import("./LabAlgorithm"));
const LiveGame = lazy(() => import("./live/LiveGame"));
const LabVisualizer = lazy(() => import("./LabVisualizer"));
const NetworkLab = lazy(() => import("./NetworkLab"));
const NetworkLessonSelect = lazy(() => import("./NetworkLab").then(module => ({ default: module.NetworkLessonSelect })));
const CodeMatrixPage = lazy(() => import("../pages/CodeMatrixPage"));
const Scene = lazy(() => import("./PlacementLabScene"));
const icons = { stack: Layers3, queue: ListStart, linked: Link2, sorting: ChartNoAxesColumn, networks: Network, search: Binary, cpu: Cpu };
const descriptions = { stack: "Last in, first out", queue: "First in, first out", linked: "One link per node", sorting: "Ascending order" };

const gestures = {
  stack: "Drag the top block out to pop",
  queue: "Drag the front item out to dequeue",
  linked: "Drag a node onto another to reorder",
  sorting: "Drag one bar onto another to swap",
};

function address(frame, id, linked) {
  const index = Number(id.split(":")[1]);
  return "0x" + (4096 + (linked ? Number(frame.ids[index]) * 16 : index * 4)).toString(16).toUpperCase();
}

function prepare(labId, operation, values, input) {
  const data = labId === "sorting" ? input.array.split(",").map(Number) : values;
  const trace = buildTrace(labId, data, operation.id, input);
  const js = javascriptExample(labId, operation.id, data, input);
  return { operation, input, trace, js, step: 0, selected: null };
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

function codeTokens(line) {
  return line.split(/("[^"]*"|\b(?:const|let|new|null|this|throw|from|import|for|in|if|else|not|is|raise|class|def|while|None|return|break)\b|\b(?:len|range|reversed|print|deque|Node|console|log|push|pop|shift)\b|\b\d+\b)/gu)
    .map((text, i) => {
      if (!(i % 2)) return text;
      const color = text.startsWith('"') ? "string" : /^\d/u.test(text) ? "number"
        : /^(len|range|reversed|print|deque|Node)$/u.test(text) ? "call" : "keyword";
      return <span key={i} className={"pl-" + color}>{text}</span>;
    });
}

function CodePanel({ example, frame, lineNumber, language, onLanguage, onExecute, disabled }) {
  const label = language === "python" ? "Python" : "JavaScript";
  const code = useRef(null);
  const [copied, setCopied] = useState("");
  useLayoutEffect(() => {
    const box = code.current;
    const line = box.children[lineNumber - 1];
    const centerLine = () => { box.scrollTop = line.offsetTop - (box.clientHeight - line.offsetHeight) / 2; };
    centerLine();
    const observer = new ResizeObserver(centerLine);
    observer.observe(box);
    return () => observer.disconnect();
  }, [example, lineNumber]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(example.join("\n"));
      setCopied("Copied");
    } catch {
      setCopied("Select code to copy");
    }
  }

  return (
    <section className="pl-code" aria-label={label + " code"}>
      <div className="pl-code-header">
        <Code2 size={17} />
        <select aria-label="Example language" value={language} onChange={event => onLanguage(event.target.value)}>
          <option value="python">Python</option>
          <option value="javascript">JavaScript</option>
        </select>
        <button className="pl-btn pl-quiet" type="button" onClick={copy} title={copied || "Copy code"} aria-label={"Copy " + label + " code"}>
          {copied === "Copied" ? <Check size={15}/> : <Copy size={15}/>}
        </button>
        <button className="pl-btn pl-run" type="button" disabled={disabled} onClick={onExecute} title="Open in CodeMatrix">
          <Play size={13} fill="currentColor"/> Execute
        </button>
      </div>
      <pre ref={code} tabIndex={0} aria-label={label + " example"}>{example.map((line, index) => (
        <code key={index} data-line={index + 1} aria-current={lineNumber === index + 1 ? "step" : undefined}>
          {codeTokens(line)}
        </code>
      ))}</pre>
      <div className="pl-output"><span>Output</span><samp>{frame.result ?? "—"}</samp></div>
    </section>
  );
}

function Diagram({ labId, frame, selected, onSelect, language }) {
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
        {labId === "linked" && part("null", language === "python" ? "None" : "null")}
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
      {labId !== "sorting" && <div className="pl-options" role="group" aria-label="Operation">
        {LABS[labId].operations.map(op => (
          <button type="button" key={op.id} className="pl-btn" aria-pressed={op.id === operation.id}
            onClick={() => change(op, input)}>{op.label}</button>
        ))}
      </div>}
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

export default function PlacementLabs({ onClose, academicProfileDataId }) {
  const [language, setLanguage] = useState("python");
  const [launch, setLaunch] = useState(null);
  const shell = useRef(null);
  const [mode, setMode] = useState("explore");
  const [lesson, setLesson] = useState("overview");
  const [subject, setSubject] = useState("stack");
  const [calendar, setCalendar] = useState(() => labCalendar());
  const [rounds, setRounds] = useState({});
  const [scenarioId, setScenarioId] = useState("");
  const [methods, setMethods] = useState(defaults);
  const [missions, setMissions] = useState(false);
  const live = mode === "play" && !missions;
  const hasMethods = !live && !!algorithms[subject] && !scenarioId && ["explore", "play", "challenge"].includes(mode);
  const isSimulator = mode === "explore" && lesson === "simulator";
  const showMethodSelect = hasMethods && !isSimulator;
  const algorithm = hasMethods && methods[subject];
  const { progress, status, retry, record: storeResult } = useLabProgress(academicProfileDataId);
  const [extraSample, setExtraSample] = useState(null);
  const selectedTopic = mode === "visualize" && extraSample ? extraSample : subject;
  const sample = visualSample(selectedTopic, methods[selectedTopic]);
  const simulator = subject === "networks" || !!LABS[subject];
  const [drafts, setDrafts] = useState({});
  const [review, setReview] = useState(null);
  const [networkSession, setNetworkSession] = useState({ id: "routing", message: "Hello", step: 0 });
  const [labId, setLabId] = useState("stack");
  const [sessions, setSessions] = useState(() => ({ stack: initialSession("stack") }));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [resetKey, setResetKey] = useState(0);
  const [flat, setFlat] = useState(false);
  const [world, setWorld] = useState(() => !window.matchMedia("(max-width: 650px)").matches);
  const [algorithmWorld, setAlgorithmWorld] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const session = sessions[labId];
  const { input, operation, trace, step, selected } = session;
  const lab = LABS[labId];
  const frame = trace.frames[step];
  const example = language === "python" ? trace.code : session.js.code;
  const lineNumber = language === "python" ? frame.line : session.js.lines[frame.stage];
  const explain = text => language === "python" ? text : text.replace(/\bNone\b/g, "null")
    .replace(/\bdeque\b/g, "JavaScript array");
  function execute() {
    setPlaying(false);
    setLaunch({ source: "lab", language, code: example.join("\n"),
      drafts: {python: trace.code.join("\n"), javascript: session.js.code.join("\n")},
      title: lab.title + " · " + operation.label, task: frame.description });
  }
  const last = trace.frames.length - 1;
  const ended = step === last;
  const inspected = inspectPart(labId, frame, selected);
  const issue = dataIssue(labId, operation, input);
  const repeat = labId !== "sorting" && !["traverse", "peek", "front"].includes(operation.id);

  function update(next) {
    setSessions(current => ({ ...current, [labId]: next }));
  }
  function showLesson(page) {
    shell.current.scrollTop = 0;
    setPlaying(false);
    setLesson(page);
  }
  function selectNetworkLesson(id) {
    shell.current.scrollTop = 0;
    setNetworkSession(current => ({ id, message: current.message, step: 0 }));
  }
  function navigate(nextMode, id, { scenario: nextScenario = "", page = "overview", view = "" } = {}) {
    if (view) setMissions(view === "missions");
    if (mode === nextMode && selectedTopic === id && scenarioId === nextScenario) return;
    setExtraSample(null);
    setScenarioId(nextScenario);
    setReview(null);
    if (!nextScenario) setCalendar(labCalendar());
    showLesson(page);
    setMode(nextMode);
    setSubject(id);
    if (!LABS[id]) return;
    setSessions(current => current[id] ? current : { ...current, [id]: initialSession(id) });
    setLabId(id);
    setResetKey(key => key + 1);
  }
  function selectExample(id) {
    if (exampleIds[id]) {
      const { method, topic } = exampleIds[id];
      setMethods(current => ({ ...current, [topic]: method }));
      navigate("visualize", topic);
    } else if (Object.hasOwn(SUBJECTS, id)) navigate("visualize", id);
    else setExtraSample(id);
  }
  function selectMethod(key, topic = subject) {
    setMethods(current => ({ ...current, [topic]: key }));
  }
  function openProgressItem(nextMode, id, method = "", live = false) {
    if (algorithms[id] && !live) selectMethod(method, id);
    navigate(nextMode, id, { view: live ? "live" : "missions" });
  }
  function onReviewMoves(m, actions) {
    navigate("code", m.id);
    setReview({ mission: m, actions });
  }
  function advance(m) {
    const ids = Object.keys(SUBJECTS);
    if (mode === "challenge") return navigate("explore", ids[(ids.indexOf(subject) + 1) % ids.length]);
    if (mode === "explore" && m?.size) {
      const key = subject + ".play";
      setRounds(current => {
        const previous = current[key];
        const saved = { ...previous?.saved };
        if (previous) saved[(previous.variant ?? 0) + "." + Boolean(previous.hard)] = {
          seed: previous.seed, size: previous.size, game: previous.game,
        };
        const slot = m.variant + "." + m.hard;
        const next = saved[slot] ?? { size: m.size, seed: m.seed };
        delete saved[slot];
        return { ...current, [key]: { variant: m.variant, hard: m.hard, ...next, saved } };
      });
    }
    navigate({ explore: "play", play: "code", code: "challenge" }[mode], subject, { view: "missions" });
  }
  function record(result) {
    storeResult(result, calendar);
  }
  const missionKey = (id, path) => id + ".challenge." + calendar.day + (path ? "." + path : "");
  const roundKey = (mode === "challenge" ? missionKey(subject, scenarioId) : subject + "." + mode) +
    (algorithm ? "." + algorithm : "");
  const scenario = labScenarios[scenarioId];
  function openScenario(path) {
    if (!path) return navigate("challenge", subject);
    const { stages } = labScenarios[path];
    const next = stages.find(([topic]) => !rounds[missionKey(topic, path)]?.game?.stars);
    navigate("challenge", (next || stages.at(-1))[0], { scenario: path });
  }
  function restartScenario() {
    setRounds(current => {
      const next = { ...current };
      for (const [topic] of scenario.stages) delete next[missionKey(topic, scenarioId)];
      return next;
    });
    navigate("challenge", scenario.stages[0][0], { scenario: scenarioId });
  }
  function saveRound(update) {
    setRounds(current => ({ ...current, [roundKey]: update(current[roundKey]) }));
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
  function movePart(from, to) {
    const index = Number(from.split(":")[1]);
    const target = Number(to?.split(":")[1]);
    const values = frame.values.slice();
    if (labId === "stack" || labId === "queue") {
      const add = from.startsWith("slot:");
      if (!add && (index !== (labId === "stack" ? values.length - 1 : 0) || from === to)) return selectPart(from);
      const op = lab.operations[add ? 0 : 1];
      if (dataIssue(labId, op, input)) return change(op, input);
      const next = prepare(labId, op, values, input);
      setPlaying(false);
      return update(atStep(next, next.trace.frames.length - 1));
    }
    if (!to?.startsWith("item:") || index === target) return selectPart(from);
    if (labId === "sorting") [values[index], values[target]] = [values[target], values[index]];
    else values.splice(target, 0, values.splice(index, 1)[0]);
    setPlaying(false);
    update(prepare(labId, operation, values, { ...input, array: values.join(", ") }));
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
    }, (frame.duration ?? (labId === "sorting" ? 1400 : 2600)) / speed);
    return () => clearTimeout(timer);
  }, [labId, playing, speed, step, last, frame.duration]);

  return (
    <div ref={shell} className="pl-shell" data-expanded={expanded || undefined}>
      <header className="pl-header">
        <h2><Box size={22} /> Interactive labs</h2>
        <nav aria-label="Choose a lab">
          {Object.entries(SUBJECTS).map(([id, info]) => {
            const Icon = icons[id];
            return <button type="button" key={id} className="pl-btn" aria-pressed={selectedTopic === id}
              onClick={() => { if (selectedTopic !== id) navigate(mode, id); }}><Icon size={16} />{info.title}</button>;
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
      <LabModes {...{ mode, subject, progress, navigate, status, retry, algorithm, openProgressItem }} today={calendar.day}>
        {mode === "play" && <div className="lab-view" role="group" aria-label="Play view">
          <button type="button" className="pl-btn" aria-pressed={live} onClick={() => setMissions(false)}>Live game</button>
          <button type="button" className="pl-btn" aria-pressed={missions} onClick={() => setMissions(true)}>Missions</button>
        </div>}
        {showMethodSelect && <AlgorithmSelect {...{ subject, algorithm, selectMethod }}/>}
        {isSimulator && subject === "sorting" &&
          <LabSelect label="Sorting algorithm" value={operation.id}
            onChange={id => change(lab.operations.find(op => op.id === id), input)}>
            {lab.operations.map(op => <option key={op.id} value={op.id}>{op.label}</option>)}
          </LabSelect>}
        {isSimulator && subject === "networks" &&
          <Suspense fallback={null}>
            <NetworkLessonSelect value={networkSession.id} onChange={selectNetworkLesson}/>
          </Suspense>}
        {mode === "explore" && <LabSelect label="Explore view" value={lesson} onChange={showLesson}>
          <option value="overview">Overview</option>
          <option value="walk">Walkthrough</option>
          {simulator && <option value="simulator">Simulator</option>}
        </LabSelect>}
      </LabModes>
      {mode === "explore" && lesson === "overview" ? (
        <LabTopicGuide key={subject} subject={subject} algorithm={algorithm} onStart={showLesson} simulator={simulator}/>
      ) : live ? (
        <Suspense fallback={<div className="pl-loading" role="status">Opening the live game…</div>}>
          <LiveGame key={subject} subject={subject} records={progress.records} profile={academicProfileDataId}
            onStars={(variant, stars) => record({ id: subject, mode: "live", variant, stars })}/>
        </Suspense>
      ) : showMethodSelect && algorithm ? (
        <Suspense fallback={<div className="pl-loading">Preparing the 3D board…</div>}>
          <LabAlgorithm key={roundKey} {...{ mode, subject, algorithm, selectMethod, progress, calendar, record,
            language, saveRound }} navigate={(to, id, options) => navigate(to, id, { ...options, view: "missions" })} world={algorithmWorld} setWorld={setAlgorithmWorld} round={rounds[roundKey]}/>
        </Suspense>
      ) : mode === "visualize" ? (
        <Suspense fallback={<div className="pl-loading" role="status">Opening the 3D visualizer…</div>}>
          <LabVisualizer key={sample + language} sample={sample} setSample={selectExample}
            {...{ language, setLanguage, drafts, setDrafts }}/>
        </Suspense>
      ) : mode !== "explore" || lesson === "walk" || !simulator ? (
        <Suspense fallback={<div className="pl-loading" role="status">Preparing the lab…</div>}>
          <LabMission key={roundKey} {...{ mode, subject, calendar, record, advance, progress, drafts, setDrafts, setLanguage, onReviewMoves, review, setReview }}
            round={rounds[roundKey]} saveRound={saveRound}
            scenario={scenario} scenarioId={scenarioId} openScenario={openScenario} restartScenario={restartScenario}
            nextStage={() => openScenario(scenarioId)}
            stageScores={scenario?.stages.map(([id]) => rounds[missionKey(id, scenarioId)]?.game?.stars || 0)}
            board={{ world, setWorld, language }}/>
        </Suspense>
      ) : subject === "networks" ? (
        <Suspense fallback={<div className="pl-loading">Preparing the network…</div>}>
          <NetworkLab session={networkSession} setSession={setNetworkSession} speed={speed} setSpeed={setSpeed}/>
        </Suspense>
      ) : (
      <div className="pl-content">
        <section className="pl-workbench" aria-label={lab.title + " simulation"}>
          <div className="pl-model">
            <div className="pl-model-bar">
              <div><strong>{lab.title}</strong><span>{descriptions[labId]}</span></div>
              <div>
                <LabViewTools {...{ world, setWorld, flat }} reset={() => setResetKey(k => k + 1)}/>
              </div>
            </div>
            <div className="pl-stage">
              {flat ? <Diagram labId={labId} frame={frame} selected={selected} onSelect={selectPart} language={language}/> :
                <Suspense fallback={<div className="pl-loading">Preparing 3D model…</div>}>
                  <Scene labId={labId} frame={frame} capacity={lab.capacity} onSelect={selectPart}
                    speed={speed} frames={trace.frames} world={world} onDrop={playing ? undefined : movePart} onSeek={seek} language={language}
                    selected={selected} resetKey={resetKey} onUnavailable={() => setFlat(true)} />
                </Suspense>}
            </div>
            <div className="pl-model-foot">
              <span><i />{frame.stats ? quantity(frame.stats.comparisons, "comparison") + " · " + quantity(frame.stats.swaps, "swap")
                : frame.values.length + " / " + lab.capacity + (labId === "linked" ? " nodes" : " slots")}</span>
              {!flat && <span className="lab-gesture"><MousePointer2 size={13}/>{playing ? "Drag background to rotate" : gestures[labId]}</span>}
            </div>
          </div>
          <OperationControls labId={labId} session={session} change={change} issue={issue}/>
          <LabTransport step={step} last={last} playing={playing} speed={speed} setSpeed={setSpeed}
            play={play} seek={seek} reset={reset} disabled={!!issue} repeat={repeat} />
        </section>
        <aside className="pl-inspector" aria-label="Step by step">
          <div className="pl-explain" aria-live="polite">
            <div className="pl-counter"><span>Step {step + 1} of {last + 1}</span><span>Line {lineNumber}</span></div>
            <h3>{explain(frame.title)}</h3><p>{explain(frame.description)}</p>
          </div>
          <CodePanel frame={frame} example={example} lineNumber={lineNumber} language={language}
            onLanguage={setLanguage} onExecute={execute} disabled={!!issue}/>
          <section className="pl-detail" aria-live="polite" aria-label="Inspect a part">
            <h4><Info size={15}/>{selected ? explain(inspected.title) : "Inspect the model"}
              {selected && <button type="button" className="pl-btn pl-quiet" onClick={() => selectPart(null)} aria-label="Clear selection"><X size={15}/></button>}
            </h4>
            <p>{explain(inspected.description)}</p>
            {!world && /^(item|link):/.test(selected) &&
              <small className="lab-address">Simulated address · {address(frame, selected, labId === "linked")}</small>}
            {selected && <code>{language === "python" ? inspected.code : javascriptInspection(inspected.code)}</code>}
          </section>
        </aside>
      </div>
      )}
      {launch && <CodeMatrixWindow topLayer onClose={() => setLaunch(null)}>
        <Suspense fallback={<div className="pl-loading" role="status">Opening CodeMatrix…</div>}>
          <CodeMatrixPage embedded launch={launch} labDrafts={launch.drafts} academicProfileDataId={academicProfileDataId}/>
        </Suspense>
      </CodeMatrixWindow>}
    </div>
  );
}

// Inspector expressions are fixed snippets from placementInspector, independent of the active step.
function javascriptInspection(expression) {
  return expression.replace(/len\((\w+)\)/g, "$1.length").replace(" is None", " === null")
    .replace("[-1]", ".at(-1)").replace("  # ", "  // ")
    .replace(/if not (\w+): print\('Empty'\)/, 'if (!$1.length) console.log("Empty");');
}
