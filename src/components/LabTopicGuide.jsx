import { useId, useState } from "react";
import { ArrowRight, BookOpen, Box, Check, ChevronLeft, ChevronRight, Lightbulb, Route } from "lucide-react";
import { SUBJECTS } from "../utils/labMissions.js";
import "./LabTopicGuide.css";

const topics = {
  stack: {
    heading: "Last in, first out",
    concept: "A stack has one working end, called the top. Push adds an item there, pop removes it and peek reads it. Each operation takes constant time on a stack with space available.",
    example: "A warehouse crane can lift only the top pallet. To reach a buried order, it needs somewhere to put the pallets above it.",
    title: "Loading a freight tower",
    steps: ["Pallet 12 goes in first. It sits at the bottom.", "Push 29. It covers 12 and becomes the new top.",
      "Push 7. The crane can now reach only pallet 7.", "Pop 7. Pallet 29 is back on top and 12 is still underneath."],
    quiz: ["After loading 12, 29 and 7, which two pallets must move before you can reach 12?", ["29, then 7", "7, then 29"], 1,
      "Every new pallet covers the previous top. Lift the two most recent arrivals in reverse order."],
  },
  queue: {
    heading: "First in, first out",
    concept: "A queue accepts new items at its rear and serves the oldest item at its front. Enqueue adds an item, dequeue removes it, and a rotation sends the front item to the rear.",
    example: "A baggage belt delivers the oldest bag first. If its flight is delayed, the operator can send it around again while other bags leave.",
    title: "Baggage transfer",
    steps: ["Bag 18 arrived first. Bag 43 joined behind it.", "Enqueue 27 at the rear. The front stays at 18.",
      "Flight 18 is delayed. Dequeue its bag and enqueue it again at the rear.", "Deliver 43. Bag 27 is now first in line."],
    quiz: ["The belt holds 18, 43 and 27. Which bag is first after one rotation?", ["43", "27"], 0,
      "Only 18 moves to the rear. The other two keep their relative order."],
  },
  linked: {
    heading: "Follow the next pointer",
    concept: "Each node holds data and a link to its successor. Start at the head. A linear list ends at null. A circular list points back to the head, so stop when you return to the start.",
    example: "A metro line can add a stop by changing two pointers. Set the new stop’s exit first to keep the rest of the route connected.",
    title: "Building a circular metro",
    steps: ["The line runs from 12 to 24 to 51, then ends at null. Stop 39 is detached.",
      "Set 39.next to 51. This prepares the new stop’s exit.", "Change 24.next to 39. Now every stop is reachable.",
      "Set 51.next to 12 to close the ring. Four hops from the head complete one lap."],
    quiz: ["Which pointer turns the repaired line into a circle?", ["51 → 12", "51 → 24"], 0,
      "The last node must point to the head. Returning to 24 would leave 12 outside the cycle."],
  },
  sorting: {
    heading: "Reorder by a rule",
    concept: "Sorting gives items a consistent order. A comparison tells you which item belongs first. A swap exchanges their positions. The permitted moves affect the minimum work.",
    example: "A conveyor can exchange neighboring loads only. One pass of bubble sort moves the heaviest crate to the end.",
    title: "One bubble sort pass",
    steps: ["Compare 34 and 12. The heavier crate is on the left.", "Swap them, then compare 34 and 27.",
      "Swap again. The last comparison is between 34 and 8.", "After three swaps, 34 is in its final position. The first three still need sorting."],
    quiz: ["Which weight reaches its final position after this first pass?", ["8", "34"], 1,
      "Each adjacent comparison pushes the larger value right. The maximum reaches the final slot."],
  },
  networks: {
    heading: "Find the cheapest path",
    concept: "Routers are nodes in a graph. The cables between them are edges. A path costs the sum of its live edges. Dijkstra’s algorithm repeatedly selects the unsettled router with the lowest known cost.",
    example: "A city dispatch center must reach a hospital during an outage. A longer route can be faster when each of its cables costs less.",
    title: "Dispatch A to hospital D",
    steps: ["Start at A with cost 0. The dashed A–D link is down.", "From A, B costs 2 and C costs 6. Settle B first.",
      "Going through B improves C to 2 + 1 = 3. Going straight from B to D would cost 7.", "Use A → B → C → D. The total is 2 + 1 + 2 = 5."],
    quiz: ["How much does A → B → C → D save compared with A → B → D?", ["2 units", "3 units"], 0,
      "The two paths cost 5 and 7. Subtract the smaller cost from the larger one."],
  },
  search: {
    heading: "Halve the search range",
    concept: "Binary search works on sorted values. Probe the middle index, rounded down. Each comparison discards the half that cannot contain the target, so the number of probes grows as O(log n).",
    example: "A sorted archive contains nine records. Find key 43 without scanning every row. For duplicate timestamps, keep searching to the left or right for the boundary.",
    title: "Looking up record 43",
    steps: ["Start with indices 0 through 8. Their midpoint is 4.", "Index 4 holds 37, below 43. Keep indices 5 through 8.",
      "Index 6 holds 56, above 43. Only index 5 remains.", "Index 5 holds 43. We found it in three probes."],
    quiz: ["Which index is the lower midpoint of indices 5 through 8?", ["7", "6"], 1,
      "Add 5 and 8, divide by two and round 6.5 down to 6."],
  },
  cpu: {
    heading: "Choose the next job",
    concept: "A CPU scheduler picks a process from the ready queue. A burst is the time it needs on the processor. With nonpreemptive scheduling, the job runs until its burst finishes.",
    example: "Three jobs arrive together. Shortest job first reduces average waiting time when burst lengths are known. Later arrivals can join only after their release time.",
    title: "Shortest job first",
    steps: ["J1 needs 8 ms, J2 needs 3 ms and J3 needs 5 ms. All arrive at time zero.", "Run J2 first. It starts immediately and finishes at 3 ms.",
      "Run J3 next. It waited 3 ms and finishes at 8 ms.", "J1 starts at 8 ms. Total waiting time is 0 + 3 + 8 = 11 ms."],
    quiz: ["How long does J1 wait before it starts?", ["8 ms", "16 ms"], 0,
      "J1 waits for J2 and J3. Its waiting time ends when its own burst begins."],
  },
};

