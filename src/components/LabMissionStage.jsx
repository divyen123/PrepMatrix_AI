import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Crosshair, MousePointer2, RotateCcw, Undo2 } from "lucide-react";
import { boardFrame, sequence, traversal } from "../utils/labMissions.js";
import { createRoutingScene } from "./routingScene.js";
import { stateAt } from "./placementLabModel.js";
import PlacementLabScene from "./PlacementLabScene";
import LabViewTools from "./LabViewTools";
import "./RoutingLab.css";

function Route({ state, onSelect, reset, unavailable, world, focus }) {
  const host = useRef(null);
  const scene = useRef(null);
  const handlers = useRef({});
  useLayoutEffect(() => { handlers.current = { onSelect, unavailable }; });
  useLayoutEffect(() => {
    try {
      scene.current = createRoutingScene(host.current, id => handlers.current.onSelect?.(id), () => handlers.current.unavailable());
    } catch {
      handlers.current.unavailable();
    }
    return () => scene.current?.dispose();
  }, []);
  useLayoutEffect(() => scene.current?.reset(), [reset]);
  useLayoutEffect(() => scene.current?.setWorld(world), [world]);
  useLayoutEffect(() => {
    const view = scene.current;
    if (!view) return;
    view.update(state, focus ?? state.active);
  }, [state, focus]);
  useLayoutEffect(() => {
    const view = scene.current;
    if (!view) return;
    if (!state.from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      view.sample(1);
      return;
    }
    let request;
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, (now - start) / 520);
      view.sample(t);
      if (t < 1) request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [state]);
  return <div className="mission-route" ref={host}/>;
}

function FlatBoard({ m, frame, onSelect, selected }) {
  const route = m.id === "networks";
  return <div className="pl-diagram mission-flat">
    <span>Interactive diagram</span>
    {route ? <>
      <div>{["A", "B", "C", "D"].map(id => <button key={id} className="pl-btn" onClick={() => onSelect?.(id)}
        aria-pressed={selected ? selected === id : frame.path.includes(id)}>{id}</button>)}</div>
      <div>{Object.entries(frame.links).map(([id, link]) => <span key={id}>{id} · {link.up ? link.cost : "Off"}</span>)}</div>
    </> : <div className={m.model}>
      {frame.values.map((v, i) => <button key={v} className="pl-btn" aria-pressed={selected === "item:" + i}
        data-state={stateAt(frame, i)} onClick={() => onSelect?.("item:" + i)}>
        {m.model === "sorting" && <small>[{i}]</small>}{v}
        {frame.next && " → " + (frame.values[frame.next[i]] ?? "null")}
      </button>)}
      {frame.next && <button className="pl-btn" aria-pressed={selected === "null"} onClick={() => onSelect?.("null")}>null</button>}
    </div>}
  </div>;
}

function Goal({ m, state, complete }) {
  const { id, goal } = m;
  const { output, values } = state;
  let title = "Delivery order", items = goal, done = i => i < output.length, current = output.length;
  if (id === "linked") {
    const walk = traversal(state);
    title = "From head";
    items = [...walk.path, walk.cycle ? "Loop" : "null"];
    done = () => complete;
    current = -1;
  }
  if (id === "sorting") {
    title = "Target order";
    done = i => values[i] === goal[i];
    current = -1;
  }
  if (id === "cpu") {
    title = "CPU timeline";
    items = [...output, ...values.map(() => "–")];
  }
  if (id === "networks") {
    title = "Packet path";
    items = state.path;
    current = items.length - 1;
    done = i => i < current || complete;
  }
  if (id === "search") {
    title = "Target";
    done = () => complete;
    current = 0;
  }
  return <div className="mission-goal">
    <div><span>{title}</span><div className="mission-chips">
      {items.map((v, i) => <b data-state={done(i) ? "done" : current === i ? "current" : undefined} key={i}>{v}</b>)}
    </div></div>
    {id === "stack" && <div><span>Incoming</span><samp>{sequence(state.arrivals) || "Empty"}</samp></div>}
    {id === "networks" && <div><span>Cost</span><samp>{state.cost} / {m.limit}</samp></div>}
    {id === "cpu" && <div><span>Elapsed</span><samp>{output.reduce((a, b) => a + b, 0)} ms</samp></div>}
    {id === "search" && <div><span>Indices</span><samp>{state.low} … {state.high}</samp></div>}
  </div>;
}

