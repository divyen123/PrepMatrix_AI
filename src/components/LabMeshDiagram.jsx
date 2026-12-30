import { useLayoutEffect, useRef } from "react";
import { linkId } from "../utils/routingLab.js";
import "./RoutingLab.css";

export default function LabMeshDiagram({ frame, selected, inspect }) {
  const scroll = useRef(null);
  const { layout, nodes, links, path, active, stop } = frame;
  const columns = layout[nodes.at(-1)][0];
  const rows = Math.max(...Object.values(layout).map(([, y]) => Math.abs(y))) * 2;
  const points = Object.fromEntries(nodes.map(id => {
    const [x, y] = layout[id];
    return [id, [100 * (x + .4) / (columns + .8), 50 + 100 * y / (rows + 1)]];
  }));
  const used = new Set(path.slice(1).map((to, i) => linkId(path[i], to)));
  useLayoutEffect(() => {
    const host = scroll.current;
    const marker = host.querySelector("[data-current]");
    if (!marker) return;
    host.scrollLeft = marker.offsetLeft - host.clientWidth / 2;
    host.scrollTop = marker.offsetTop - host.clientHeight / 2;
  }, [active]);
  return <div ref={scroll} className="rt-map-scroll">
    <div className="rt-map" style={{ minWidth: (columns + 1) * 85, minHeight: (rows + 1) * 82 }}>
      <svg aria-hidden="true" width="100%" height="100%">
        {Object.entries(links).map(([id, edge]) => {
          const [a, b] = [...id].map(key => points[key]);
          return <line key={id} x1={a[0] + "%"} y1={a[1] + "%"} x2={b[0] + "%"} y2={b[1] + "%"}
            stroke={!edge.up ? "#e88984" : used.has(id) ? "#63efda" : "#506e95"}
            strokeWidth={used.has(id) ? 4 : 2} strokeDasharray={edge.up ? undefined : "5 5"}/>;
        })}
      </svg>
      {Object.entries(links).map(([id, edge]) => {
        const [a, b] = [...id].map(key => points[key]);
        return <button key={id} className="pl-btn rt-tag" data-wire={id} data-live={used.has(id) || undefined}
          aria-label={"Link " + id + (edge.up ? ", cost " + edge.cost : ", disconnected")}
          aria-pressed={selected === id} data-off={!edge.up || undefined} onClick={() => inspect(id)}
          style={{ left: (a[0] + b[0]) / 2 + "%", top: (a[1] + b[1]) / 2 + "%" }}>{edge.up ? edge.cost : "×"}</button>;
      })}
      {nodes.map(id => <button key={id} className="pl-btn rt-tag" onClick={() => inspect(id)} aria-pressed={selected === id}
        data-current={active === id || undefined} data-live={path.includes(id) || undefined} data-stop={stop === id || undefined}
        aria-label={"Router " + id} style={{ left: points[id][0] + "%", top: points[id][1] + "%" }}>{id}</button>)}
    </div>
  </div>;
}
