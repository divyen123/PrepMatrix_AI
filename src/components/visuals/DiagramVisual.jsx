import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import useStagePlayer from "../../hooks/useStagePlayer.js";
import useVisualQuiz from "../../hooks/useVisualQuiz.js";
import { layoutDiagram } from "../../utils/diagramLayout.js";
import { hueOf } from "../../utils/studyVisualHues.js";
import StageControls from "./StageControls.jsx";
import { QuizPrompt } from "./VisualQuiz.jsx";

const NO_LINKS = Object.freeze([]);

export default function DiagramVisual({ paused = false, visual }) {
  const arrow = useId();
  const view = useRef(null);
  const [room, setRoom] = useState(Infinity);
  const layout = useMemo(() => layoutDiagram(visual, room), [room, visual]);
  const quiz = useVisualQuiz(visual);
  const rows = [...new Set(layout.nodes.map((node) => node.y))].sort((first, second) => first - second);
  // A walk goes down the rows, and from left to right along each. Boxes in one row share a colour.
  const walk = [...layout.nodes].sort((first, second) => first.y - second.y || first.x - second.x);
  const player = useStagePlayer(walk, { paused: paused || quiz.testing });
  const [walking, setWalking] = useState(false);
  const chosen = walking && !quiz.testing ? walk[player.index].id : null;
  const hues = new Map(layout.nodes.map((node) => [node.id, hueOf(rows.indexOf(node.y), rows.length)]));
  const choose = (id) => {
    if (quiz.testing) { quiz.answer(id); return; }
    setWalking(id !== chosen);
    player.goTo(walk.findIndex((node) => node.id === id));
  };
  // Nothing is chosen at first, so the first step of a walk opens the first box.
  const controls = walking ? player : {
    ...player, index: 0, atStart: true, atEnd: false,
    next: () => { setWalking(true); player.goTo(0); },
    toggle: () => { setWalking(true); player.goTo(0); player.toggle(); },
  };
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
  const linked = chosen ? visual.edges.filter((edge) => edge.from === chosen || edge.to === chosen) : NO_LINKS;
  const near = new Set([chosen, ...linked.flatMap((edge) => [edge.from, edge.to])]);
  const node = visual.nodes.find((item) => item.id === chosen);
  return (
    <>
      <div aria-label={`${visual.title}, diagram`} className="study-diagram study-stage" ref={view} role="group" tabIndex={0}>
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
              return <path className={`study-tone${isNear ? " is-near" : ""}`} d={edge.path} key={index} style={{ "--hue": hues.get(edge.from) }} markerEnd={`url(#${arrow}-${isNear ? "near" : "rest"})`} />;
            })}
          </svg>
          {layout.edges.map((edge, index) => edge.label && (
            <span className={`study-diagram-label${linked.some((item) => item.from === edge.from && item.to === edge.to) ? " is-near" : ""}`} key={index} style={{ left: edge.labelX, top: edge.labelY }}>{edge.label}</span>
          ))}
          {layout.nodes.map((item) => (
            <button
              aria-pressed={quiz.testing ? undefined : item.id === chosen}
              className={`study-bare study-tone${item.id === chosen ? " is-chosen" : near.has(item.id) ? " is-near" : ""}${quiz.lookOf(item.id)}`}
              key={item.id}
              onClick={() => choose(item.id)}
              style={{ left: item.x, top: item.y, width: item.width, height: item.height, "--hue": hues.get(item.id) }}
              type="button"
            ><b className="study-tile">{item.label}</b></button>
          ))}
        </div>
      </div>
      {quiz.testing ? <QuizPrompt className="study-diagram-note" quiz={quiz} /> : (
        <div aria-live={player.playing ? "off" : "polite"} className="study-diagram-note">
          {node ? (
            <>
              <strong>{node.label}</strong>
              {node.detail && <p>{node.detail}</p>}
              <ul>{linked.map((edge, index) => (
                <li key={index}>{edge.from === chosen ? "To" : "From"} {labels.get(edge.from === chosen ? edge.to : edge.from)}{edge.label && `: ${edge.label}`}</li>
              ))}</ul>
            </>
          ) : <span>Tap a box to see what it does and what it connects to, or play a walk through all of them.</span>}
        </div>
      )}
      <StageControls count={walk.length} idle={walking ? "" : `${walk.length} boxes`} noun="Box" player={controls} quiz={quiz} />
    </>
  );
}
