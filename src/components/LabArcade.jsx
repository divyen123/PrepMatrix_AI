import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, CircleAlert, CircleCheck, Code2, Compass, Flame,
  History, Lightbulb, MousePointer2, RotateCcw, Shuffle, Star, Target, Trophy, Undo2, Zap,
  Cpu, Database, Network, Gem,
} from "lucide-react";
import { ARCADE_AWARDS, ARCADE_GROUPS, arcadeLevels } from "../utils/labProgress.js";
import { arcadeProgram } from "../utils/arcadePrograms.js";
import { boardState, games as structures, newRound, showHint, takeTurn, undoTurn } from "../utils/arcadeRounds.js";
import { osGames } from "../utils/arcadeOperatingSystems.js";
import { dbGames } from "../utils/arcadeDatabases.js";
import { simulation } from "../utils/arcadeSimulation.js";
import ArcadeArtwork from "./ArcadeArtwork";
import ArcadeBoard from "./ArcadeBoard";
import SimulationBoard from "./SimulationBoard";
import LabTransport from "./LabTransport";
import "./LabArcade.css";

const games = { ...structures, ...osGames, ...dbGames };
const sections = { structures: ["Data structures", Network], os: ["Operating systems", Cpu], dbms: ["DBMS", Database] };
const taskNames = { bst: "Insert", hash: "Keys", heap: "Dispatch", bfs: "Visits", trie: "Words", union: "Pairs" };

function Levels({ id, level, choose }) {
  return <div className="arc-levels" role="group" aria-label="Arcade difficulty">
    <button type="button" className="pl-btn" aria-pressed={level === "standard"} onClick={() => choose("standard")}>Standard</button>
    <button type="button" className="pl-btn" aria-pressed={level === "advanced"} onClick={() => choose("advanced")}><Flame size={14}/>Advanced</button>
    {arcadeLevels(id).includes("expert") && <button type="button" className="pl-btn" aria-pressed={level === "expert"} onClick={() => choose("expert")}><Gem size={14}/>Expert</button>}
  </div>;
}

function Stars({ value }) {
  return <span className="arc-stars" role="img" aria-label={value + " out of 3 stars"}>
    {[1,2,3].map(i => <Star key={i} size={16} fill={i <= value ? "currentColor" : "none"} data-won={i <= value}/>)}
  </span>;
}

function Library({ records, level, rounds, open, choose, group, changeGroup }) {
  const order = ARCADE_GROUPS[group];
  const ratings = order.map(id => records[id + "." + level] || 0);
  return <div className="arc-library">
    <header className="arc-intro">
      <div className="arc-subjects" role="group" aria-label="Arcade subject">
        {Object.entries(sections).map(([key,section]) => {
          const [label,Icon] = section;
          return <button type="button" className="pl-btn" key={key} aria-pressed={group === key} onClick={() => changeGroup(key)}>
            <Icon size={17}/>{label}
          </button>;
        })}
      </div>
      <p>{ratings.filter(Boolean).length} / {order.length} cleared <span>·</span>
        <Star size={14} fill="currentColor"/> {ratings.reduce((a,b) => a+b, 0)} / {3 * order.length} stars</p>
      <Levels id={order[0]} {...{ level, choose }}/>
    </header>
    <div className="arc-catalog">
      {order.map((id,i) => {
        const { name, topic, goal, color, levels } = games[id];
        const description = levels?.[arcadeLevels(id).indexOf(level)]?.policy ?? goal;
        const round = rounds[id + "." + level];
        const action = round?.stars ? "Results" : round?.history.length || round?.mistakes || round?.hints ? "Resume" : ratings[i] ? "Play again" : "Play";
        return <button type="button" key={id} className="pl-btn arc-card" data-game={id}
          style={{ "--arc": color }} onClick={() => open(id)} aria-label={action + " " + name + " · " + topic}>
          <span className="arc-scene">
            <ArcadeArtwork id={id}/>
            <span className="arc-award">{ratings[i] ? <><CircleCheck size={14}/>Cleared</> : <><Zap size={14}/>{ARCADE_AWARDS[level]} XP</>}</span>
          </span>
          <span className="arc-about"><small>{topic}</small><strong>{name}</strong><span>{description}</span></span>
          <span className="arc-card-footer"><Stars value={ratings[i]}/><b>{action}<ArrowRight size={16}/></b></span>
        </button>;
      })}
    </div>
  </div>;
}

function ProgressTrack({ id, view }) {
  return <div className="arc-track">
    <strong>{games[id].track ?? taskNames[id]}</strong>
    <div>{view.tasks.map((target, i) => <samp key={i} data-passed={i < view.index}
      aria-current={i === view.index ? "step" : undefined}>{target}</samp>)}</div>
    <span>{view.index} / {view.tasks.length}</span>
  </div>;
}

