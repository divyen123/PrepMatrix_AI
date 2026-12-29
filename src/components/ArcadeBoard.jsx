import { useLayoutEffect, useRef } from "react";
import { Check } from "lucide-react";

// The accessible controls and edges are also a complete board when the
// browser has no 3D context. Project the pieces onto those same controls.
export default function ArcadeBoard({ id, info, view, onMove, disabled, target, error }) {
  const host = useRef(null);
  const map = useRef(null);
  const renderer = useRef(null);
  const current = useRef(null);
  useLayoutEffect(() => {
    current.current = { nodes: view.nodes, target, error };
    renderer.current?.update(current.current);
  }, [view.nodes, target, error]);
  useLayoutEffect(() => {
    let disposed = false;
    import("./arcadeScene.js").then(({ createArcadeScene }) => {
      if (disposed) return;
      renderer.current = createArcadeScene(host.current, map.current, info);
      renderer.current.update(current.current);
    }).catch(() => renderer.current?.dispose());
    return () => {
      disposed = true;
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [info]);

  function arrowKey(event, node) {
    const vector = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowDown: [0,1], ArrowUp: [0,-1] }[event.key];
    if (!vector) return;
    event.preventDefault();
    const [x,y] = vector;
    let score = Infinity, index = -1;
    view.nodes.forEach((other,i) => {
      const dx = other.x - node.x, dy = other.y - node.y;
      const along = x * dx + y * dy;
      const weight = along + Math.abs(y * dx - x * dy) * 2;
      if (along > 0 && weight < score) { score = weight; index = i; }
    });
    if (index >= 0) map.current.querySelectorAll("button")[index]?.focus();
  }
  const positions = new Map(view.nodes.map(node => [node.id,node]));
  return <div ref={host} className="arc-board" data-shape={info.shape} data-board={id}>
    <div className="arc-map" ref={map} role="group" aria-label={info.topic + " · Choose a node"}>
      <svg width="100%" height="100%" aria-hidden="true">
        {view.edges.map(({ from, to, lit }) => {
          const a = positions.get(from), b = positions.get(to);
          const ends = { x1: a.x + "%", y1: a.y + "%", x2: b.x + "%", y2: b.y + "%" };
          return <g key={from + "-" + to} data-lit={!!lit}>
            <line {...ends} className="arc-cable"/><line {...ends} className="arc-wire"/>
            {lit && <line {...ends} className="arc-pulse"/>}
          </g>;
        })}
      </svg>
      {id === "hash" && <div className="arc-formula" aria-hidden="true">key % {view.nodes.length}</div>}
      {view.nodes.map(n => <button type="button" key={n.id} data-key={n.id} className="arc-node" aria-label={n.aria || n.label}
        disabled={disabled} aria-current={n.active ? "step" : undefined} data-done={n.done} data-empty={n.empty}
        data-target={target === n.id} data-error={error === n.id}
        style={{ left: n.x + "%", top: n.y + "%" }} onKeyDown={e => arrowKey(e,n)} onClick={() => onMove(n.id)}>
        <b key={n.label}>{n.label}</b>
        {n.tag && <span>{n.tag}</span>}{n.done && !n.active && <i><Check size={11} strokeWidth={3}/></i>}
      </button>)}
    </div>
  </div>;
}
