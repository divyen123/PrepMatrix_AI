import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Crosshair, Flame, Heart, Maximize2, Minimize2, MousePointer2, RotateCcw, Undo2 } from "lucide-react";
import { boardFrame, sequence, traversal } from "../utils/labMissions.js";
import { laneItems } from "../utils/labAssignments.js";
import { linkId } from "../utils/routingLab.js";
import LabBoardDiagram from "./LabBoardDiagram";
import { createRoutingScene } from "./routingScene.js";
import { recordColumns, stateAt } from "./placementLabModel.js";
import PlacementLabScene from "./PlacementLabScene";
import LabViewTools from "./LabViewTools";
import { levels, moveLimit } from "../utils/labCampaign.js";
import { freightStatus } from "../utils/labAdvancedFreight.js";
import { arrayMoveError } from "../utils/labAdvancedArrays.js";
import "./RoutingLab.css";

function Route({ state, topology, onSelect, reset, unavailable, world, focus }) {
  const host = useRef(null);
  const scene = useRef(null);
  const handlers = useRef({});
  useLayoutEffect(() => { handlers.current = { onSelect, unavailable }; });
  useLayoutEffect(() => {
    try {
      scene.current = createRoutingScene(host.current, id => handlers.current.onSelect?.(id), () => handlers.current.unavailable(), topology);
    } catch {
      handlers.current.unavailable();
    }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [topology]);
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
      <div>{frame.nodes.map(id => <button key={id} className="pl-btn" onClick={() => onSelect?.(id)}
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

function Goal({ m, state, selected, complete }) {
  const { id, goal } = m;
  const { output, values } = state;
  let title = "Delivery order", items = goal, done = i => i < output.length, current = output.length;
  if (id === "linked") {
    const walk = traversal(state);
    title = m.size ? "Target route" : "From head";
    items = m.size ? [...goal, m.circular ? "↺ " + goal[0] : "null"] : [...walk.path, walk.cycle ? "Loop" : "null"];
    done = i => complete || (m.size && i < goal.length &&
      (values[state.next[values.indexOf(goal[i])]] ?? null) === (goal[i+1] ?? (m.circular ? goal[0] : null)));
    current = -1;
  }
  if (id === "sorting") {
    title = "Target order";
    done = i => values[i] === goal[i];
    current = -1;
  }
  if (id === "cpu") {
    title = "CPU timeline";
    items = [...output.map(id => m.jobs ? "J" + id : id), ...values.map(() => "–")];
  }
  if (id === "networks") {
    title = "Packet path";
    items = state.path;
    current = items.length - 1;
    done = i => i < current || complete;
  }
  if (id === "search") {
    title = "Target";
    if (state.results) {
      current = state.results.length;
      items = goal.map((key, i) => {
        const label = m.queries ? m.queries[i] + " " + key : key;
        return i < current ? label + " → " + (state.results[i] == null ? "absent" : "[" + state.results[i] + "]") : label;
      });
      done = i => i < current;
    } else {
      done = () => complete;
      current = 0;
    }
  }
  return <div className="mission-goal">
    <div><span>{title}</span><div className="mission-chips">
      {items.map((v, i) => <b data-state={done(i) ? "done" : current === i ? "current" : undefined} key={i}>{v}</b>)}
    </div></div>
    {state.split != null && m.variant >= 3 && !complete && <samp>{freightStatus(m, state)}</samp>}
    {id === "stack" && !complete && m.variant === 1 && <samp>Ship from A only</samp>}
    {id === "stack" && !complete && m.variant === 2 && <samp>Even → A · Odd → B</samp>}
    {state.arrivals?.length > 0 && <div><span>Incoming</span><samp>{sequence(state.arrivals)}</samp></div>}
    {id === "linked" && m.variant >= 3 && !complete && <div>
      <span>Open links</span><samp>{state.next.filter(i => i == null).length}{m.variant === 5 && " / 2"}</samp>
      <span>Free destinations</span><samp>{values.filter((_, i) => !state.next.includes(i)).join(", ") || "None"}</samp>
    </div>}
    {id === "sorting" && m.variant >= 3 && !complete && <samp>
      {m.variant === 3 ? "Lift at [0] · " + values[0] : m.variant === 4 ?
        "Pallet " + goal[0] + " at [" + values.indexOf(goal[0]) + "]" :
        selected == null ? "Even lane ↔ Odd lane at [" + (values.length - 2) + "] and [" + (values.length - 1) + "]" :
          "Connected to [" + selected + "] · " + values.flatMap((v, i) =>
            i !== selected && !arrayMoveError(m, state, selected, i) ? ["[" + i + "] " + v] : []).join(" or ")}
    </samp>}
    {id === "networks" && <div>
      {state.leg < goal.length && <><span>Next stop</span><samp>{sequence(goal.slice(state.leg))}</samp></>}
      <span>Cost</span><samp>{state.cost} / {m.limit}</samp></div>}
    {id === "cpu" && <div><span>Clock</span><samp>{state.clock ?? output.reduce((a, b) => a + b, 0)} ms</samp>
      {m.jobs && <span>t = arrival{[2, 3, 5].includes(m.variant) ? " · d = deadline" : m.variant === 1 ? " · P = priority" : ""}</span>}
      {m.variant >= 3 && <samp>{m.variant === 3 ? "Slack = d − clock − burst" : m.variant === 4 ?
        "Ratio = 1 + (clock − t) / burst" : "Slack ≤ 2 ms? Least slack first. Otherwise highest ratio."}</samp>}</div>}
    {id === "search" && !complete && <div><span>Indices</span><samp>{state.low} … {state.high}</samp>
      {state.candidate != null && <samp>Saved [{state.candidate}]</samp>}</div>}
  </div>;
}

function AssignmentControls({ m, state, act, cue }) {
  const stack = m.id === "stack";
  function choice(action, text, disabled = false) {
    const [name, a] = action;
    const highlight = cue?.command === name && (name === "hop" ? cue.focus === a : a == null || cue.lane === a);
    return <button key={name + a} className="pl-btn" data-cue={highlight || undefined} disabled={disabled}
      onClick={() => act(action)}>{text}</button>;
  }
  if (state.split != null) return <div className="mission-lane-actions">
    {[0, 1].map(lane => {
      const list = laneItems(state, lane);
      const value = list.at(stack ? -1 : 0);
      const label = lane ? "B" : "A";
      return <div key={lane}>
        {choice([stack ? "ship" : "serve", lane], (stack ? "Ship " : "Serve ") + label + " · " + (value ?? "–"), !list.length)}
        {stack ? choice(["transfer", lane], lane ? "B → A" : "A → B", !list.length) :
          m.variant === 1 ? !lane && choice(["divert"], "A → B", !list.length) :
          choice(["rotateBelt", lane], "Rotate " + label, list.length < 2)}
        {m.commands.liftPair && choice(["liftPair", lane], "Lift 2 · " + label, list.length < 2)}
        {m.commands.rotatePair && choice(["rotatePair", lane], "Rotate 2 · " + label, list.length < 3)}
      </div>;
    })}
  </div>;
  if (state.results) return state.probe == null ? <span>Choose the lower midpoint</span> : <>
    {choice(["left"], "← Keep left")}
    {m.variant === 0 && choice(["match"], "Match")}
    {choice(["right"], "Keep right →")}
  </>;
  if (state.nodes) return <div className="mission-hops">
    <span>From {state.active}</span>
    {state.nodes.map(node => {
      const edge = state.links[linkId(node, state.active)];
      return edge?.up && !state.path.slice(state.legStart).includes(node) &&
        choice(["hop", node], node + " · +" + edge.cost);
    })}
  </div>;
  return null;
}

function Controls({ m, state, act, undo, reset, moves, selected, complete, locked, cue, exhausted }) {
  const { id } = m;
  const { values, arrivals } = state;
  const value = values[selected];
  const buttons = {
    stack: [["push", "Push", arrivals?.[0]], ["pop", "Pop", values.at(-1)]],
    queue: [["take", "Deliver", values[0]], ["rotate", "Rotate", values[0] == null ? undefined : "↻"]],
  }[id];
  return <div className="mission-controls">
    {complete ? <strong><Check size={17}/>Objective reached</strong> : exhausted ?
      <button className="pl-btn pl-run" onClick={reset}>Restart board</button> : locked ? <span>Limit reached</span> :
      state.split != null || state.results || state.layout ? <AssignmentControls {...{ m, state, act, cue }}/> : buttons ?
      buttons.map(([name, label, item], i) => <button key={name} className={"pl-btn" + ((cue ? cue.command === name : i === 0) ? " pl-run" : "")}
        data-cue={cue?.command === name || undefined}
        disabled={item == null} onClick={() => act([name])}>{label} {item}</button>)
      : <span>{value != null ? (id === "linked" ? "Connect " : "Swap ") + value + " with…" :
        { sorting: m.adjacent ? "Select neighboring bars" : "Select two bars", linked: "Select a source node", networks: "Choose the next hop", cpu: "Select a job", search: "Choose the midpoint" }[id]}</span>}
    {id === "linked" && selected != null && !locked && !complete && <button className="pl-btn" onClick={() => act(["connect",value,null])}>Set null</button>}
    <div className="mission-undo">
      <button className="pl-btn" onClick={undo} disabled={!moves || exhausted} title="Undo move" aria-label="Undo move"><Undo2 size={16}/>Undo</button>
      <button className="pl-btn pl-quiet" onClick={reset} title="Restart mission" aria-label="Restart mission"><RotateCcw size={16}/></button>
    </div>
  </div>;
}

function ChallengeMeter({ m, state, moves, challenge }) {
  const { hearts, combo, restored } = challenge;
  const level = levels[m.variant];
  const network = m.id === "networks";
  const label = hearts + " of " + level.hearts + " hearts remaining";
  return <div className="mission-hud" role="group" aria-label="Challenge status">
    <span className="mission-hearts" role="img" aria-label={label} title={label}>
      {Array.from({ length: level.hearts }, (_, i) =>
        <Heart key={i} size={15} aria-hidden="true" data-live={i < hearts} fill={i < hearts ? "currentColor" : "none"}/>)}
    </span>
    <span className="mission-combo" data-restored={restored} role="status"
      title={"Restore one heart with " + level.combo + " valid moves in a row"}>
      {restored ? <><Heart size={14} fill="currentColor"/>+1 heart</> :
        <><Flame size={15}/><span>Combo</span> {combo}/{level.combo}</>}
    </span>
    <span>{network ? "Cost" : "Moves"} <b>{network ? state.cost : moves} / {moveLimit(m)}</b></span>
  </div>;
}

export default function LabMissionStage({ m, state, complete, world, setWorld, language, act, selected, select, moves,
  undo, reset, locked, message, error, children, cue, recovery, challenge, exhausted, fullscreen, outcome }) {
  const [flat, setFlat] = useState(false);
  const [camera, setCamera] = useState(0);
  const [notice, setNotice] = useState(null);
  const { expanded, board, button, toggle } = fullscreen;
  const frame = useMemo(() => boardFrame(m, state), [m, state]);
  const { values } = frame;
  const canAct = act && !complete && !locked;
  const diagram = m.size && (flat || !world);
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
    if (state.split != null) {
      const lane = part.startsWith("lane:") ? i : Number(i >= state.split);
      const stack = m.id === "stack";
      if (!part.startsWith("lane:") && (!item || !frame.active.includes(i))) {
        return select(null, stack ? "Only the top crate can move." : "Only the front tag can move.");
      }
      if (target && target !== part) {
        if (stack) return act(["transfer", lane]);
        if (m.variant === 1) return lane ? select(null, "Standby passengers must board from B.") : act(["divert"]);
        return act(["rotateBelt", lane]);
      }
      return act([stack ? "ship" : "serve", lane]);
    }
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
      case "cpu": return item && act([m.jobs ? "dispatch" : "run", values[i]]);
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
  return <section ref={board} className="pl-workbench mission-bench" aria-label={m.title + " board"}
    data-coaching={!!cue} data-board-expanded={expanded || undefined}>
    <div className="pl-model">
      <div className="pl-model-bar">
        <div><strong>{m.title}</strong><span>{m.topic}</span></div>
        <div className="mission-view-actions">
          <LabViewTools flat={flat} world={world} setWorld={setWorld} reset={diagram ? null : () => setCamera(c => c + 1)}/>
          <button ref={button} type="button" className="pl-btn pl-quiet mission-expand"
            aria-label={expanded ? "Exit fullscreen board" : "Fullscreen board"} aria-pressed={expanded}
            title={expanded ? "Exit fullscreen board" : "Fullscreen board"}
            onClick={toggle}>
            {expanded ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}
          </button>
        </div>
      </div>
      {challenge && <ChallengeMeter {...{ m, state, moves, challenge }}/>}
      <div className="pl-stage">
        {diagram ? <LabBoardDiagram {...{ m, frame, selected: focus, pick }}/> :
          flat ? <FlatBoard {...{ m, frame, selected: focus }} onSelect={pick}/> :
          m.id === "networks" ? <Route state={frame} topology={m.initial} focus={cue?.focus} world={world} reset={camera} onSelect={pick} unavailable={() => setFlat(true)}/> :
          <div className="mission-world" style={m.size ? worldSize(m) : undefined}>
            <PlacementLabScene labId={m.model} frame={frame} speed={1.4} language={language} world={world}
              onUnavailable={() => setFlat(true)} capacity={m.size ?? 6} selected={focus} resetKey={camera}
              onSelect={pick} onDrop={canAct ? pick : undefined}/>
          </div>}
        {expanded && outcome && <div className="mission-cover"><div className="mission-panel">{outcome}</div></div>}
      </div>
      <div className="mission-feedback" data-error={!!error} role="status">
        {error ? <Crosshair size={15}/> : complete ? <Check size={16}/> : act ? <MousePointer2 size={14}/> : <ArrowRight size={15}/>}
        {error || cue?.gesture || (act ? message || (!m.size && flat && m.flatGesture) || m.gesture
          : (notice?.state === state && notice.text) || message || "Select a part to inspect its value.")}
        {recovery}
      </div>
    </div>
    <Goal {...{ m, state, selected, complete }}/>
    {children && canAct && (state.split != null || state.probe != null) && <div className="mission-controls">
      <AssignmentControls {...{ m, state, act, cue }}/>
    </div>}
    {children || <Controls {...{ m, state, act, undo, reset, moves, selected, complete, locked, cue, exhausted }}/>}
  </section>;
}

function worldSize(m) {
  const { id, size } = m;
  const [width, height] = {
    stack: [245, (size / 2 + 3) * 19],
    queue: [30 * (m.variant === 1 ? size : Math.ceil(size/2)) + 74, 164],
    linked: [Math.max(350, size * 26), Math.max(230, size * 12)],
    sorting: [size * 29 + 46, 180],
    cpu: [size > 12 ? 498 : 410, Math.ceil(size / recordColumns(true, size)) * 65 + 72],
    search: [382, Math.ceil(size / recordColumns(false, size)) * 40 + 40],
  }[id];
  return { "--board-width": width + "px", "--board-height": height + "px" };
}
