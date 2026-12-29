import { useState } from "react";
import { ArrowRight, Check, Database, LockKeyhole, Cpu, Sparkles, CircleHelp } from "lucide-react";
import { range, total } from "../utils/arcadeSimulation.js";
import { ARCADE_GROUPS } from "../utils/labProgress.js";
import "./SimulationBoard.css";

const colors = ["#5fe4ce", "#a9a0ff", "#ffb96c", "#78caff", "#ff9fc1", "#b3e780"];
const tint = i => ({ "--tone": colors[i] });
const names = "ABCDEF";

function Table({ heads, rows, widths, label }) {
  const cols = { gridTemplateColumns: widths || "repeat(" + heads.length + ",minmax(0,1fr))" };
  return <div role="table" aria-label={label} className="sim-table">
    <div role="row" style={cols}>{heads.map((s,i) => <b key={i} role="columnheader">{s}</b>)}</div>
    {rows.map(({ cells, active, muted, hover },i) =>
      <div key={i} role="row" style={cols} data-active={active} data-muted={muted} data-hover={hover}>
        {cells.map((s,j) => <span key={j} role="cell">{s}</span>)}
      </div>)}
  </div>;
}

function Meter({ amount, color }) {
  return <span className="sim-meter" style={tint(color)}><i style={{ width: amount + "%" }}/></span>;
}

function Dispatch({ jobs, left, segments, clock, hover, preemptive }) {
  const end = total(jobs.map(job => job[1]));
  const candidate = jobs.findIndex((job,i) => hover === "P"+(i+1) && left[i] && job[0] <= clock);
  const nextArrival = Math.min(...jobs.map(job => job[0]).filter(t => t > clock));
  return <>
    <div className="sim-timeline" aria-label="CPU timeline">
      {segments.map(({ i,start,end: stop }) =>
        <span key={start} style={{ ...tint(i), width: 100*(stop-start)/end + "%" }} title={"P"+(i+1)+" · "+start+"–"+stop}>
          P{i+1}<small>{start}</small>
        </span>)}
      {candidate >= 0 && <span className="sim-preview" style={{ ...tint(candidate),
        width: 100*Math.min(left[candidate], preemptive ? nextArrival-clock : Infinity)/end + "%" }}>
        {hover}
      </span>}
      <b style={{ left: 100*clock/end + "%" }}>{clock}</b>
      {clock < end && <em>{end}</em>}
    </div>
    <Table label="Processes" heads={["Job", "Arrival", "Burst", "Remaining", "State"]} widths=".7fr 1fr .8fr 1.55fr 1.2fr"
      rows={jobs.map(([arrival,burst],i) => ({
        cells: [<b style={{ color: colors[i] }}>P{i+1}</b>, arrival, burst,
          <><Meter amount={100*left[i]/burst} color={i}/>{left[i]}</>, !left[i] ? "Done" : arrival <= clock ? "Ready" : "Later"],
        muted: !left[i], hover: hover === "P"+(i+1),
      }))}/>
  </>;
}

function Paging({ frames, requests, history, hover }) {
  return <div className="sim-pages" style={{ gridTemplateColumns: "1.5fr repeat(" + requests.length + ",minmax(0,1fr))" }}>
    <strong>Page</strong>
    {requests.map((page,i) => <b key={i} data-live={i === history.length}>{page}</b>)}
    {frames.map((_,j) => <div key={j} data-hover={hover === "F"+(j+1)}>
      <strong>F{j+1}</strong>
      {requests.map((_,i) => <span key={i} data-live={i === history.length} data-write={history[i]?.i === j}>
        {history[i]?.values[j] ?? "·"}</span>)}
    </div>)}
    <strong>H / F</strong>
    {requests.map((_,i) => <small key={i} data-hit={history[i]?.hit}>{history[i] ? history[i].hit ? "H" : "F" : ""}</small>)}
    <em>H = hit · F = fault · Highlighted cells show the accessed frame</em>
  </div>;
}

function Seek({ tracks, pending, path, hover }) {
  const head = path.at(-1);
  const points = path.map((x,i) => x*5 + "," + (24 + i*125/tracks.length)).join(" ");
  const y = 24 + (path.length-1)*125/tracks.length;
  return <svg className="sim-seek" viewBox="-14 -5 528 175" role="img" aria-label={"Head path " + path.join(" to ")}>
    {tracks.map(x => <g key={x}>
      <path d={"M"+x*5+" 16v145"} stroke={+hover === x ? "#fff" : "#3f526c"} strokeDasharray="3 4"/>
      <text x={x*5} y="8" fill={+hover === x ? "#fff" : pending.includes(x) ? "currentColor" : "#a4b4cb"}>{x}</text>
    </g>)}
    {pending.map(x => <circle key={x} cx={x*5} cy={y+125/tracks.length} r="5" fill="#243851" stroke="currentColor"/>)}
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.7"/>
    {path.map((x,i) => <circle key={i} cx={x*5} cy={24+i*125/tracks.length} r="3.7" fill="currentColor"/>)}
    {pending.includes(+hover) && <path d={"M"+head*5+" "+y+"L"+(+hover*5)+" "+(y+125/tracks.length)} stroke="white" strokeWidth="2" strokeDasharray="5 4"/>}
    <circle cx={head*5} cy={y} r="10" stroke="currentColor" fill="currentColor" fillOpacity=".23"/>
    <circle cx={head*5} cy={y} r="4" fill="white"/>
  </svg>;
}

