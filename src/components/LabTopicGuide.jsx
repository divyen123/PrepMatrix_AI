import { useId, useState } from "react";
import { ArrowRight, BookOpen, Box, Check, ChevronLeft, ChevronRight, Lightbulb, Route } from "lucide-react";
import { SUBJECTS } from "../utils/labMissions.js";
import { topicGuides } from "../utils/labTopicGuides.js";
import "./LabTopicGuide.css";

const teal = "#70efd9", blue = "#93baff", amber = "#ffd184", muted = "#819abb";
function Diagram({ subject, data, step }) {
  const uid = useId();
  const label = (x, y, text, color = muted, size = 14) =>
    <text x={x} y={y} fill={color} fontSize={size} fontWeight="650" textAnchor="middle" dominantBaseline="central">{text}</text>;
  const box = (x, y, w, h, text, color = blue) => <g>
    <rect x={x - w/2} y={y - h/2 + 5} width={w} height={h} rx="9" fill="#081227" stroke={color} strokeOpacity=".43"/>
    <rect x={x - w/2} y={y - h/2} width={w} height={h} rx="9" fill="#10243c" stroke={color} strokeWidth="1.6"/>
    <rect x={x - w/2} y={y - h/2} width={w} height={h} rx="9" fill={color} opacity=".12"/>
    {label(x, y, text, color, 19)}
  </g>;
  const arrow = d => <path d={d} stroke={teal} strokeWidth="2.5" fill="none" markerEnd={"url(#" + uid + ")"}/>;
  let graphic;
  if (subject === "stack") {
    const count = [1, 2, 3, 2][step];
    const top = 170 - (count - 1) * 55;
    graphic = <>
      <path d="M147 25 V201 H333 V25" stroke="#57769a" strokeWidth="5" fill="none" strokeLinecap="round"/>
      {[12, 29, 7].slice(0, count).map((v, i) => <g key={v}>{box(240, 170 - i * 55, 161, 42, v, i === count - 1 ? teal : blue)}</g>)}
      {label(75, top, "TOP", amber)}{arrow("M105 " + top + " h36")}
      {label(401, 62, step === 3 ? "Pop 7 ↑" : "Push " + [12, 29, 7][step] + " ↓", teal, 16)}
      {label(240, 223, "Base")}
    </>;
  } else if (subject === "queue") {
    const bags = [[18,43], [18,43,27], [43,27,18], [27,18]][step];
    graphic = <>
      <path d="M59 78 H421 M59 157 H421" stroke="#51779b" strokeWidth="4" strokeLinecap="round"/>
      {bags.map((v,i) => <g key={v}>{box(125 + i*115, 115, 92, 49, v, i ? blue : teal)}</g>)}
      {label(125, 52, "FRONT", teal)}{label(125 + (bags.length-1)*115, 52, "REAR", amber)}
      {step === 2 ? <>{arrow("M68 172 Q68 213 103 213 H380 Q410 213 410 172")}{label(240, 190, "Rotate 18", teal)}</> :
        <>{arrow("M76 116 H35")}{arrow("M449 116 H406")}{label(240, 192, "Serve from the left · Join on the right")}</>}
    </>;
  } else if (subject === "linked") {
    graphic = <>
      {arrow("M120 64 H195")}
      {step < 2 ? arrow("M280 64 H366") : arrow("M238 95 V138")}
      {step > 0 && arrow("M280 168 H378 V95")}
      {step === 3 ? arrow("M410 36 V15 H78 V36") : label(427, 112, "↓ null", amber)}
      {box(78, 64, 80, 46, 12, teal)}{box(238, 64, 80, 46, 24)}
      {box(410, 64, 80, 46, 51)}{box(238, 168, 80, 46, 39, step > 1 ? teal : amber)}
      {label(78, 111, "HEAD", teal)}{label(238, 218, step < 2 ? "Detached" : step === 2 ? "Linear list" : "Circular list", step < 2 ? amber : teal)}
    </>;
  } else if (subject === "networks") {
    const nodes = { A: [54,119], B: [240,34], C: [240,205], D: [426,119] };
    graphic = <>
      <path d="M54 119 Q240 166 426 119" stroke="#f98e86" strokeDasharray="5 6" strokeWidth="2" fill="none"/>
      {label(139, 152, "offline", "#f98e86")}
      {Object.entries({ AB: 2, AC: 6, BC: 1, BD: 5, CD: 2 }).map(([id, cost]) => {
        const [[x,y],[a,b]] = [...id].map(k => nodes[k]);
        const color = ["AB","BC","CD"].slice(0,step).includes(id) ? teal : muted;
        return <g key={id}>
          <line x1={x} y1={y} x2={a} y2={b} stroke={color} strokeWidth="3"/>
          <circle cx={(x+a)/2} cy={(y+b)/2} r="15" fill="#0c1b30" stroke={color}/>
          {label((x+a)/2, (y+b)/2, cost, color, 16)}
        </g>;
      })}
      {Object.entries(nodes).map(([id,[x,y]],i) => <g key={id}>{box(x,y,55,45,id,i <= step ? teal : blue)}</g>)}
    </>;
  } else if (subject === "cpu") {
    const { jobs, slices } = data;
    const [start, duration] = slices.at(-1);
    const scale = 400 / (start + duration);
    const current = slices[step - 1]?.[2];
    graphic = <>
      {label(240, 17, "CPU time needed")}
      {jobs.map(({ burst, release, priority, deadline }, i) => {
        const x = 240 + (i - (jobs.length - 1) / 2) * 152;
        const rank = priority ? "P" + priority : deadline ? "Due " + deadline + " ms" : "";
        return <g key={i}>
          {box(x, 55, 138, 43, "J" + (i+1) + " · " + burst + " ms", current === i+1 ? teal : blue)}
          {label(x, 99, "Arrives " + release + " ms", blue, 16)}
          {rank && label(x, 120, rank, amber, 16)}
        </g>;
      })}
      <rect x="40" y="144" width="400" height="46" rx="8" fill="#0a1426" stroke="#516988"/>
      {!step && label(240, 167, "CPU timeline")}
      {slices.slice(0, step).map(([time, length, id], i) => <g key={time}>
        {box(40 + scale * (time + length / 2), 167, scale * length - 4, 44, "J" + id, i === step-1 ? teal : blue)}
        {label(40 + scale * (time + length), 217, time + length + " ms", blue, 16)}
      </g>)}
      {label(40, 217, "0 ms", blue, 16)}
    </>;
  } else {
    const search = subject === "search";
    const { values, active, accent, dim, label: caption } = data.frames[step];
    const spacing = 450 / values.length;
    graphic = <>
      {search && label(240, 26, "Target · " + data.target, amber, 18)}
      {values.map((value, i) => {
        const x = 15 + (i + .5) * spacing;
        const height = search ? 44 : value * 4;
        const highlighted = active.includes(i);
        const color = highlighted ? teal : accent?.includes(i) ? amber : blue;
        return <g key={i} opacity={dim?.includes(i) ? .4 : 1}>
          {box(x, search ? 115 : 186 - height/2, Math.min(78, spacing - 6), height, value, color)}
          {search && label(x, 162, "[" + i + "]", color, 15)}
          {search && highlighted && arrow("M" + x + " 53 v30")}
        </g>;
      })}
      {label(240, 218, caption, teal, 17)}
    </>;
  }
  return <svg className="ltg-figure" viewBox="0 0 480 242" role="img" aria-label={data.steps[step]}>
    <defs><marker id={uid} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M0 0 L10 5 L0 10 Z" fill={teal}/></marker></defs>
    <g key={step} className="ltg-frame">{graphic}</g>
  </svg>;
}

