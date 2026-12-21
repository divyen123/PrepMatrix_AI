import { memo, useRef, useState } from "react";
import { Crosshair, Focus, Tags } from "lucide-react";

const marks = {
  blood: { red: [-56,-46], white: [45,1], platelet: [-36,54] },
  airway: { cilia: [-34,-85], nucleus: [5,-4], base: [49,73] },
  muscle: { fiber: [-37,1], bands: [64,-42], nucleus: [-24,69] },
};

// Deterministic variations keep the same field as the student refocuses.
const vary = i => (Math.sin(i*183.73+12.7)+Math.sin(i*60.47))*.5;
function Blood() {
  const dots = [];
  for (let y=-6;y<=6;y++) for(let x=-6;x<=6;x++) {
    const n = y*13+x;
    const dx = x*46+(y%2)*21+6*vary(n), dy = y*42+4*vary(n+1);
    if (Math.hypot(dx-45,dy)<55 || Math.hypot(dx+56,dy+46)<39 || Math.hypot(dx+36,dy-54)<34) continue;
    dots.push(<ellipse key={n} cx={dx} cy={dy} rx={20+vary(n)*1.8} ry={18+vary(n-2)*2}
      transform={"rotate(" + n*19 + " " + dx + " " + dy + ")"} fill="url(#slide-red)" stroke="#d07889" strokeWidth=".65"/>);
  }
  return <>
    <g data-part="red">{dots}<circle cx="-56" cy="-46" r="20" fill="url(#slide-red)" stroke="#bb6977"/></g>
    <g data-part="white" transform="translate(45 1)">
      <circle r="34" fill="url(#slide-white)" stroke="#a57aba"/>
      {Array.from({length:160},(_,i)=><circle key={i} cx={31*Math.sqrt(i/160)*Math.cos(i*2.4)}
        cy={31*Math.sqrt(i/160)*Math.sin(i*2.4)} r={.6+.3*vary(i)} fill="#9057a7" opacity=".5"/>)}
      <path d="M-15 9 Q-32 -16 -7 -25 Q18 -27 21 -9 Q28 13 5 20" fill="none" stroke="#724389" strokeWidth="3"/>
      <g fill="url(#slide-purple)"><ellipse cx="-18" cy="-2" rx="9" ry="15"/>
        <ellipse cx="1" cy="-17" rx="13" ry="9"/><ellipse cx="11" cy="10" rx="14" ry="10" transform="rotate(-27 11 10)"/></g>
    </g>
    <g data-part="platelet">
      {[[-36,54],[-30,44],[-48,51],[-136,-67],[7,-103],[120,109],[-69,151],[165,-26]].map(([x,y],i)=>
        <ellipse key={i} cx={x} cy={y} rx="5" ry="6.2" fill="url(#slide-purple)" stroke="#bc8bcf" strokeWidth="2"/>)}
      <circle cx="-36" cy="51" r="19" fill="transparent"/>
    </g>
  </>;
}

function Airway() {
  return <>
    <rect x="-300" y="74" width="600" height="240" fill="#edb4cc"/>
    {Array.from({length:75},(_,i)=><path key={i} d={"M-300 " + (88+i*2.25) + " q 65 "+(vary(i)*59)+" 150 0 t 150 0 t 150 0 t 150 0"} fill="none" stroke="#aa537e" opacity=".21"/>)}
    {Array.from({length:23},(_,i)=>{
      const x = (i-11)*26, y = -69 + 6*vary(i);
      return <g key={i} transform={"translate("+x+" 0)"}>
        <path d={"M-13 73 Q-9 5 -13 "+y+" Q1 "+(y-6)+" 13 "+y+" Q17 5 13 73Z"} fill="url(#slide-cell)" stroke="#b87599"/>
        <g data-part="nucleus" fill="url(#slide-purple)">
          <ellipse cx={i===11 ? 5 : vary(i)*5} cy={i===11 ? -4 : 15+vary(i+6)*31} rx="8.6" ry="19"/>
        </g>
        <g data-part="cilia">
          <rect x="-13" y={y-26} width="26" height="28" fill="transparent"/>
          {Array.from({length:12},(_,k)=><path key={k} d={"M"+(k*2.2-13)+" "+y+" q -4 -11 3 "+(-21+4*vary(i+k))}
            fill="none" stroke={k%2 ? "#9e5587" : "#783f74"} strokeWidth="1.3"/>)}
        </g>
      </g>;
    })}
    <path data-part="base" d="M-300 73H300" stroke="#ba487a" strokeWidth="9"/>
  </>;
}

function Muscle() {
  return <g transform="rotate(-6)">
    {Array.from({length:11},(_,i)=><g key={i} transform={"translate(0 "+(i-5)*52+")"}>
      <path data-part="fiber" d="M-310 -20 Q-130 -26 0 -22 T310 -23 V20 Q100 25 0 22 T-310 23Z" fill="url(#slide-fiber)" stroke="#b55268" strokeWidth="1.4"/>
      <g data-part="bands">
        {Array.from({length:52},(_,j)=><path key={j} d={"M"+(j*12-302+3*vary(i))+" -21q 4 21 0 43"} stroke="#963655" strokeWidth="4.8" opacity=".39" fill="none"/>)}
      </g>
      <g stroke="#ffe7d0" opacity=".3" pointerEvents="none">
        {Array.from({length:8},(_,k)=><path key={k} d={"M-310 "+(k*5-17)+"q120 -5 290 0t330 0"} fill="none" strokeWidth=".85"/>)}
      </g>
      <g data-part="nucleus" fill="url(#slide-purple)">
        {[-205,-48,102,231].map((x,j)=><ellipse key={j} cx={i===6&&j===1 ? -31 : x+vary(i+j)*40} cy={i===6&&j===1 ? 14 : j%2 ? -14 : 14} rx="17" ry="5.6"/>)}
      </g>
    </g>)}
  </g>;
}