function Controls({ m, state, act, undo, reset, moves, selected, complete, locked, busy, cue }) {
  const { id } = m;
  const { values, arrivals } = state;
  const value = values[selected];
  const buttons = {
    stack: [["push", "Push", arrivals?.[0]], ["pop", "Pop", values.at(-1)]],
    queue: [["take", "Deliver", values[0]], ["rotate", "Rotate", values[0] == null ? undefined : "↻"]],
  }[id];
  return <div className="mission-controls">
    {complete ? <strong><Check size={17}/>Objective reached</strong> : locked ? <span>Move limit reached</span> : buttons ?
      buttons.map(([name, label, item], i) => <button key={name} className={"pl-btn" + ((cue ? cue.command === name : i === 0) ? " pl-run" : "")}
        data-cue={cue?.command === name || undefined}
        disabled={busy || item == null} onClick={() => act([name])}>{label} {item}</button>)
      : <span>{value != null ? (id === "linked" ? "Connect " : "Swap ") + value + " with…" :
        { sorting: "Select two bars", linked: "Select a source car", networks: "Choose the next hop", cpu: "Select a job", search: "Choose the midpoint" }[id]}</span>}
    <div className="mission-undo">
      <button className="pl-btn" onClick={undo} disabled={busy || !moves} title="Undo move" aria-label="Undo move"><Undo2 size={16}/>Undo</button>
      <button className="pl-btn pl-quiet" disabled={busy} onClick={reset} title="Restart mission" aria-label="Restart mission"><RotateCcw size={16}/></button>
    </div>
  </div>;
}

export default function LabMissionStage({ m, state, complete, world, setWorld, language, act, selected, select, moves,
  undo, reset, locked, busy = false, message, error, children, cue, recovery }) {
  const [flat, setFlat] = useState(false);
  const [camera, setCamera] = useState(0);
  const [notice, setNotice] = useState(null);
  const frame = useMemo(() => boardFrame(m, state), [m, state]);
  const { values } = frame;
  const canAct = act && !complete && !locked && !busy;
  function pick(part, target) {
    if (!part) return;
    if (!canAct) {
      if (act) return;
      const i = Number(part.split(":")[1]);
      const link = state.links?.[part];
      setNotice({ state, text: link ? part + " · " + (link.up ? "cost " + link.cost : "offline") :
        values[i] != null ? "Index " + i + " · value " + values[i] : part });
      return;
    }
    const i = Number(part.split(":")[1]);
    const j = Number(target?.split(":")[1]);
    const item = /^(item|link):/.test(part);
    switch (m.id) {
      case "networks": {
        const from = state.active;
        return act(["hop", part.length === 2 && part.includes(from) ? part.replace(from, "") : part]);
      }
      case "stack":
        if (part.startsWith("slot:")) return act(["push"]);
        if (i === values.length - 1 || part === "top") return act(["pop"]);
        return select(null, "Only the top crate can leave the stack.");
      case "queue":
        if (i !== 0 && part !== "front") return select(null, "Only the front bag can leave the queue.");
        return act([j === values.length - 1 || target === "rear" ? "rotate" : "take"]);
      case "cpu": return item && act(["run", values[i]]);
      case "search": return item && act(["probe", i]);
      default: {
        const linked = m.id === "linked";
        const connect = (a, b) => act(linked ? ["connect", values[a], values[b] ?? null] : ["swap", a, b]);
        if (linked && part === "null" && selected != null) return connect(selected, null);
        if (!item) return select(null);
        if (target !== undefined) return values[j] != null || target === "null" ? connect(i, j) : select(null);
        if (selected == null || selected === i) return select(selected === i ? null : i);
        return connect(selected, i);
      }
    }
  }
  const focus = cue?.focus ?? (selected == null ? null : "item:" + selected);
  return <section className="pl-workbench mission-bench" aria-label={m.title + " board"} data-coaching={!!cue}>
    <div className="pl-model">
      <div className="pl-model-bar">
        <div><strong>{m.title}</strong><span>{m.topic}</span></div>
        <LabViewTools flat={flat} world={world} setWorld={setWorld} reset={() => setCamera(c => c + 1)}/>
      </div>
      <div className="pl-stage">
        {flat ? <FlatBoard {...{ m, frame, selected: focus }} onSelect={pick}/> :
          m.id === "networks" ? <Route state={state} focus={cue?.focus} world={world} reset={camera} onSelect={pick} unavailable={() => setFlat(true)}/> :
          <PlacementLabScene labId={m.model} frame={frame} speed={1.4} language={language} world={world}
            onUnavailable={() => setFlat(true)} capacity={6} selected={focus} resetKey={camera}
            onSelect={pick} onDrop={canAct ? pick : undefined}/>}
      </div>
      <div className="mission-feedback" data-error={!!error} role="status">
        {error ? <Crosshair size={15}/> : complete ? <Check size={16}/> : act ? <MousePointer2 size={14}/> : <ArrowRight size={15}/>}
        {error || cue?.gesture || (act ? message || (flat && m.flatGesture) || m.gesture
          : (notice?.state === state && notice.text) || message || "Select a part to inspect its value.")}
        {recovery}
      </div>
    </div>
    <Goal {...{ m, state, complete }}/>
    {children || <Controls {...{ m, state, act, undo, reset, moves, selected, complete, locked, busy, cue }}/>}
  </section>;
}