function QuickCheck({ quiz }) {
  const [answer, setAnswer] = useState(null);
  const [question, choices, correct, why] = quiz;
  return <div className="ltg-quiz">
    <strong><Lightbulb size={16}/>Quick check</strong><p>{question}</p>
    <div>{choices.map((choice,i) => <button key={choice} className="pl-btn" aria-pressed={answer === i}
      data-wrong={answer === i && i !== correct} onClick={() => setAnswer(i)}>
      {answer === i && i === correct && <Check size={15}/>}{choice}</button>)}</div>
    <small role="status">{answer != null && (answer === correct ? "Correct. " + why : "Try again. Step through the diagram for a clue.")}</small>
  </div>;
}

function WorkedExample({ subject, data }) {
  const [step, setStep] = useState(0);
  const count = data.steps.length;
  return <div className="ltg-example">
    <div><strong>{data.title}</strong><samp>{step + 1} / {count}</samp></div>
    <Diagram {...{ subject, data, step }}/>
    <p aria-live="polite">{data.steps[step]}</p>
    <div className="ltg-player">
      <button className="pl-btn" aria-label="Previous example step" disabled={!step} onClick={() => setStep(step-1)}><ChevronLeft size={17}/></button>
      {data.steps.map((_,i) => <button className="pl-btn" key={i} aria-label={"Example step " + (i+1)} aria-pressed={step === i}
        onClick={() => setStep(i)}>{i+1}</button>)}
      <button className="pl-btn" aria-label="Next example step" disabled={step === count-1} onClick={() => setStep(step+1)}><ChevronRight size={17}/></button>
    </div>
  </div>;
}

export default function LabTopicGuide({ subject, algorithm, onStart, simulator, children }) {
  const topic = topicGuides[subject];
  const data = topic.methods ? topic.methods[algorithm || topic.classic] : topic;
  return <section className="ltg-page" aria-label={SUBJECTS[subject].title + " overview"}>
    <div className="ltg-card">
      <div className="ltg-copy">
        <div className="ltg-kicker"><BookOpen size={16}/>{SUBJECTS[subject].title} · Overview</div>
        {topic.intro && <p className="ltg-intro">{topic.intro}</p>}
        {children}
        <h3>{data.heading}</h3>
        <p>{data.concept}</p>
        <h4>Where you’ll use it</h4><p>{data.example}</p>
        <QuickCheck key={algorithm} quiz={data.quiz}/>
      </div>
      <div className="ltg-practice">
        <WorkedExample key={algorithm} subject={subject} data={data}/>
        <footer>
          {simulator && <button className="pl-btn" onClick={() => onStart("simulator")}><Box size={16}/>Open simulator</button>}
          <button className="pl-btn pl-run" onClick={() => onStart("walk")}><Route size={16}/>Guided walkthrough<ArrowRight size={15}/></button>
        </footer>
      </div>
    </div>
  </section>;
}
