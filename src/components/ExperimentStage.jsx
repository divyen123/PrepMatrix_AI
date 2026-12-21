import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Crosshair, MousePointer2 } from "lucide-react";
import LabTransport from "./LabTransport";
import "./ExperimentStage.css";

function initialState(frames, step = 0) {
  return { frames, step, playing: false, selected: null, offset: step ? .5 : 0 };
}

function Scene({ createScene, onError, sceneRef, flat, diagram, context }) {
  const { frame, step, selected, inspect } = context;
  const host = useRef(null);

  useLayoutEffect(() => {
    if (flat) return;
    const container = host.current;
    try {
      sceneRef.current = createScene(container, inspect, onError);
    } catch (error) {
      onError(error);
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
      container.replaceChildren();
    };
  }, [createScene, inspect, onError, sceneRef, flat]);

  useLayoutEffect(() => {
    sceneRef.current?.update(frame, selected, step);
  }, [frame, selected, step, sceneRef]);

  return (
    <div className="pl-stage net-stage">
      {flat ? <div className="exp-diagram">
        <small>WebGL unavailable · Interactive diagram</small>
        {diagram(context)}
      </div> : <div className="exp-view" ref={host}/>}
    </div>
  );
}

// The lesson supplies snapshots and a scene. Keep rendering and timekeeping
// separate so a change of speed, a selection or a paused step stays in sync.
export default function ExperimentStage({
  title, summary, frames, speed, setSpeed, createScene, diagram, details, controls,
  onReset, keepStepOnChange = false,
}) {
  const [state, setState] = useState(() => initialState(frames));
  const [flat, setFlat] = useState(false);
  const scene = useRef(null);
  const position = useRef(0);
  const panel = useRef(null);
  const last = frames.length - 1;

  // Changing the experiment inputs can also shorten the lesson, e.g. when
  // a router is disconnected. Avoid showing a frame from the old path.
  if (state.frames !== frames) {
    setState(initialState(frames, keepStepOnChange ? Math.min(last, state.step) : 0));
  }

  const { step, playing, selected, offset } = state;
  const frame = state.frames[step];
  const inspect = useCallback((part, targetStep) => {
    setState(prev => {
      if (Number.isInteger(targetStep)) {
        return { ...initialState(prev.frames, targetStep), selected: part, offset: .5 };
      }
      return { ...prev, playing: false, selected: part };
    });
  }, []);
  const unavailable = useCallback(error => {
    if (error instanceof Error) console.warn("Network lab switched to diagram view", error);
    setFlat(true);
  }, []);
  const seek = next => {
    setState({ ...initialState(frames, next), offset: .5 });
  };
  const play = () => {
    const current = step === last ? initialState(frames) : state;
    setState({ ...current, playing: !playing, selected: null });
  };
  const reset = () => {
    position.current = 0;
    setState(initialState(frames));
    scene.current?.reset();
    scene.current?.sample(0);
    onReset?.();
  };

  useLayoutEffect(() => {
    position.current = offset;
  }, [offset, frame]);
  useLayoutEffect(() => {
    scene.current?.sample(position.current);
  }, [frame, selected, offset]);
  useLayoutEffect(() => {
    if (playing || selected) panel.current.scrollTop = 0;
    // On phones the inspector flows below the model and playback controls.
    // Reveal only the explanation, keeping as much of the model visible as possible.
    if (selected && window.matchMedia("(max-width: 820px)").matches) {
      const description = panel.current.querySelector(".exp-details .pl-detail p");
      if (description?.getBoundingClientRect().bottom > window.innerHeight) {
        description.scrollIntoView({ block: "nearest" });
      }
    }
  }, [playing, selected]);

  useEffect(() => {
    if (!playing) return;
    let request;
    let before = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) scene.current?.sample(.5);
    function tick(now) {
      if (!document.hidden) {
        const dt = Math.min(240, Math.max(0, now - before));
        position.current = Math.min(1, position.current + dt * speed / (frame.duration ?? 3850));
        if (!reduced) scene.current?.sample(position.current);
      }
      before = now;
      if (position.current < 1) {
        request = requestAnimationFrame(tick);
      } else {
        setState(prev => {
          if (prev.frames !== frames || !prev.playing || prev.step !== step) return prev;
          const next = Math.min(last, step + 1);
          return { ...prev, step: next, playing: next < last, offset: next === last ? 1 : 0 };
        });
      }
    }
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [playing, speed, frames, frame, step, last]);

  const context = { frame, step, selected, inspect, seek };
  return (
    <div className="pl-content exp-lab">
      <section className="pl-workbench" aria-label={title + " simulation"}>
        <div className="pl-model">
          <div className="pl-model-bar">
            <div><strong>{title}</strong>{summary && <span>{summary}</span>}</div>
            {!flat && <button type="button" className="pl-btn pl-quiet" aria-label="Reset camera"
              title="Reset camera" onClick={() => scene.current?.reset()}><Crosshair size={17}/></button>}
          </div>
          <Scene context={context} createScene={createScene} diagram={diagram}
            flat={flat} sceneRef={scene} onError={unavailable}/>
          {!flat && <div className="pl-model-foot">
            <span><MousePointer2 size={13}/>Select a part to inspect</span>
            <span className="pl-hint">Drag to rotate · Scroll to zoom</span>
          </div>}
        </div>
        {controls && <div className="pl-operations exp-controls">
          {typeof controls === "function" ? controls(context) : controls}
        </div>}
        <LabTransport step={step} last={last} playing={playing} speed={speed} setSpeed={setSpeed}
          play={play} seek={seek} reset={reset} disabled={last === 0}/>
      </section>
      <aside className="pl-inspector" ref={panel} aria-label="Step by step">
        <div className="pl-explain" aria-live="polite">
          <div className="pl-counter"><span>Step {step + 1} of {state.frames.length}</span></div>
          <h3>{frame.title}</h3><p>{frame.description}</p>
        </div>
        <div className="exp-details">{details(context)}</div>
      </aside>
    </div>
  );
}
