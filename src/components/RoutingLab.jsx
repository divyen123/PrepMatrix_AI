import { useMemo, useState } from "react";
import { Info, Link2, Link2Off, Minus, Plus, Route } from "lucide-react";
import ExperimentStage from "./ExperimentStage";
import { createRoutingScene } from "./routingScene.js";
import { INITIAL_LINKS, ROUTERS, linkId, routingFrames } from "../utils/routingLab.js";
import "./RoutingLab.css";

const name = id => id[0] + "–" + id[1];
const distance = value => Number.isFinite(value) ? value : "∞";

function RouteSummary({ frame, selected, edit }) {
  const edge = frame.links[selected];
  return (
    <div className="rt-summary" data-off={!frame.path.length || undefined}>
      <Route size={17}/>
      <strong>{frame.path.length ? frame.path.join(" → ") : "No route to D"}</strong>
      {edge ?
        <button type="button" className="pl-btn" onClick={() => edit(selected, { up: !edge.up })}>
          {edge.up ? "Disconnect " : "Reconnect "}{name(selected)}
        </button> : <span>Total cost <b>{distance(frame.cost)}</b></span>}
    </div>
  );
}

function RouterInspector({ frame, selected }) {
  const edge = frame.links[selected];
  if (edge) {
    return <p><b>{name(selected)}</b> {edge.up
      ? "costs " + edge.cost + " in either direction. Increase its cost or disconnect it to test another route."
      : "is disconnected. Reconnect it to make this link available again at cost " + edge.cost + "."}</p>;
  }
  if (ROUTERS.includes(selected)) {
    const index = frame.path.indexOf(selected);
    return <p><b>Router {selected}</b> {selected === "D"
      ? "is the destination. If its cost stays infinite, the packet cannot reach it."
      : index >= 0 ? "forwards packets for D to router " + frame.path[index + 1] + " on the chosen route."
        : "is outside the chosen path. Changing costs or taking a link offline may bring it into use."}</p>;
  }
  return <p>Each number on a cable is its cost in both directions. Click a cable or router to inspect it.</p>;
}

function RouteDetails({ frame, selected, inspect, edit }) {
  return (
    <div className="rt-details">
      <section className="pl-detail">
        <h4><Info size={15}/>Link costs</h4>
        <RouterInspector frame={frame} selected={selected}/>
        <div className="rt-edges">
          {Object.entries(frame.links).map(([id, edge]) => (
            <div key={id} className="rt-edge" data-off={!edge.up || undefined}>
              <button type="button" className="pl-btn pl-quiet" aria-label={"Inspect link " + id}
                aria-pressed={id === selected} onClick={() => inspect(id)}>{name(id)}</button>
              <button type="button" className="pl-btn" aria-label={"Decrease cost of " + id}
                disabled={edge.cost === 1} onClick={() => edit(id, { cost: edge.cost - 1 })}><Minus size={14}/></button>
              <samp>{edge.cost}</samp>
              <button type="button" className="pl-btn" aria-label={"Increase cost of " + id}
                disabled={edge.cost === 20} onClick={() => edit(id, { cost: edge.cost + 1 })}><Plus size={14}/></button>
              <button type="button" className="pl-btn rt-toggle" aria-label={(edge.up ? "Disconnect " : "Reconnect ") + id}
                onClick={() => edit(id, { up: !edge.up })}>
                {edge.up ? <Link2 size={15}/> : <Link2Off size={15}/>}
                {edge.up ? "Disconnect" : "Reconnect"}
              </button>
            </div>
          ))}
        </div>
      </section>
      <section className="pl-detail rt-costs">
        <h4>Best known costs from A</h4>
        <div>
          {ROUTERS.map(id => (
            <button type="button" key={id} className="pl-btn" aria-pressed={selected === id}
              aria-label={"Inspect router " + id} onClick={() => inspect(id)}
              data-final={frame.settled.includes(id) || undefined}>
              {id}<samp>{distance(frame.distances[id])}</samp>
            </button>
          ))}
        </div>
        <p>Green costs are final. ∞ means no path found yet.</p>
      </section>
    </div>
  );
}

const positions = {
  A: [12, 50], B: [50, 14], C: [50, 86], D: [88, 50],
  AB: [31, 32], AC: [31, 68], BC: [50, 50], BD: [69, 32], CD: [69, 68],
};

function RoutingDiagram({ frame, selected, inspect }) {
  return (
    <div className="rt-diagram">
      <svg aria-hidden="true">
        {Object.entries(frame.links).map(([id, edge]) => {
          const [a, b] = [...id].map(key => positions[key]);
          const live = frame.path.some((node, i) => i > 0 && linkId(frame.path[i - 1], node) === id);
          return <line key={id} x1={a[0] + "%"} y1={a[1] + "%"} x2={b[0] + "%"} y2={b[1] + "%"}
            stroke={!edge.up ? "#ff9b97" : live ? "#61e6ce" : "#597b9e"} strokeWidth="3" strokeDasharray={edge.up ? undefined : "5 4"}/>;
        })}
      </svg>
      {Object.entries(positions).map(([id, [x, y]]) => {
        const link = frame.links[id];
        const live = link ? frame.from && linkId(frame.from, frame.to) === id : frame.active === id;
        return (
          <button type="button" key={id} className="pl-btn" aria-pressed={selected === id}
            aria-label={link ? "Link " + id + ", " + (link.up ? "cost " + link.cost : "disconnected") : "Router " + id}
            style={{ left: x + "%", top: y + "%" }}
            data-live={live || undefined} data-off={link && !link.up || undefined} onClick={() => inspect(id)}>
            {link ? (link.up ? link.cost : "Off") : id}
          </button>
        );
      })}
    </div>
  );
}

export default function RoutingLab({ speed, setSpeed }) {
  const [links, setLinks] = useState(INITIAL_LINKS);
  const frames = useMemo(() => routingFrames(links), [links]);
  function edit(id, change) {
    setLinks(current => ({ ...current, [id]: { ...current[id], ...change } }));
  }
  return (
    <ExperimentStage title="Routing" summary="Lowest cost from A to D"
      frames={frames} speed={speed} setSpeed={setSpeed} onReset={() => setLinks(INITIAL_LINKS)}
      controls={props => <RouteSummary {...props} edit={edit}/>} details={props => <RouteDetails {...props} edit={edit}/>}
      createScene={createRoutingScene} diagram={RoutingDiagram}/>
  );
}
