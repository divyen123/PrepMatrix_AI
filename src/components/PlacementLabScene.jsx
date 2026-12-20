import { useLayoutEffect, useRef } from "react";
import { createLabScene } from "./placementLabRenderer.js";
import "./PlacementLabScene.css";

export default function PlacementLabScene({ labId, frame, capacity, selected, onSelect, resetKey, onUnavailable }) {
  const host = useRef(null);
  const scene = useRef(null);
  const handlers = useRef({});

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
    scene.current?.update({ labId, frame, capacity, selected, resetKey });
  }, [labId, frame, capacity, selected, resetKey]);

  return (
    <div ref={host} className="placement-lab-scene" role="group"
      aria-label="Interactive 3D model. Select a part to inspect it. Drag to rotate and scroll to zoom." />
  );
}
