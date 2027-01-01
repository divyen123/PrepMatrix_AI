import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutDiagram } from "../../utils/diagramLayout.js";

export default function DiagramVisual({ visual }) {
  const arrow = useId();
  const view = useRef(null);
  const [room, setRoom] = useState(Infinity);
  const layout = useMemo(() => layoutDiagram(visual, room), [room, visual]);
  const [chosen, setChosen] = useState(null);
  useLayoutEffect(() => {
    const page = view.current;
    const measure = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(page);
      if (page.clientWidth) setRoom(page.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  // A diagram that is still wider than the page opens on its middle, where it starts.
  useLayoutEffect(() => {
    view.current.scrollLeft = (view.current.scrollWidth - view.current.clientWidth) / 2;
  }, [layout]);
  const labels = new Map(visual.nodes.map((node) => [node.id, node.label]));
  const linked = visual.edges.filter((edge) => edge.from === chosen || edge.to === chosen);
  const near = new Set([chosen, ...linked.flatMap((edge) => [edge.from, edge.to])]);
  const node = visual.nodes.find((item) => item.id === chosen);
  return (
    <>
      <div aria-label={`${visual.title}, diagram`} className="study-diagram" ref={view} role="group" tabIndex={0}>
        <div className={chosen ? "has-choice" : ""} style={{ width: layout.width, height: layout.height }}>
          <svg aria-hidden="true" height={layout.height} width={layout.width}>
            <defs>
              {["rest", "near"].map((state) => (
                <marker className={`is-${state}`} id={`${arrow}-${state}`} key={state} markerHeight="10" markerUnits="userSpaceOnUse" markerWidth="10" orient="auto" refX="8" refY="4" viewBox="0 0 8 8">
                  <path d="M0 0L8 4L0 8Z" />
                </marker>
              ))}
            </defs>
            {layout.edges.map((edge, index) => {
              const isNear = linked.some((item) => item.from === edge.from && item.to === edge.to);
              return <path className={isNear ? "is-near" : ""} d={edge.path} key={index} markerEnd={`url(#${arrow}-${isNear ? "near" : "rest"})`} />;
            })}
          </svg>
          {layout.edges.map((edge, index) => edge.label && (
            <span className={`study-diagram-label${linked.some((item) => item.from === edge.from && item.to === edge.to) ? " is-near" : ""}`} key={index} style={{ left: edge.labelX, top: edge.labelY }}>{edge.label}</span>
          ))}
          {layout.nodes.map((item) => (
            <button
              aria-pressed={item.id === chosen}
              className={item.id === chosen ? "is-chosen" : near.has(item.id) ? "is-near" : ""}
              key={item.id}
              onClick={() => setChosen(item.id === chosen ? null : item.id)}
              style={{ left: item.x, top: item.y, width: item.width, height: item.height }}
              type="button"
            >{item.label}</button>
          ))}
        </div>
      </div>
      <div aria-live="polite" className="study-diagram-note">
        {node ? (
          <>
            <strong>{node.label}</strong>
            {node.detail && <p>{node.detail}</p>}
            <ul>{linked.map((edge, index) => (
              <li key={index}>{edge.from === chosen ? "To" : "From"} {labels.get(edge.from === chosen ? edge.to : edge.from)}{edge.label && `: ${edge.label}`}</li>
            ))}</ul>
          </>
        ) : <span>Tap a box to see what it does and what it connects to.</span>}
      </div>
    </>
  );
}
