import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowRight, Brain, Check, ChevronDown, GraduationCap, Layers, LoaderCircle, Maximize2, Microscope, Minimize2, RotateCcw, ScanHeart, Sparkles, X } from "lucide-react";
import api from "../utils/apiClient";
import { AI_FEATURES, createAiIdempotencyKey, getAiRequestErrorMessage, useAiQuota } from "../utils/aiQuota";
import { ANATOMY_ORGANS } from "../utils/anatomyOrgans";
import { brainRegions, brainSource, shuffled, slides, studyPrompt } from "../utils/medicalExplorers";
import AnatomyLab from "./AnatomyLab";
import "./MedicalExplorers.css";

const BrainExplorer = lazy(() => import("./BrainExplorer"));
const SlideViewer = lazy(() => import("./SlideViewer"));
const labs = { atlas: "Human anatomy", brain: "Brain explorer", slides: "Virtual microscope" };

function StudyCoach({ part, context }) {
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const controller = useRef(null);
  const { hasInsufficientCredits, getCost, isPersonal } = useAiQuota();
  const cost = getCost(AI_FEATURES.CHAT);
  useEffect(() => () => controller.current?.abort(), []);
  async function explain() {
    if (pending) return;
    if (hasInsufficientCredits(AI_FEATURES.CHAT)) {
      setError(getAiRequestErrorMessage({ code: "AI_USER_QUOTA_EXHAUSTED" }));
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setError("");
    try {
      const result = await api.post("/api/study-assistant/chat", { message: studyPrompt(part, context) }, {
        timeoutMs: 70000, signal: request.signal, headers: { "Idempotency-Key": createAiIdempotencyKey() },
      });
      if (!result?.reply?.trim()) throw new Error("No explanation returned. Please try again.");
      setAnswer(result.reply.trim());
    } catch (reason) {
      if (!request.signal.aborted) setError(getAiRequestErrorMessage(reason, "AI explanation unavailable. Try again later."));
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }
  return <div className="study-ai" aria-live="polite">
    {answer ? <><strong><Sparkles size={15}/> AI explanation</strong><p>{answer}</p></> :
      <button type="button" className="study-btn" onClick={explain} disabled={pending}>
        {pending ? <LoaderCircle className="atlas-spin" size={16}/> : <Sparkles size={16}/>}
        {pending ? "Preparing explanation…" : "Explain with AI"}
      </button>}
    {error && <p role="alert">{error}</p>}
    <small>{!answer && <>Uses {isPersonal ? "your API key" : `${cost} AI credit${cost === 1 ? "" : "s"}`} and saves to chat history. </>}For study only. Check AI answers against the source.</small>
  </div>;
}

function LabPicker({ mode, choose }) {
  return <label className="study-picker">
    <Layers size={15}/><span>More labs</span><ChevronDown size={14}/>
    <select aria-label="More labs" value={mode} onChange={event => choose(event.target.value)}>
      {Object.entries(labs).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      {mode === "atlas" && <>
        <option value="explain">Explain organ with AI</option>
        <option value="test">Test my knowledge</option>
      </>}
    </select>
  </label>;
}

function Test({ parts, organMode = false, answers, pick, next, restart, exit }) {
  const { order, count, points, choice } = answers;
  if (count === order.length) return <div className="study-test">
    <strong>Assessment complete</strong>
    <h3>{points} of {count} correct</h3>
    <p>{points === count ? "You identified every structure." : "Explore the model again, then try the questions in a different order."}</p>
    <button type="button" className="study-btn is-primary" onClick={restart}><RotateCcw size={15}/> Try again</button>
    <button type="button" className="study-btn" onClick={exit}>Finish</button>
  </div>;
  const goal = order[count];
  const right = choice === goal.id;
  const options = organMode ? answers.choices[count] : parts;
  return <div className="study-test">
    <strong>Question {count + 1} of {order.length} · {points} correct</strong>
    <h3>{organMode ? "Which organ fits this description?" : goal.question}</h3>
    <p>{organMode ? goal.description.replace(new RegExp(goal.name, "ig"), "_____") : "Select the structure in the view or choose its name below."}</p>
    <div className="study-choices">{options.map(item => <button type="button" key={item.id} className="study-btn"
      disabled={!!choice} data-answer={choice ? (goal.id === item.id ? "correct" : choice === item.id ? "wrong" : "") : ""}
      onClick={() => pick(item.id)}>{item.name}{choice && item.id === goal.id && <Check size={15}/>}</button>)}</div>
    {choice && <div role="status" className="study-response">
      <strong>{right ? "Correct" : "Answer"} · {goal.name}</strong>
      <p>{organMode ? goal.steps[0] : goal.description}</p>
      <button className="study-btn is-primary" type="button" onClick={next}>{count + 1 === order.length ? "See score" : "Next question"} <ArrowRight size={15}/></button>
    </div>}
    <button className="study-btn subtle" type="button" onClick={exit}>End assessment</button>
  </div>;
}

function assessment(parts) {
  const order = shuffled(parts);
  const choices = order.map(part => shuffled([part, ...shuffled(parts.filter(other => part !== other)).slice(0,3)]));
  return { order, choices, points: 0, count: 0, choice: null };
}

export default function MedicalExplorers({ onClose }) {
  const [mode, setMode] = useState("atlas");
  const [slide, setSlide] = useState(slides[0]);
  const [selected, setSelected] = useState("frontal");
  const [organ, setOrgan] = useState(() => ANATOMY_ORGANS.find(part => part.id === "heart"));
  const [panel, setPanel] = useState("");
  const [answers, setAnswers] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const overlay = useRef(null);
  const inspector = useRef(null);
  const brain = mode === "brain";
  const atlas = mode === "atlas";
  const parts = atlas ? ANATOMY_ORGANS : brain ? brainRegions : slide.parts;
  const part = atlas ? organ : parts.find(part => part.id === selected) ?? parts[0];
  const Icon = brain ? Brain : Microscope;
  const source = brain ? brainSource : slide.source;
  const context = brain ? labs.brain : slide.name;
  const test = !!answers;
  function choose(value) {
    if (value === "explain" || value === "test") {
      setPanel(value);
      setAnswers(value === "test" ? assessment(parts) : null);
      return;
    }
    setMode(value);
    setAnswers(null);
    setPanel("");
    setSelected(value === "brain" ? "frontal" : slide.parts[0].id);
  }
  function pick(id) {
    if (answers) {
      if (answers.choice || answers.count === answers.order.length) return;
      setAnswers({ ...answers, choice: id, points: answers.points + Number(id === answers.order[answers.count].id) });
    } else {
      setSelected(id);
    }
  }
  function exit() {
    setPanel("");
    setAnswers(null);
  }
  useEffect(() => {
    if (!panel) return;
    const dialog = overlay.current;
    dialog.showModal();
    return () => dialog.close();
  }, [panel]);
  useEffect(() => {
    if (!inspector.current) return;
    inspector.current.scrollTop = 0;
    if (window.matchMedia("(max-width: 800px)").matches && (selected || answers?.choice)) {
      const el = inspector.current.querySelector(".study-response, h3");
      if (el && el.getBoundingClientRect().bottom > window.innerHeight) el.scrollIntoView({block: "nearest"});
    }
  }, [selected, answers]);
  const picker = <LabPicker mode={mode} choose={choose}/>;
  const quiz = test && <Test parts={parts} organMode={atlas} answers={answers}
    restart={() => setAnswers(assessment(parts))} exit={exit} pick={pick}
    next={() => setAnswers({ ...answers, count: answers.count + 1, choice: null })}/>;
  if (atlas) return <>
    <AnatomyLab onClose={onClose} onFocusOrgan={setOrgan} labsNav={picker}/>
    {panel && <dialog ref={overlay} aria-label={test ? "Organ assessment" : "Study coach"} className="study-overlay" onCancel={exit}>
      <header><ScanHeart size={19}/>{test ? "Organ assessment" : organ.name}
        <button className="study-btn" type="button" aria-label="Back to anatomy" onClick={exit}><X size={16}/></button>
      </header>
      {quiz || <><p>{organ.simulator || organ.description}</p><StudyCoach part={organ} context="anatomy"/></>}
    </dialog>}
  </>;
  const active = test ? answers.choice && answers.order[answers.count]?.id : part.id;
  return <div className="atlas study-lab" data-expanded={expanded || undefined}>
    <header className="atlas-header">
      <h2><Icon size={22}/>{labs[mode]}</h2>{picker}
      <button type="button" className="study-btn study-expand" aria-label={expanded ? "Restore lab size" : "Expand lab"} onClick={() => setExpanded(!expanded)}>
        {expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}
      </button>
      <button type="button" className="study-btn" aria-label="Close anatomy lab" onClick={onClose}><X size={18}/></button>
    </header>
    <div className="explorer-layout">
      <section className="study-view" aria-label={labs[mode]}>
        {brain ? <div className="study-caption">Brain regions <span>Rotate the model or select a region</span></div> :
          <div className="study-slides" role="group" aria-label="Tissue slide">{slides.map(item => (
            <button type="button" className="study-btn" key={item.id} aria-pressed={slide === item}
              onClick={() => { if (slide !== item) { setSlide(item); setSelected(item.parts[0].id); setAnswers(null); } }}>{item.name}</button>
          ))}</div>}
        {test && answers.count < parts.length && <div className="study-prompt" role="status">{answers.order[answers.count].question}</div>}
        <div className="study-stage">
          <Suspense fallback={<div className="atlas-loading">Preparing view…</div>}>
            {brain ? <BrainExplorer parts={parts} selected={active} onSelect={pick} quiz={test}/> :
              <SlideViewer key={slide.id} slide={slide} selected={active} onSelect={pick} quiz={test}/>}
          </Suspense>
        </div>
        <footer>{brain ? <>Approximate regions · <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html" target="_blank" rel="noreferrer">BodyParts3D</a> © DBCLS, adapted and colored under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></> :
          "Drag to pan · Illustrated slide with simplified colors and sizes"}</footer>
      </section>
      <aside className="study-reading" ref={inspector} aria-label="Lab guide">
        {quiz || <>
          <div className="study-intro" aria-live="polite" style={{"--tone":part.color}}>
            <strong>{part.focus}</strong>
            <h3>{part.name}</h3>
            <p>{part.description}</p>
          </div>
          <div className="explorer-parts">
            <strong>{brain ? "Explore regions" : "Identify structures"}</strong>
            <div className="study-choices">
              {parts.map(item => <button type="button" key={item.id} className="study-btn" style={{"--tone":item.color}}
                aria-pressed={part === item} onClick={() => pick(item.id)}><i/>{item.name}</button>)}
            </div>
          </div>
          <section className="study-example">
            <strong>{brain ? "In everyday life" : "What to look for"}</strong>
            <p>{part.example}</p>
            <a href={source.url} target="_blank" rel="noreferrer">{source.label} ↗</a>
          </section>
          <div className="study-tools">
            <button className="study-btn is-primary" type="button" onClick={() => setAnswers(assessment(parts))}>
              <GraduationCap size={17}/> Test my knowledge
            </button>
            <StudyCoach key={slide.id + part.id} part={part} context={context}/>
          </div>
        </>}
      </aside>
    </div>
  </div>;
}
