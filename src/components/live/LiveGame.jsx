import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  Check, ChevronLeft, ChevronRight, Clock3, Flag, Link2, Luggage, MoveHorizontal, Package, Pause, Play, RotateCcw,
  Ship, Shuffle, SkipForward, Star, Swords, Target, TriangleAlert, Undo2, Wind, Zap, ZapOff,
} from "lucide-react";
import { engineFor, levelFor, liveLevels } from "../../utils/live/index.js";
import { createLiveGame } from "../../utils/live/liveGame.js";
import { readLiveRun, saveLiveRun } from "../../utils/live/liveSave.js";
import { liveStars } from "../../utils/labProgress.js";
import { createLiveStage } from "./liveStage.js";
import scenes from "./scenes.js";
import "./LiveGame.css";

const icons = { wait: Clock3, check: Check, link: Link2, zap: Zap, ship: Ship, move: MoveHorizontal, bag: Luggage, alert: TriangleAlert, flag: Flag, air: Wind, target: Target, packet: Package };
const starsFor = goals => goals.filter(goal => goal[1]).length;

// The loop sleeps when the clock is paused and the board has come to rest.
function Stage({ game, link, subject, onHover, onUnavailable }) {
  const host = useRef(null), current = useRef(game);
  useEffect(() => { current.current = game; }, [game]);
  useEffect(() => {
    let stage = null, frame = 0, then = 0;
    const act = name => (...args) => current.current[name](...args);
    try { stage = createLiveStage(host.current, { reduced: link.reduced, onTap: act("tap"), onDrop: act("drop"), onHover, onLost: onUnavailable }); } catch { onUnavailable(); }
    const loop = now => {
      frame = 0;
      const dt = Math.max(0, Math.min(.25, (now - then) / 1000));
      then = now;
      current.current.advance(dt);
      // The clock keeps real time on a slow device. Motion uses a safe step.
      const busy = stage?.render(Math.min(.05, dt), current.current.view());
      if (busy || current.current.playing) frame = requestAnimationFrame(loop);
    };
    const wake = () => { if (!frame) { then = performance.now(); frame = requestAnimationFrame(loop); } };
    link.connect(wake, stage);
    if (stage) stage.wake = wake;
    const size = new ResizeObserver(() => { stage?.resize(); wake(); });
    size.observe(host.current);
    return () => { size.disconnect(); cancelAnimationFrame(frame); link.connect(() => {}, null); stage?.dispose(); };
  }, [link, onHover, onUnavailable]);
  useLayoutEffect(() => { link.load(scenes[subject], game.level); }, [game, link, subject]);
  return <div ref={host} className="lg-world"/>;
}

// Without 3D the panels still play the whole game, so only the clock is needed.
function Ticker({ game, link }) {
  useEffect(() => {
    let frame = 0, then = 0;
    const loop = now => { frame = 0; game.advance(Math.max(0, Math.min(.25, (now - then) / 1000))); then = now; if (game.playing) frame = requestAnimationFrame(loop); };
    link.connect(() => { if (!frame) { then = performance.now(); frame = requestAnimationFrame(loop); } }, null);
    return () => cancelAnimationFrame(frame);
  }, [game, link]);
  return null;
}

// Connects the clock to whichever board is on screen.
function createLink(reduced) {
  let wake = () => {}, stage = null, scene = null;
  const load = () => { if (stage && scene) { stage.load(...scene); stage.resize(); } wake(); };
  return { reduced, wake: () => wake(), event: event => stage?.event(event), locate: id => stage?.locate(id),
    connect(fn, next) { wake = fn; stage = next; load(); }, load(...next) { scene = next; load(); } };
}