const teal = "#70efd9", blue = "#93baff", amber = "#ffd184", muted = "#819abb";
function Diagram({ subject, step }) {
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
    graphic = <>
      {[8,3,5].map((burst,i) => <g key={i}>{box(100+i*140,66,115,50,"J"+(i+1)+" · "+burst,[3,1,2][i] <= step ? teal : blue)}</g>)}
      {label(240, 19, "Burst time in ms")}
      <rect x="40" y="139" width="400" height="46" rx="8" fill="#0a1426" stroke="#516988"/>
      {[[0,3,2],[3,5,3],[8,8,1]].slice(0,step).map(([t,d,j],i) => <g key={j}>
        {box(40+25*(t+d/2),162,25*d-4,44,"J"+j,i===step-1 ? teal : blue)}
      </g>)}
      {[0,3,8,16].map(t => <g key={t}>{label(40+t*25,211,t+" ms")}</g>)}
    </>;
  } else {
    const search = subject === "search";
    const row = search ? [8,14,22,29,37,43,56,64,71] : [[34,12,27,8],[12,34,27,8],[12,27,34,8],[12,27,8,34]][step];
    graphic = <>{row.map((v,i) => {
      const x = search ? 40+i*50 : 81+i*106;
      const height = search ? 43 : v*4;
      const active = search ? [4,4,6,5][step] === i : step === i;
      const excluded = search && (step > 0 && i < 5 || step > 1 && i > 5);
      return <g key={i} opacity={excluded && !active ? .3 : 1}>
        {box(x, search ? 115 : 186 - height/2, search ? 44 : 78, height, v, active ? teal : !search && i === step+1 ? amber : blue)}
        {label(x,search ? 164 : 216,i)}
        {active && arrow("M"+x+" "+(search ? 53 : 146-height)+" v28")}
      </g>;
    })}{search && label(240,204,["0 … 8","5 … 8","5 … 5","Found at index 5"][step],teal,16)}</>;
  }
  return <svg className="ltg-figure" viewBox="0 0 480 242" role="img" aria-label={topics[subject].steps[step]}>
    <defs><marker id={uid} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M0 0 L10 5 L0 10 Z" fill={teal}/></marker></defs>
    <g key={step} className="ltg-frame">{graphic}</g>
  </svg>;
}

export default function LabTopicGuide({ subject, onStart, simulator }) {
  const data = topics[subject];
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState(null);
  const [question, choices, correct, why] = data.quiz;
  return <section className="ltg-page" aria-label={SUBJECTS[subject].title + " overview"}>
    <div className="ltg-card">
      <div className="ltg-copy">
        <div className="ltg-kicker"><BookOpen size={16}/>{SUBJECTS[subject].title} · Overview</div>
        <h3>{data.heading}</h3>
        <p>{data.concept}</p>
        <h4>Where you’ll use it</h4><p>{data.example}</p>
        <div className="ltg-quiz">
          <strong><Lightbulb size={16}/>Quick check</strong><p>{question}</p>
          <div>{choices.map((choice,i) => <button key={choice} className="pl-btn" aria-pressed={answer === i}
            data-wrong={answer === i && i !== correct} onClick={() => setAnswer(i)}>
            {answer === i && i === correct && <Check size={15}/>}{choice}</button>)}</div>
          <small role="status">{answer != null && (answer === correct ? "Correct. " + why : "Try again. Step through the diagram for a clue.")}</small>
        </div>
      </div>
      <div className="ltg-example">
        <div><strong>{data.title}</strong><samp>0{step+1} / 04</samp></div>
        <Diagram {...{ subject, step }}/>
        <p aria-live="polite">{data.steps[step]}</p>
        <div className="ltg-player">
          <button className="pl-btn" aria-label="Previous example step" disabled={!step} onClick={() => setStep(step-1)}><ChevronLeft size={17}/></button>
          {data.steps.map((_,i) => <button className="pl-btn" key={i} aria-label={"Example step " + (i+1)} aria-pressed={step === i}
            onClick={() => setStep(i)}>{i+1}</button>)}
          <button className="pl-btn" aria-label="Next example step" disabled={step===3} onClick={() => setStep(step+1)}><ChevronRight size={17}/></button>
        </div>
      </div>
      <footer>
        {simulator && <button className="pl-btn" onClick={() => onStart("simulator")}><Box size={16}/>Open simulator</button>}
        <button className="pl-btn pl-run" onClick={() => onStart("walk")}><Route size={16}/>Guided walkthrough<ArrowRight size={15}/></button>
      </footer>
    </div>
  </section>;
}