function Strip({ strip }) {
  return <div className="arc-strip">
    <strong>{strip.label}</strong>
    <div>{strip.values.map((value, i) => <samp key={i} data-focus={i === strip.active}>{value}</samp>)}</div>
  </div>;
}

function PlayPanel({ round, info, level, best, step, again, summary, visualize }) {
  const { history, hints, mistakes, stars } = round;
  const reviewing = step != null;
  const count = step ?? history.length;
  return <aside className="arc-panel">
    {stars && !reviewing ? <section className="arc-results" role="status">
      <Trophy size={33}/>
      <h4>Board cleared</h4>
      <Stars value={stars}/>
      <strong>{round.earned ? "+" + round.earned + " XP" : "Best score · " + best + " / 3 stars"}</strong>
      <p>{summary}</p>
      <button className="pl-btn arc-visualize" onClick={visualize}><Code2 size={16}/>Visualize solution</button>
      <div><button className="pl-btn" onClick={() => again(true)}><Shuffle size={15}/>New board</button>
        <button className="pl-btn" onClick={() => again(false)}><RotateCcw size={15}/>Retry</button></div>
    </section> : <section className="arc-guide">
      <h4><Compass size={17}/>{reviewing ? "Move review" : "How to play"}</h4>
      <p>{info.rule}</p>
      <div className="arc-tip"><Lightbulb size={16}/>{info.tip}</div>
    </section>}
    <section className="arc-rating">
      <h4><Star size={16}/>Star goals <small>{best ? "Best " + best + " / 3" : ARCADE_AWARDS[level] + " XP"}</small></h4>
      {[[!!stars, "Finish the board"], [!mistakes,"Make no mistakes",mistakes,"mistake"], [!hints,"Use no hints",hints,"hint"]].map(([met,label,total,unit]) =>
        <div key={label} data-lost={!!total}>
          <Star size={14} fill={met && stars ? "currentColor" : "none"}/>{label}
          {unit && <span>{total} {unit}{total === 1 ? "" : "s"}</span>}
        </div>)}
    </section>
    <section className="arc-log">
      <h4><History size={16}/>Moves<small>{count}</small></h4>
      {count ? <ol>{history.slice(Math.max(0, count-3), count).reverse().map((event,i) =>
        <li key={count-i}><samp>{String(count-i).padStart(2,"0")}</samp>{event.message}</li>)}</ol>
        : <p>{reviewing ? "Start of your run." : info.build ? "Select an action to begin." : "Choose a node on the board to begin."}</p>}
    </section>
  </aside>;
}