function Section({ section, act }) {
  const { title, note, head, rows, empty, steps, buttons, choices, compact, cards, grid } = section, bare = !rows?.length && !steps?.length && !choices && !cards && !grid;
  return <section className="lg-card">
    <header><h3>{title}</h3>{note && <span>{note}</span>}</header>
    {cards && <div className="lg-methods">{cards.map(card => <button type="button" key={card.label} className="pl-btn" aria-pressed={card.pressed} onClick={() => act(card.action)}><strong>{card.label}</strong><span>{card.text}</span></button>)}</div>}
    {choices && <div className="lg-choices" data-compact={compact || undefined}>{choices.map(choice => choice.plain ?
      <div key="plain" className="lg-rate" role="group" aria-label={title}>{choice.options.map(([value, label]) => <button type="button" key={value} className="pl-btn" aria-pressed={choice.value === value} onClick={() => act(choice.set(value))}>{label}</button>)}</div> :
      <label key={choice.label} data-selected={choice.selected || undefined}><span>{choice.label}</span>
        <select value={String(choice.value ?? "")} disabled={choice.disabled} onChange={event => act(choice.set(choice.options.find(([value]) => String(value) === event.target.value)?.[0] ?? event.target.value))}>
          {choice.value === undefined && <option value="" disabled>Choose…</option>}
          {choice.options.map(([value, label]) => <option key={value} value={String(value)}>{label}</option>)}
        </select></label>)}</div>}
    {steps?.length > 0 && <ol className="lg-steps">{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>}
    {rows?.length > 0 && <table>{head && <thead><tr>{head.map((cell, i) => <th key={i}>{cell}</th>)}</tr></thead>}
      <tbody>{rows.map(row => <tr key={row.key} data-tone={row.tone} aria-selected={row.selected || undefined}>
        {row.cells.map((cell, i) => <td key={i}>{i === 0 && row.swatch != null && <i className="lg-swatch" data-ship={row.swatch}/>}{cell}</td>)}
        {row.actions && <td className="lg-actions">{row.actions.map(item => <button type="button" key={item.label} className="pl-btn" disabled={item.disabled} data-warn={item.warn || undefined} aria-label={item.aria} title={item.aria} onClick={() => act(item.action)}>{item.label}</button>)}</td>}
      </tr>)}</tbody></table>}
    {grid && <div className="lg-grid">{grid.map(item => <button type="button" key={item.label} className="pl-btn" disabled={item.disabled} data-open={item.open || undefined} data-dim={item.dim || undefined} onClick={() => act(item.action)}><strong>{item.label}</strong><small>{item.sub}</small></button>)}</div>}
    {(bare || (steps && !steps.length)) && empty && <p>{empty}</p>}
    {buttons && <div className="lg-row">{buttons.map(item => <button type="button" key={item.label} className={"pl-btn" + (item.strong ? " pl-run" : "")} disabled={item.disabled} onClick={() => act(item.action)}>{item.label}</button>)}</div>}
  </section>;
}

function Stars({ count, size = 24 }) {
  return <div className="lg-stars" role="img" aria-label={count + " of 3 stars"}>{[0, 1, 2].map(i => <Star key={i} size={size} fill={i < count ? "currentColor" : "none"} data-on={i < count || undefined}/>)}</div>;
}

function Goals({ goals, rewinds }) {
  return <section className="lg-card lg-goals"><header><h3>Goals</h3>{rewinds > 0 && <span>{rewinds} {rewinds === 1 ? "retry" : "retries"}</span>}</header>
    <ul>{goals.map(([label, done]) => <li key={label} data-done={done || undefined}><Star size={16} fill={done ? "currentColor" : "none"}/>{label}</li>)}</ul></section>;
}

// Neighbouring ticks that did the same thing become one block.
function blocks(cells) {
  const list = [];
  cells.forEach((cell, t) => {
    const last = list.at(-1);
    if (last && !cell.solo && last.kind === cell.kind && last.label === cell.label && last.group === cell.group) last.end = t + 1;
    else list.push({ ...cell, start: t, end: t + 1 });
  });
  return list;
}
function Lane({ cells, total, unit }) {
  return <div className="lg-lane">{blocks(cells).map(block => <i key={block.start} data-kind={block.kind} title={(block.title ? block.title + ", " : "") + block.start + " to " + block.end + " " + unit}
    style={{ left: block.start / total * 100 + "%", width: (block.end - block.start) / total * 100 + "%" }}>{(block.end - block.start) / total > .007 * (block.label?.length ?? 0) + .008 ? block.label : ""}</i>)}</div>;
}

function Timeline({ game }) {
  const { engine, level } = game, replay = game.mode !== "live", head = useRef(null);
  const mine = engine.lanes(level, game.run), rivals = useMemo(() => engine.lanes(level, game.rivalRun), [engine, level, game.rivalRun]), marks = engine.marks(level, game.final, replay);
  const total = Math.max(level.best.ticks + 1, replay ? game.length : game.ticks + 2, ...marks.map(mark => mark.at));
  useEffect(() => {
    let frame;
    const move = () => { if (head.current) head.current.style.left = Math.min(1, game.time / total) * 100 + "%"; if (game.playing) frame = requestAnimationFrame(move); };
    move();
    return () => cancelAnimationFrame(frame);
  });
  const due = {};
  for (const mark of marks) (due[mark.at] ??= []).push(mark);
  return <section className="lg-card lg-time" aria-label="Timeline">
    <div className="lg-names"><span>{engine.markName ?? "Due"}</span>{mine.map((lane, i) => <span key={lane.name}>{replay ? (i ? "" : "You") : lane.name}</span>)}{replay && rivals.map((lane, i) => <span key={lane.name} className="lg-rival">{i ? "" : game.rival.name}</span>)}</div>
    <div className="lg-track">
      <div className="lg-due">{Object.entries(due).map(([at, list]) => <em key={at} data-state={list.some(mark => mark.state === "bad") ? "bad" : list.every(mark => mark.state === "good") ? "good" : undefined} style={{ left: at / total * 100 + "%" }}
        title={list.map(mark => mark.title ?? mark.label).join(", ") + ", " + at + " " + engine.unit}>{list.map(mark => mark.label).join(" ")}</em>)}</div>
      {mine.map(lane => <Lane key={lane.name} cells={lane.cells} total={total} unit={engine.unit}/>)}
      {replay && <div className="lg-rivals">{rivals.map(lane => <Lane key={lane.name} cells={lane.cells} total={total} unit={engine.unit}/>)}</div>}
      <div ref={head} className="lg-head"/>
      {replay && <input type="range" aria-label="Replay position" min="0" max={total} step="0.1" value={game.time} onChange={event => game.seek(Number(event.target.value))}/>}
      {replay && game.calls.map((call, i) => <button type="button" key={call.at} className="lg-flag" aria-pressed={game.call === i} style={{ left: call.at / total * 100 + "%" }}
        aria-label={"Costly call at " + call.at + " " + engine.unit} title={"Costly call at " + call.at + " " + engine.unit} onClick={() => game.openCall(i)}>!</button>)}
    </div>
  </section>;
}

// Say what you did, what the better strategy did and what the gap was worth.
function explain(game, call) {
  const { engine, level } = game, state = game.run.states[call.at], has = (list, action) => list.some(item => JSON.stringify(item) === JSON.stringify(action));
  const words = (list, rest, none) => { const only = list.filter(action => !has(rest, action)); return (only.length ? only : list).map(action => engine.phrase(level, state, action)).join(" and ") || none; };
  const long = call.end - call.at;
  return { you: words(call.mine, call.should, long > 1 ? "nothing for " + long + " " + engine.unit : "nothing"), better: words(call.should, call.mine, "wait"), cost: engine.cost(call.before, call.after) };
}

function Report({ game, goals, onNext, onShuffle }) {
  const { engine, level, result } = game, call = game.calls[game.call], gap = engine.better(result, level.best.result), [title, detail] = engine.summary(level, result), note = call && explain(game, call);
  const noun = engine.noun ?? "policy", rows = [{ key: "you", name: "You", title: "Your run", result }, ...level.rivals].sort((a, b) => engine.better(a.result, b.result) || (a.key === "you" ? -1 : b.key === "you" ? 1 : 0));
  return <>
    <section className="lg-card lg-result"><Stars count={starsFor(goals)}/><h3>{title}</h3><p>{detail} {gap < 0 ? "You beat every " + noun + "." : gap === 0 ? "You matched the best " + noun + "." : "The best " + noun + " was " + level.best.name + "."}</p></section>
    {note ? <section className="lg-card lg-call">
      <header><h3>{gap <= 0 ? "Even better" : game.call ? "Costly call " + (game.call + 1) : "First costly call"}<small>{call.at} {engine.unit}</small></h3>
        <div><button type="button" className="pl-btn" aria-label="Previous call" disabled={!game.call} onClick={() => game.openCall(game.call - 1)}><ChevronLeft size={15}/></button><span>{game.call + 1} / {game.calls.length}</span>
          <button type="button" className="pl-btn" aria-label="Next call" disabled={game.call >= game.calls.length - 1} onClick={() => game.openCall(game.call + 1)}><ChevronRight size={15}/></button></div></header>
      <dl><dt>You</dt><dd>{note.you}</dd><dt className="lg-rival">{call.bot}</dt><dd>{note.better}</dd></dl><strong>{note.cost}</strong>
      <div className="lg-row"><button type="button" className="pl-btn" onClick={() => game.openCall(game.call)}>Show me</button><button type="button" className="pl-btn pl-run" onClick={() => game.rewind(call.at)}><Undo2 size={15}/>Retry from {call.at} {engine.unit}</button></div>
    </section> : <section className="lg-card lg-call"><p>No costly calls. At no point could any {noun} here have done better.</p></section>}
    <Goals goals={goals} rewinds={game.rewinds}/>
    <section className="lg-card"><header><h3>Same board, every {noun}</h3></header>
      <table><thead><tr><th>{noun[0].toUpperCase() + noun.slice(1)}</th>{engine.columns.map(column => <th key={column}>{column}</th>)}<th>Replay</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key} title={row.title} data-you={row.key === "you" || undefined}><td>{row.name}</td>{engine.cells(level, row.result).map((cell, i) => <td key={i}>{cell}</td>)}
          <td className="lg-actions">{row.key !== "you" && <button type="button" className="pl-btn" aria-pressed={game.rival.key === row.key} aria-label={"Replay beside " + row.name} title={"Replay beside " + row.name} onClick={() => { game.setRival(row); game.seek(0); game.play(true); }}>{game.rival.key === row.key ? <Check size={14}/> : <Play size={12}/>}</button>}</td></tr>)}</tbody></table></section>
    <div className="lg-row"><button type="button" className="pl-btn" onClick={onShuffle}><Shuffle size={15}/>New board</button>{onNext && <button type="button" className="pl-btn pl-run" onClick={onNext}>{liveLevelTitle(level)}<ChevronRight size={15}/></button>}</div>
  </>;
}
const liveLevelTitle = level => level.index === 1 ? "Face the boss" : "Next level";

