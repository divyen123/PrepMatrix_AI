import { useLayoutEffect, useRef } from "react";
import { Eye, Route } from "lucide-react";
import { createLabScene } from "./placementLabRenderer.js";
import "./PlacementLabScene.css";

function ReadingGuide({ frames, frame, onSeek, sentinel }) {
  const { values, operation, cursor, visited, stage } = frame;
  if (operation === "traverse") {
    const visits = frames.filter(step => step.stage === "visit");
    const end = cursor === values.length;
    const hint = end ? "End reached" : cursor == null ? "Visit each node in order"
      : stage === "advance" ? "Follow the next link" : stage === "visit" ? "Read " + values[cursor]
      : stage === "start" ? "Start at head" : "Check current";
    return <div className="scene-guide scene-walk">
      <span><Route size={17}/>Traversal</span>
      <span>{hint}</span>
      <div role="group" aria-label="Jump to a visit">
        {visits.map((visit, i) =>
          <button key={i} type="button" className="pl-btn" aria-label={`Visit node ${i + 1} with value ${values[i]}`}
            data-visited={visited > i || undefined} aria-current={cursor === i ? "step" : undefined}
            data-target={frame.readIndex === i || undefined} onClick={() => onSeek(frames.indexOf(visit))}>
            {values[i]}
          </button>)}
        <button type="button" className="pl-btn" aria-label="Go to the end of traversal"
          aria-current={end ? "step" : undefined} onClick={() => onSeek(frames.length - 1)}>{sentinel}</button>
      </div>
    </div>;
  }
  if (operation !== "peek" && operation !== "front") return null;
  const peek = operation === "peek";
  const value = values[peek ? values.length - 1 : 0];
  const read = stage === "change" || stage === "output";
  const hint = value == null ? "Nothing to read"
    : stage === "init" ? (peek ? "See what would pop" : "See who is next")
    : stage === "check" ? (peek ? "Find the top" : "Find the oldest item")
    : stage === "change" ? "Read " + value + " in place" : (peek ? "Stack unchanged" : "Queue unchanged");
  return <div className="scene-guide">
    <span><Eye size={17}/>{peek ? "Peek" : "Front"}</span>
    <span>{hint}</span>
    <button type="button" className="pl-btn" aria-label="Jump to the read step" disabled={value == null}
      data-target={stage === "change" || undefined} data-visited={read || undefined}
      onClick={() => onSeek(frames.findIndex(step => step.stage === "change"))}>item = {read ? value : "?"}</button>
  </div>;
}

export default function PlacementLabScene({ labId, frame, frames, capacity, selected, onSelect, onSeek, resetKey, onUnavailable, speed, language, world, onDrop }) {
  const host = useRef(null);
  const scene = useRef(null);
  const handlers = useRef({});
  const sentinel = language === "javascript" ? "null" : "None";

  useLayoutEffect(() => {
    handlers.current = { onSelect, onUnavailable };
  }, [onSelect, onUnavailable]);

  useLayoutEffect(() => {
    const unavailable = () => handlers.current.onUnavailable?.();
    try {
      scene.current = createLabScene(host.current, id => handlers.current.onSelect(id), unavailable);
    } catch {
      unavailable();
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    scene.current?.update({ labId, frame, capacity, selected, resetKey, speed, sentinel, world, onDrop });
  }, [labId, frame, capacity, selected, resetKey, speed, sentinel, world, onDrop]);

  return (
    <div className="placement-lab-view">
      <div ref={host} className="placement-lab-scene" role="group" tabIndex={0}
        aria-label="Interactive 3D model. Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom. Home resets the view."/>
      {frames && onSeek && <ReadingGuide frames={frames} frame={frame} onSeek={onSeek} sentinel={sentinel}/>}
    </div>
  );
}