function Allocation({ pools, free, placed, hover }) {
  return <div className="sim-memory">
    {pools.map((size,i) => <div key={i} data-hover={hover === names[i]} style={tint(i)}>
      <b>{names[i]}</b>
      <div style={{ width: (size / Math.max(...pools))*100 + "%" }}>
        {placed.filter(p => p.i === i).map(({ size: n },j) =>
          <span key={j} style={{ width: n/size*100 + "%" }}>{n}</span>)}
      </div>
      <samp>{free[i]} / {size} free</samp>
    </div>)}
    <em>Filled = allocated · Striped = free space in MB</em>
  </div>;
}

function Tokens({ values, work }) {
  return <span className="sim-tokens">{values.map((n,i) =>
    <b key={i} style={tint(i)} data-short={work && n > work[i]}>{names[i]} {n}</b>)}</span>;
}

function Banker({ work, held, need, sequence, hover }) {
  return <>
    <div className="sim-caption">Available <Tokens values={work}/></div>
    <Table label="Resource check" heads={["Job", "Held", "Still needed"]} widths=".6fr 1.7fr 1.7fr"
      rows={need.map((values,i) => ({
        cells: ["P"+(i+1), <Tokens values={held[i]}/>, sequence.includes(i) ? "Released" : <Tokens values={values} work={work}/>],
        muted: sequence.includes(i), hover: hover === "P"+(i+1),
      }))}/>
  </>;
}

function Translation({ size, map, addr, page, protectedPage, hover }) {
  return <>
    <div className="sim-caption">{addr != null && <><b>{addr}</b><ArrowRight size={15}/>
      Page {page ?? "?"} + offset {page == null ? "?" : addr % size}<span>·</span></>}{size} bytes per page</div>
    <Table label="Page table" heads={["Page", "Bytes", "Frame", "Access"]} widths=".7fr 1fr 1fr 1.3fr"
      rows={map.map((frame,i) => ({
        cells: ["P"+i, i*size+"–"+((i+1)*size-1), frame < 0 ? "Absent" : frame, frame < 0 ? "—" : i === protectedPage ? "Read only" : "Read / write"],
        active: page === i, hover: hover === "P"+i,
      }))}/>
  </>;
}

function Joins({ customers, owners, row, used, join, hover }) {
  const selected = owners.findIndex((_,i) => hover === "O"+(i+1));
  const center = (index,count) => (index+1.5)/(count+1)*100;
  return <>
    <div className="sim-caption">Customers <b>{join} JOIN</b> Orders</div>
    <div className="sim-tables">
      <Table label="Customers" heads={["ID","Name"]} rows={customers.map((name,i) => ({ cells: [i+1,name], active: row === i }))}/>
      {selected < 0 || row == null ? <ArrowRight size={19}/> :
        <svg className="sim-link" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1={center(row,customers.length)} x2="100" y2={center(selected,owners.length)}
            stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        </svg>}
      <Table label="Orders" heads={["Order","Owner"]} rows={owners.map((owner,i) => ({
        cells: ["O"+(i+1),owner], muted: used.includes(i), hover: hover === "O"+(i+1),
      }))}/>
    </div>
  </>;
}

function Groups({ sales, teams, computed, floor, limit, i }) {
  return <>
    <div className="sim-query">
      SELECT team, SUM(amount) FROM sales {floor > 0 && <>WHERE amount &gt;= {floor} </>}
      GROUP BY team {limit > 0 && <>HAVING SUM(amount) &gt;= {limit} </>}ORDER BY SUM(amount) DESC
    </div>
    <Table label="Sales by team" heads={["Team", "Sales", "Sum"]} widths="1fr 2fr 1fr" rows={teams.map((team,j) => ({
      cells: [team, <span className="sim-tokens">{sales.filter((_,k) => k%3 === j).map(n =>
        <b key={n} style={tint(j)} data-filter={n < floor}>{n}</b>)}</span>, computed[j] ?? "?"], active: i === j,
    }))}/>
  </>;
}