export default function LiveGame({ subject, records, profile, onStars }) {
  const [saved] = useState(() => readLiveRun(profile, subject));
  const [choice, setChoice] = useState(() => ({ index: saved?.index ?? 0, seed: saved?.seed ?? 0, run: 0 }));
  const [, refresh] = useReducer(n => n + 1, 0);
  const [flat, setFlat] = useState(false), [hover, setHover] = useState(null);
  const [link] = useState(() => createLink(matchMedia("(prefers-reduced-motion: reduce)").matches));
  const onHover = useCallback((from, to) => setHover(from && to ? { from, to } : null), []), onUnavailable = useCallback(() => setFlat(true), []);
  const game = useMemo(() => {
    const { index, seed, run } = choice, engine = engineFor(subject, index), level = levelFor(subject, index, seed);
    const options = { reduced: link.reduced, onChange: () => { refresh(); link.wake(); }, onEvent: event => link.event(event) };
    // A saved run that no longer fits the rules starts again.
    if (saved && !run) try { return createLiveGame(engine, level, { ...options, log: saved.log, ticks: saved.ticks, rewinds: saved.rewinds, autoPause: saved.autoPause ?? level.autoPause }); } catch { /* Fall through. */ }
    return createLiveGame(engine, level, options);
  }, [choice, link, saved, subject]);
  const { engine, level, state, mode } = game, live = mode === "live", goals = engine.goals(level, game.result, game.rewinds), won = game.result ? starsFor(goals) : 0;
  const levels = liveLevels(subject), best = liveStars(records, subject);

  const { log, ticks, rewinds, autoPause } = game;
  useEffect(() => { saveLiveRun(profile, subject, { index: choice.index, seed: choice.seed, log, ticks, rewinds, autoPause }); }, [profile, subject, choice, log, log.length, ticks, rewinds, autoPause]);
  const earned = best[choice.index];
  useEffect(() => { if (won > earned) onStars(choice.index, won); }, [won, earned, choice.index, onStars]);
  useEffect(() => {
    const press = event => {
      if (event.defaultPrevented || event.target.closest?.("button, input, select, textarea, summary, a")) { if (event.key !== "Escape") return; }
      if (event.code === "Space") { event.preventDefault(); if (link.reduced && game.mode === "live") game.next(); else game.play(); }
      else if (event.key === "Escape" && game.selected) { event.preventDefault(); game.select(null); }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [game, link]);
  // Play tests read positions from here. It is never set in a real build.
  useEffect(() => { if (import.meta.env.DEV) window.liveGame = { game, locate: link.locate }; }, [game, link]);

  const open = (index, seed) => { setHover(null); setChoice(current => ({ index, seed, run: current.run + 1 })); };
  const act = action => game.act(action), stop = game.stopped, why = stop && explain(game, stop), begun = game.ticks > 0;
  const hint = live && (hover ? engine.hover(level, state, hover.from, hover.to) : game.selected ? engine.prompt(game.selected) : "");
  const message = hint || (why ? "Stopped at " + stop.at + " " + engine.unit + ". You: " + why.you + ". " + stop.bot + ": " + why.better + "." : mode === "replay" ? "Your run, with " + game.rival.name + " shown where it chose differently." : game.message);
  const PlayIcon = game.playing ? Pause : Play;
  return <div className="lg">
    <div className="lg-bar">
      <nav aria-label="Levels">{levels.map((item, i) => <button type="button" key={item.title} className="pl-btn" aria-pressed={choice.index === i} onClick={() => open(i, choice.index === i ? choice.seed : 0)}>
        {item.boss && <Swords size={15}/>}{item.title}{best[i] > 0 && <span className="lg-earned" aria-label={best[i] + " stars"}><Star size={11} fill="currentColor"/>{best[i]}</span>}</button>)}</nav>
      <div className="lg-row"><button type="button" className="pl-btn" aria-label="Restart" title="Restart" onClick={() => open(choice.index, choice.seed)}><RotateCcw size={15}/><span>Restart</span></button>
        <button type="button" className="pl-btn" aria-label="New board" title="New board" onClick={() => open(choice.index, choice.seed + 1)}><Shuffle size={15}/><span>New board</span></button></div>
    </div>
    <div className="lg-body">
      <div className="lg-main">
        <section className="lg-stage" data-subject={subject} data-level={choice.index} aria-label={engine.title}>
          {flat ? <><Ticker game={game} link={link}/><p className="lg-flat">3D isn't available here. Every move is in the panel, so you can still play the whole game.</p></> : <Stage {...{ game, link, subject, onHover, onUnavailable }}/>}
          <div className="lg-hud"><output aria-label="Clock"><strong>{state.clock}</strong> {engine.unit}</output>{live ? begun && !game.playing && <span className="lg-tag">Paused</span> : <span className="lg-tag">{mode === "report" ? "Finished" : "Replay"}</span>}</div>
          <div className="lg-hud lg-end">{engine.stats(level, state).map(item => { const Icon = item.icon === "power" ? (item.bad ? ZapOff : Zap) : icons[item.icon]; return <span key={item.icon} data-bad={item.bad || undefined}><Icon size={14}/>{item.text}</span>; })}</div>
        </section>
        <p className="lg-message" role="status" data-tone={hint ? undefined : why ? "warn" : mode === "replay" ? undefined : game.tone}>{message}</p>
        <div className="lg-controls">
          {live ? <>
            {!link.reduced && <button type="button" className="pl-btn pl-run" onClick={() => game.play()}><PlayIcon size={15} fill="currentColor"/>{game.playing ? "Pause" : begun ? "Resume" : "Start the clock"}</button>}
            <button type="button" className={"pl-btn" + (link.reduced ? " pl-run" : "")} onClick={() => game.next()}><SkipForward size={15}/>Next event</button>
            {!link.reduced && !level.policyDesk && !level.desk && <label><input type="checkbox" checked={autoPause} onChange={event => game.setAutoPause(event.target.checked)}/>Pause at each event</label>}
          </> : <><button type="button" className="pl-btn pl-run" onClick={() => game.play()}><PlayIcon size={15} fill="currentColor"/>{game.playing ? "Pause" : mode === "replay" && game.time < game.length ? "Continue" : "Replay"}</button>
            {mode === "replay" && <button type="button" className="pl-btn" onClick={() => game.report()}>Back to result</button>}</>}
          {!link.reduced && <label className="lg-speed">Speed<select value={game.speed} onChange={event => game.setSpeed(Number(event.target.value))}><option value=".6">Slow</option><option value="1">Normal</option><option value="1.8">Fast</option></select></label>}
        </div>
        <Timeline game={game}/>
      </div>
      <aside className="lg-side" data-report={!live || undefined}>{live ? <>{engine.panel(level, state, game.selected).map(section => <Section key={section.title} section={section} act={act}/>)}<Goals goals={goals} rewinds={game.rewinds}/>
        <section className="lg-card lg-help"><header><h3>How it works</h3></header><ul>{engine.help[choice.index].map(line => <li key={line}>{line}</li>)}</ul></section></>
        : <Report {...{ game, goals }} onShuffle={() => open(choice.index, choice.seed + 1)} onNext={choice.index < 2 ? () => open(choice.index + 1, 0) : null}/>}</aside>
    </div>
  </div>;
}