const Specimen = memo(function Specimen({slide}) {
  return <>
    <defs>
      <radialGradient id="slide-red"><stop stopColor="#fce5dd"/><stop offset=".36" stopColor="#f6c4bf"/><stop offset=".7" stopColor="#df7e8a"/><stop offset="1" stopColor="#ef9d9e"/></radialGradient>
      <radialGradient id="slide-white"><stop stopColor="#e9d5df"/><stop offset="1" stopColor="#d3b3de"/></radialGradient>
      <radialGradient id="slide-purple"><stop stopColor="#9258a4"/><stop offset="1" stopColor="#563277"/></radialGradient>
      <linearGradient id="slide-cell"><stop stopColor="#b473ac"/><stop offset=".4" stopColor="#f1b9cf"/><stop offset="1" stopColor="#d88fb9"/></linearGradient>
      <linearGradient id="slide-fiber" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#bc577d"/><stop offset=".5" stopColor="#ee9bae"/><stop offset="1" stopColor="#d5748a"/></linearGradient>
      <filter id="slide-grain"><feTurbulence baseFrequency=".42" numOctaves="3" seed="23" type="fractalNoise"/></filter>
    </defs>
    <rect width="800" height="800" x="-400" y="-400" fill="#fff3eb"/>
    {slide === "blood" ? <Blood/> : slide === "airway" ? <Airway/> : <Muscle/>}
    <rect x="-300" y="-300" width="600" height="600" filter="url(#slide-grain)" opacity=".26" pointerEvents="none"/>
  </>;
});

const limit = (value, max) => Math.min(max,Math.max(-max,value));
export default function SlideViewer({ slide, selected, onSelect, quiz }) {
  const [lens, setLens] = useState(1);
  const [focus, setFocus] = useState(0);
  const [labels, setLabels] = useState(true);
  const [pan, setPan] = useState([0,0]);
  const drag = useRef(null);
  const zoom = [1,2,4][lens];
  const half = 240 / zoom;
  const bound = 262 - half;
  const [x,y] = pan.map(v => limit(v,bound));
  const mark = marks[slide.id][selected];
  const [focused, setFocused] = useState(selected);
  if (focused !== selected) {
    setFocused(selected);
    if (mark && lens > 0) setPan(mark);
  }
  function changeLens(next) {
    setLens(next);
    if (mark && !quiz) setPan(mark);
    else setPan([x,y]);
  }
  function reset() { setLens(1); setPan([0,0]); setFocus(0); }
  function move(event) {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX-start.x, dy = event.clientY-start.y;
    if (Math.hypot(dx,dy) > 4) start.moved = true;
    if (!start.moved) return;
    const scale = (2*half)/event.currentTarget.getBoundingClientRect().width;
    setPan([limit(start.cx-dx*scale,bound),limit(start.cy-dy*scale,bound)]);
  }
  return <div className="scope-view">
    <div className="scope-lens">
      <svg viewBox={[x-half,y-half,2*half,2*half].join(" ")} aria-label={slide.name+" specimen"}
        style={{filter:"blur("+Math.abs(focus)*.5+"px)"}}
        onPointerDown={event => {
          if (event.button !== 0) return;
          drag.current = {x:event.clientX,y:event.clientY,cx:x,cy:y,id:event.target.closest("[data-part]")?.dataset.part};
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={move} onPointerCancel={()=>{drag.current=null;}}
        onPointerUp={() => {
          const start = drag.current;
          drag.current=null;
          if (start?.id && !start.moved) onSelect(start.id);
        }}>
        <Specimen slide={slide.id}/>
        {mark && <circle pointerEvents="none" cx={mark[0]} cy={mark[1]} r={selected === "white" ? 40 : 27} stroke="#145d65" strokeWidth={2.5/zoom} fill="none" strokeDasharray="5 2"/>}
      </svg>
      {labels && !quiz && slide.parts.map(({id,name},i)=>{
        const [a,b] = marks[slide.id][id];
        const left=(a-x)/half,top=(b-y)/half;
        if (Math.hypot(left,top)>.89) return null;
        return <button className="slide-tag" key={id} type="button" onClick={()=>onSelect(id)}
          aria-pressed={id===selected} style={{left:(50+left*50)+"%",top:(50+top*50)+"%", "--shift": i===0 ? "-115%" : "28%"}}>{name}</button>;
      })}
    </div>
    <div className="study-bar">
      {[100,200,400].map((n,i)=><button key={n} className="study-btn" type="button" onClick={()=>changeLens(i)} aria-pressed={lens===i}>{n}×</button>)}
      <label><Focus size={15}/> Focus<input type="range" aria-label="Focus" min="-8" max="8" value={focus} onChange={e=>setFocus(Number(e.target.value))}/></label>
      {!quiz && <button className="study-btn" type="button" aria-label="Slide labels" title="Slide labels" aria-pressed={labels} onClick={()=>setLabels(!labels)}><Tags size={15}/></button>}
      <button type="button" className="study-btn" aria-label="Reset slide" onClick={reset}><Crosshair size={15}/></button>
    </div>
  </div>;
}