function IndexScan({ keys, lo, hi, leaf, hover }) {
  return <div className="sim-tree">
    <div>{[3,6,9].map(i => <b key={i}>{keys[i]}</b>)}</div>
    <svg aria-hidden="true" viewBox="0 0 400 50" preserveAspectRatio="none">
      {range(4).map(i => <path key={i} stroke={leaf === i ? "currentColor" : "#6582ac"}
        d={"M"+(140+40*i)+" 0V10L"+(50+i*100)+" 40V50"} fill="none" strokeWidth="2"/>)}
    </svg>
    <section>{range(4).map(i => <div key={i} data-active={leaf === i} data-hover={hover === "L"+(i+1)}>
      <strong>L{i+1}</strong>
      {keys.slice(3*i,3*i+3).map(key => <b key={key} data-match={leaf != null && key >= lo && key <= hi}>{key}</b>)}
      {i < 3 && <ArrowRight size={15}/>}
    </div>)}</section>
    <em>Root separators above · Linked data leaves below</em>
  </div>;
}

function Locks({ owners, waiting, finished, t, x }) {
  return <>
    <div className="sim-locks">{[..."ABC"].map(row =>
      <div key={row} data-active={row === x}><LockKeyhole size={16}/> {row}<b>{owners[row] ? "T" + owners[row] : "Free"}</b></div>)}</div>
    <Table label="Wait graph" heads={["Job", "Holds", "Waits for", "State"]} widths=".7fr 1fr 1.3fr 1.6fr" rows={[1,2,3].map(i => ({
      cells: ["T"+i, Object.keys(owners).filter(key => owners[key] === i).join(", ") || "—",
        waiting[i] ? "→ T" + owners[waiting[i]] : "—", finished[i] || (waiting[i] ? "Blocked" : "Active")],
      active: i === t, muted: !!finished[i],
    }))}/>
  </>;
}

function Recovery({ writes, committed, i, phase }) {
  return <>
    <div className="sim-caption">{phase === "Redo" ? "↓ Redo" : phase === "Undo" ? "↑ Undo" : "Recovered"}
      <span>·</span> Committed <b>{committed.map(t => "T"+t).join(", ")}</b></div>
    <Table label="Write log" heads={["#", "Writer", "Item", "Before", "After"]} widths=".5fr 1fr .9fr 1fr 1fr"
      rows={writes.map(([t, before, after],j) => ({
        cells: [j+1, "T"+t, names[t-1], before, after], active: i === j,
        muted: phase === "Undo" && committed.includes(t),
      }))}/>
  </>;
}

function Closure({ attrs, known, start, rules, hover }) {
  return <>
    <div className="sim-caption">{start ? "Closure of "+start : "Relation"}
      <span className="sim-attrs">{[...attrs].map(c => <b key={c} data-active={known.includes(c)}>{c}</b>)}</span>
    </div>
    <div className="sim-rules">{rules.map(([lhs,rhs],i) =>
      <div key={i} data-hover={hover === lhs+" → "+rhs}>
        <small>{i+1}</small><b>{lhs}</b><ArrowRight size={15}/>{rhs}
        {known.includes(rhs) && <Check size={14}/>}
      </div>)}</div>
    <em>Highlighted letters are known · A check means the output is already known</em>
  </>;
}

const diagrams = {
  dispatch: Dispatch, paging: Paging, seek: Seek, allocation: Allocation, banker: Banker, translation: Translation,
  joins: Joins, groups: Groups, indexScan: IndexScan, locks: Locks, recovery: Recovery, closure: Closure,
};

export default function SimulationBoard({ id, view, policy, rule, info, onMove, disabled, error, target }) {
  const [preview, setPreview] = useState(null);
  const Diagram = diagrams[id];
  const Icon = ARCADE_GROUPS.os.includes(id) ? Cpu : Database;
  const hover = target ?? (preview?.index === view.index ? preview.label : null);
  return <div className="sim-board" data-game={id}>
    <div className="sim-policy"><Icon size={15}/>{policy}</div>
    <details className="sim-help">
      <summary><CircleHelp size={15}/>{policy} · Rules</summary>
      <div>{rule} {info.tip}</div>
    </details>
    <div className="sim-diagram"><Diagram {...view.scene} hover={hover}/></div>
    {view.complete ? <div className="sim-cleared"><Sparkles size={18}/>All decisions resolved</div> :
      <div className="sim-options" role="group" aria-label="Choose an action">
        {view.options.map(({ label, sub, note, tone }) => {
          const show = () => setPreview({ index: view.index, label });
          return <button type="button" key={label} className="pl-btn sim-action" style={tint(tone)}
            data-key={label} data-target={target === label} data-error={error === label}
            disabled={disabled} onClick={() => onMove(label)} onPointerEnter={show} onPointerLeave={() => setPreview(null)}
            onFocus={show} onBlur={() => setPreview(null)}>
            <b>{label}</b>{sub && <span>{sub}</span>}{note && <small>{note}</small>}
          </button>;
        })}
      </div>}
  </div>;
}