function Session({ id, level, choose, open, round, update, best, record, onVisualize, group }) {
  const order = ARCADE_GROUPS[group];
  const info = games[id];
  const engine = useMemo(() => info.build ? simulation(info, round.seed, level) :
    info.play(id, round.seed, level === "advanced"), [info, id, level, round.seed]);
  const Board = info.build ? SimulationBoard : ArcadeBoard;
  const [step, setStep] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [confirm, setConfirm] = useState("");
  const last = round.history.length;
  const reviewing = step != null;
  const view = useMemo(() => boardState(engine, round, step ?? last), [engine, round, step, last]);
  const { error, hint, stars } = round;
  const explain = reviewing && info.build && !view.complete;
  const message = explain ? "Next move · " + view.answer + " · " + view.hint :
    reviewing ? (step ? round.history[step-1].message : "Start of your run. Play or step through your moves.") :
    error?.message || (hint ? view.hint : round.history.at(-1)?.message);
  const done = stars && !reviewing;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setStep(step + 1);
      if (step + 1 >= last) setPlaying(false);
    }, (info.build ? 2800 : 1250) / speed);
    return () => clearTimeout(timer);
  }, [playing, step, last, speed, info]);
  function seek(value) {
    setStep(value);
    setPlaying(false);
  }
  function move(key) {
    if (stars || confirm) return;
    const next = takeTurn(engine, round, key);
    if (next.stars) {
      next.earned = best ? 0 : ARCADE_AWARDS[level];
      record({ id, mode: level, stars: next.stars });
    }
    update(next);
  }
  function again(shuffle) {
    setConfirm("");
    seek(null);
    update(newRound(round.seed + Number(shuffle)));
  }
  function restart(action) {
    if (!last && !round.hints && !round.mistakes) again(action === "shuffle");
    else setConfirm(action);
  }
  const nextGame = () => open(order[(order.indexOf(id) + 1) % order.length]);
  return <div className="arc-session" style={{ "--arc": info.color }}>
    <header className="arc-top">
      <button className="pl-btn pl-quiet" onClick={() => open("")}><ArrowLeft size={16}/>All games</button>
      <h3>{info.name} <small>{info.topic}</small></h3>
      <Levels {...{ id, level, choose }}/>
    </header>
    <div className="arc-layout">
      <section className="arc-field" aria-label={info.name + " board"}>
        <ProgressTrack {...{ id, view }}/>
        <div className="arc-objective" aria-live="polite">
          <strong><Target size={17}/>{view.prompt}</strong>
          <span>{view.detail}</span>
        </div>
        <Board id={id} info={info} view={view} policy={engine.policy} rule={engine.rule} onMove={move} disabled={!!stars || !!confirm}
          error={error?.key} target={explain || (hint && !stars) ? view.answer : null}/>
        <Strip strip={view.strip}/>
        <div className="arc-response" data-tone={error ? "error" : hint ? "hint" : "normal"} role="status">
          {error ? <CircleAlert size={17}/> : hint ? <Lightbulb size={17}/> : message ? <CircleCheck size={17}/> : <MousePointer2 size={17}/>}
          <span>{message || (info.build ? "Choose an action below the diagram. Using a hint costs one star." :
            "Select a node to make your move. Using a hint costs one star.")}</span>
        </div>
        {reviewing ? <div className="arc-replay">
          <LabTransport {...{ step, last, playing, speed, setSpeed, seek }} play={() => { if (step === last) setStep(0); setPlaying(!playing); }} reset={() => seek(0)}/>
          <button className="pl-btn" onClick={() => seek(null)}>Results</button>
        </div> : done ? <div className="arc-actions arc-complete">
          <b><CircleCheck size={16}/>Solved in {last} moves</b>
          <button className="pl-btn" onClick={() => seek(0)}><History size={14}/>Review</button>
          <button className="pl-btn pl-run" onClick={nextGame}>Next game<ArrowRight size={14}/></button>
        </div> : confirm ? <div className="arc-actions">
          <span>{confirm === "shuffle" ? "Replace this board?" : "Restart this board?"} Current moves will be lost.</span>
          <button className="pl-btn" onClick={() => setConfirm("")}>Cancel</button>
          <button className="pl-btn pl-run" onClick={() => again(confirm === "shuffle")}>Confirm</button>
        </div> : <div className="arc-actions">
          <button className="pl-btn" disabled={!last} onClick={() => update(undoTurn(round))}><Undo2 size={15}/>Undo</button>
          <button className="pl-btn pl-quiet" aria-label="Restart board" title="Restart board" onClick={() => restart("restart")}><RotateCcw size={15}/></button>
          <button className="pl-btn pl-quiet" title="New board" aria-label="New board" onClick={() => restart("shuffle")}><Shuffle size={15}/><span>New board</span></button>
          <button className="pl-btn arc-hint" title="Highlight the next move. This costs the no-hints star."
            disabled={hint && !error} onClick={() => update(hint ? { ...round, error: null } : showHint(round))}>
            <Lightbulb size={16}/>{hint && !error ? "Hint shown" : "Hint"}</button>
        </div>}
      </section>
      <PlayPanel {...{ round, level, best, step, again }} info={info.build ? { ...info, rule: engine.rule } : info} summary={view.summary}
        visualize={() => onVisualize(arcadeProgram(id, info.name, level, round.seed, engine.inputs))}/>
    </div>
  </div>;
}

export default function LabArcade({ arcade, setArcade, progress, record, onVisualize }) {
  const root = useRef(null);
  const { game, level, rounds, group = "structures" } = arcade;
  const changeGroup = group => setArcade(current => ({ ...current, group,
    level: arcadeLevels(ARCADE_GROUPS[group][0]).includes(current.level) ? current.level : "advanced" }));
  const key = game + "." + level;
  const choose = level => setArcade(current => ({ ...current, level }));
  const open = game => setArcade(current => ({ ...current, game }));
  const update = round => setArcade(current => ({ ...current, rounds: { ...current.rounds, [key]: round } }));
  useLayoutEffect(() => {
    root.current.closest(".pl-shell").scrollTop = 0;
  }, [game, level]);
  return <div className="arcade" ref={root}>
    {game ? <Session key={key} id={game} round={rounds[key] ?? newRound()} best={progress.records[key]}
      {...{ level, choose, open, update, record, onVisualize, group }}/> :
      <Library records={progress.records} {...{ level, rounds, choose, open, group, changeGroup }}/>}
  </div>;
}
