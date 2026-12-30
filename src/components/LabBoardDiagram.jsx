import { useId } from "react";
import { laneItems } from "../utils/labAssignments.js";
import { stateAt } from "./placementLabModel.js";
import LabMeshDiagram from "./LabMeshDiagram";
import "./LabBoardDiagram.css";

function Railway({ frame, selected, pick }) {
  const { values, next, order, circular } = frame;
  const marker = useId();
  const n = values.length;
  const width = Math.max(320, n * (circular ? 24 : 29));
  const height = Math.max(244, Math.round(width * .84));
  const positions = values.map(value => {
    const index = order.indexOf(value);
    const angle = circular ? Math.PI * 2 * index / n : index * Math.PI * 1.6 / (n-1) - Math.PI * .8;
    return [width/2 + (width/2 - 28)*Math.sin(angle), height/2 - (height/2 - 33)*Math.cos(angle)];
  });
  const end = [width/2, circular ? height/2 : height-39];
  const at = ([x,y]) => ({ left: x * 100 / width + "%", top: y * 100 / height + "%" });
  return <div className="lbd-rail" style={{ "--rail-width": width + "px", "--rail-height": height + "px" }}>
    <svg viewBox={"0 0 " + width + " " + height} preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
      <defs>{["#68e4d2", "#ffc380"].map((color, i) =>
        <marker key={color} id={marker+i} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 Z" fill={color}/></marker>)}</defs>
      {positions.map(([x,y],i) => {
        const [tx,ty] = positions[next[i]] ?? end;
        const wrong = (values[next[i]] ?? null) !== (order[order.indexOf(values[i])+1] ?? (circular ? order[0] : null));
        // Bend bypasses into the ring so the line clears any skipped stations.
        const bend = wrong && next[i] != null ? .19 : 0;
        const cx = (x+tx)/2 + (width-x-tx)*bend, cy = (y+ty)/2 + (height-y-ty)*bend;
        const tip = Math.min(23/Math.hypot(cx-tx,cy-ty), .92);
        return <path key={i} d={`M${x} ${y} Q${cx} ${cy} ${tx+(cx-tx)*tip} ${ty+(cy-ty)*tip}`}
          fill="none" stroke={wrong ? "#ffc380" : "#68e4d2"} strokeWidth="2.4" strokeDasharray={wrong ? "5 3" : undefined}
          markerEnd={"url(#" + marker + Number(wrong) + ")"}/>;
      })}
    </svg>
    <small style={at(positions[0])}>HEAD</small>
    {positions.map((point,i) => <button key={values[i]} className="pl-btn" style={at(point)}
      data-state={stateAt(frame,i)} aria-pressed={selected === "item:"+i}
      aria-label={"Node " + values[i] + ", next " + (values[next[i]] ?? "null")} onClick={() => pick("item:"+i)}>
      {values[i]}
    </button>)}
    <button className="pl-btn" style={at(end)} aria-pressed={selected==="null"} onClick={() => pick("null")}>null</button>
  </div>;
}

function Lanes({ frame, stack, button }) {
  return <div className="lbd-lanes" data-stack={stack}>
    {[0, 1].map(lane => {
      const list = laneItems(frame, lane).map((_, i) => button((lane ? frame.split : 0)+i));
      return <div key={lane}>
        <strong>{lane ? "B" : "A"} · {stack ? "Top ↓" : "Front →"}</strong>
        <div>{list.length ? stack ? list.reverse() : list : <span>Empty</span>}</div>
      </div>;
    })}
  </div>;
}

export default function LabBoardDiagram({ m, frame, selected, pick }) {
  if (frame.layout) return <LabMeshDiagram frame={frame} selected={selected ?? frame.active} inspect={pick}/>;
  const button = i => {
    const value = frame.values[i], job = m.jobs?.[value];
    const ready = job && job.release <= frame.clock;
    return <button key={i} className="pl-btn" onClick={() => pick("item:"+i)}
      data-state={stateAt(frame,i)} aria-pressed={selected === "item:"+i}
      aria-label={job ? "Job " + value + ", burst " + job.burst + " ms, released at " + job.release +
        (m.variant === 1 ? ", priority " + job.priority : [2,3,5].includes(m.variant) ? ", deadline " + job.deadline : "") :
        "Value " + value + " at index " + i}>
      {job ? <>
        <strong>J{value} · {job.burst} ms</strong>
        <small>{ready ? "Ready" : "Arrives"} · t{job.release}</small>
        {m.variant !== 0 && m.variant !== 4 && <small>{m.variant === 1 ? "Priority " + job.priority : "Due " + job.deadline + " ms"}</small>}
      </> : <>
        {m.id === "sorting" && <i style={{height: (12+value*1.1)+"px"}}/>}
        <b>{value}</b>
        {frame.split == null && <small>[{i}]</small>}
      </>}
    </button>;
  };
  return <div className={"lbd-board lbd-" + m.id}>
    {frame.order ? <Railway {...{ frame, selected, pick }}/> :
      frame.split != null ? <Lanes stack={m.id === "stack"} {...{ frame, button }}/> :
        <div className="lbd-items">{frame.values.map((_,i) => button(i))}
          {frame.jobs && !frame.values.length && <strong>All jobs complete</strong>}</div>}
  </div>;
}
