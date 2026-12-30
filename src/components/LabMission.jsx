import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronRight, CircleCheck, Code2, Compass, Flame, Gamepad2, ListChecks, RotateCcw, Shuffle, Star, Swords, Undo2, Trophy, Zap } from "lucide-react";
import { applyMove, makeMission, solved, traversal } from "../utils/labMissions.js";
import { guidedTurn, recoveryPoint } from "../utils/labGuidance.js";
import { labScenarios, stageQuestion } from "../utils/labScenarios.js";
import { assignments, boardSizes, ASSIGNMENT_REPLAY_LIMIT } from "../utils/labAssignments.js";
import { AWARDS } from "../utils/labProgress.js";
import LabMissionStage from "./LabMissionStage";
import LabMentor from "./LabMentor";
import "./LabMission.css";

const LabCoding = lazy(() => import("./LabCoding"));
const names = { play: "Free play", challenge: "Daily challenge", explore: "Guided lesson" };
const icons = { play: Gamepad2, challenge: Swords, explore: ListChecks };
const empty = () => ({ history: [], error: "", faults: 0, hints: 0, selected: null, stars: 0 });

function Info({ m, mode, completed, scenario, stage, children }) {
  const Icon = icons[mode];
  return <header className="mission-info">
    <div className="mission-type"><Icon size={16}/>{scenario ? scenario.title : names[mode]}
      {mode !== "explore" && <span>{completed ? <><CircleCheck size={14}/>XP earned</> : <><Zap size={14}/>{AWARDS[mode]} XP</>}</span>}
    </div>
    <h3>{stage?.[1] || m.game}</h3>
    <p>{stage && stage[2] + " "}{m.task}</p>
    {children}
  </header>;
}

function ScenarioCheck({ m, game, finish, update }) {
  const [answer, setAnswer] = useState("");
  const q = stageQuestion(m, game.history);
  function check(event) {
    event.preventDefault();
    if (!answer.trim()) return;
    if (Number(answer) === q.answer) finish(game);
    else update({ ...game, faults: game.faults + 1, error: "Check the numbers and try again. Your board is safe." });
  }
  return <form className="mission-question mission-check" onSubmit={check}>
    <strong>Board solved · Check your result</strong>
    <samp>{q.data}</samp>
    <label htmlFor="stage-answer">{q.prompt}</label>
    <div>
      <input id="stage-answer" type="number" required step="1" value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Your answer"/>
      <button className="pl-btn pl-run">Check<ChevronRight size={14}/></button>
    </div>
    {game.error && <p role="alert">{game.error}</p>}
    {game.hints ? <p>{q.hint}</p> : <button className="pl-btn pl-quiet" type="button"
      onClick={() => update({ ...game, hints: 1 })}>Show how to calculate it</button>}
  </form>;
}

function ScenarioResults({ scenario, stageScores, index, nextStage, restartScenario, openScenario, earned, m }) {
  const next = scenario.stages[index + 1];
  return <section className="mission-results" role="status">
    <h4><Trophy size={19}/>{next ? "Stage cleared" : "Scenario complete"}
      <span>{stageScores.reduce((total, score) => total + score, 0)} / {stageScores.length * 3} stars</span></h4>
    <p>{m.lesson}</p>
    {earned > 0 && <strong>+{earned} XP</strong>}
    <div>
      {next ? <button className="pl-btn pl-run" onClick={nextStage}>{next[1]}<ChevronRight size={15}/></button> :
        <button className="pl-btn pl-run" onClick={restartScenario}><RotateCcw size={15}/>Play again</button>}
      <button className="pl-btn" onClick={() => openScenario("")}>Back to daily</button>
    </div>
  </section>;
}

function MissionPicker({ m, mode, round, changeBoard, coaching, toggleGuide }) {
  const [, , max, unit] = boardSizes[m.id];
  const editable = mode !== "challenge";
  return <>
    <div className="mission-picker">
      <label>Mission {m.variant + 1} of {assignments[m.id].length}
        <select aria-label="Mission" value={m.variant} onChange={e => changeBoard({ variant: Number(e.target.value) })}>
          {assignments[m.id].map((title, i) => {
            const saved = m.variant === i ? round : round?.saved?.[i + "." + m.hard];
            return <option key={title} value={i}>{title}{saved?.game?.stars ? " ★" : saved?.game?.history.length ? " •" : ""}</option>;
          })}
        </select>
      </label>
      {editable ? <>
        <label>{m.id === "queue" && m.variant === 1 ? "Passengers" : unit}
          <select aria-label="Board size" value={m.size} onChange={e => changeBoard({ size: Number(e.target.value) })}>
            {Array.from({ length: max - 7 }, (_, i) => <option key={i}>{i + 8}</option>)}
          </select>
        </label>
        <button className="pl-btn" title="Shuffle this board" aria-label="Shuffle this board" onClick={() => changeBoard({ shuffle: true })}>
          <Shuffle size={15}/>
        </button>
      </> : <span>{m.size} {m.id === "queue" && m.variant === 1 ? "people" : unit}</span>}
    </div>
    {mode === "play" && <PracticeTools hard={m.hard} changeLevel={hard => changeBoard({ hard })} {...{ coaching, toggleGuide }}/>}
  </>;
}

function PracticeTools({ hard, changeLevel, coaching, toggleGuide }) {
  return <div className="mission-practice">
    <div role="group" aria-label="Practice difficulty">
      <button className="pl-btn" aria-pressed={!hard} onClick={() => changeLevel(false)}>Standard</button>
      <button className="pl-btn" aria-pressed={hard} onClick={() => changeLevel(true)}><Flame size={14}/>Advanced</button>
    </div>
    <button className="pl-btn" onClick={toggleGuide} aria-pressed={coaching}
      title="Highlight each move and explain why. This counts as a hint.">
      <Compass size={15}/>{coaching ? "Guide on" : "Guide me"}</button>
  </div>;
}

function Prediction({ cue, index }) {
  const [choice, setChoice] = useState(null);
  if (!cue) return null;
  const options = index % 2 ? [cue.answer, cue.other] : [cue.other, cue.answer];
  const correct = choice === cue.answer;
  return <section className="mission-predict">
    <strong><Compass size={16}/>{cue.gesture}</strong>
    <p>{cue.why}</p>
    <div>
      <strong>Predict the result</strong>
      <p>{cue.question}</p>
      <div>{options.map(option => <button key={option} className="pl-btn" aria-pressed={choice === option}
        data-wrong={choice === option && !correct} onClick={() => setChoice(option)}>{option}</button>)}</div>
      <small role="status">{choice == null ? "Try a prediction or play the highlighted move." :
        correct ? "Correct! Try the move on the board." : "Try again. The board is unchanged."}</small>
    </div>
  </section>;
}

function formatAction([action, ...args]) {
  return action + "(" + args.map(v => JSON.stringify(v)).join(", ") + ")";
}

function Log({ m, history, state, strict, rewind }) {
  const count = history.length;
  const network = m.id === "networks";
  const total = network ? m.limit : m.budget;
  const current = network ? state.cost : count;
  const walk = m.id === "linked" && traversal(state);
  const ticks = Math.min(total, 24);
  return <div className="mission-log">
    <div><strong>{network ? "Route cost" : strict ? "Move limit" : "Moves"}</strong>
      <samp>{current} / {total}{!network && !strict ? " ideal" : ""}</samp>
    </div>
    <div className="mission-meter" aria-hidden="true" data-over={current > total}>
      {Array.from({ length: ticks }, (_, i) => <i key={i} data-lit={i < current * ticks / total}/>)}
    </div>
    {walk && <small>{walk.visited.length} / {state.values.length} reachable · {walk.cycle ? "Loops to " + state.values[walk.repeat] : "Ends at null"}
      <br/>{walk.path.join(" → ")}{walk.cycle && " ↺"}</small>}
    {m.id === "cpu" && <small>Wait so far · {state.wait} ms · {state.missed} missed deadlines</small>}
    {m.id === "search" && <small>{state.output.length} probes · {state.results.length} of {m.goal.length} queries resolved</small>}
    {m.id === "sorting" && <small>{state.values.filter((v, i) => v === m.goal[i]).length} / {m.size} bars in their final positions</small>}
    <div><strong>Move history</strong>{rewind && count ? <small>Rewind to before a move</small> : <ListChecks size={16}/>}</div>
    {count === 0 ? <p>Your first move will appear here.</p> :
      <ol>{history.slice(-3).reverse().map((move, i) => {
        const number = count - i;
        const entry = <><span>{String(number).padStart(2, "0")}</span><code>{formatAction(move.action)}</code></>;
        return <li key={number}>{rewind ?
          <button className="pl-btn pl-quiet" aria-label={"Rewind to before move " + number + ", " + formatAction(move.action)}
            onClick={() => rewind(number - 1)}>{entry}<Undo2 size={14}/></button> : entry}</li>;
      })}</ol>}
  </div>;
}

function Results({ m, stars, again, advance, mode, earned, practice, review, nextMission }) {
  const next = { play: "Solve in code", challenge: "Next topic" };
  return <div className="mission-results" role="status">
    <div className="mission-stars">{[1, 2, 3].map(i => <Star size={23} key={i} fill={stars >= i ? "currentColor" : "none"} data-earned={stars >= i}/>)}</div>
    <h4>Mission complete{earned > 0 && <span>+{earned} XP</span>}</h4>
    <p>{m.lesson}</p>
    <small>One star each for finishing, meeting the target and solving without hints or corrections.</small>
    <div>
      <button className="pl-btn pl-run" onClick={nextMission}>Next mission<ArrowRight size={15}/></button>
      <button className="pl-btn" onClick={advance}>{next[mode]}<ArrowRight size={15}/></button>
      {review && <button className="pl-btn" onClick={review}><Code2 size={15}/>Review as code</button>}
      <button className="pl-btn" onClick={again}><RotateCcw size={14}/>Retry</button>
      {mode === "play" && <button className="pl-btn" onClick={practice}>
        <Shuffle size={14}/>{stars === 3 && !m.hard ? "Harder board" : "Practice again"}</button>}
    </div>
  </div>;
}

function Round({ m, mode, progress, calendar, record, advance, board, round, saveRound, onReviewMoves,
  scenario, openScenario, stageScores, nextStage, restartScenario }) {
  const game = round?.game ?? empty();
  function setGame(next) {
    saveRound(previous => ({ ...previous, game: typeof next === "function" ? next(previous?.game ?? empty()) : next }));
  }
  const { selected, error, history, faults, stars, hints } = game;
  const moves = history.length;
  const state = history.at(-1)?.state ?? m.initial;
  const complete = solved(m, state);
  const strict = mode === "challenge";
  const guided = mode === "explore";
  const locked = !complete && strict && (m.id === "networks" ? state.cost >= m.limit : moves >= m.budget);
  const cleared = progress.records[m.id + "." + mode];
  const daily = mode === "challenge";
  const free = mode === "play";
  const index = scenario?.stages.findIndex(([id]) => id === m.id);
  const stage = scenario?.stages[index];
  const coaching = free && !!game.coaching;
  const cue = coaching || guided ? guidedTurn(m, state, selected) : null;
  const recovery = free ? recoveryPoint(m, history) : null;
  const panel = useRef(null);
  useLayoutEffect(() => {
    if (!complete || guided) return;
    panel.current.querySelector(".mission-results, .mission-question")?.scrollIntoView({ block: "nearest" });
  }, [complete, guided, stars]);
  function finish(updated) {
    const optimal = m.id === "networks" || updated.history.length <= m.budget;
    const rating = 1 + Number(optimal) + Number(!updated.hints && !updated.faults);
    const earned = (cleared ? 0 : AWARDS[mode]) + (daily && !progress.days.includes(calendar.day) ? 10 : 0);
    setGame({ ...updated, stars: rating, earned, error: "" });
    record({ id: m.id, mode, stars: rating, daily });
  }
  function select(index, problem = "") {
    setGame({ ...game, selected: index, error: problem, faults: faults + Number(Boolean(problem)) });
  }
  function act(action) {
    if (complete || locked) return;
    const result = applyMove(m, state, action);
    if (result.error) return select(null, result.error);
    if (guided) {
      const expected = m.solution[moves];
      const reversed = action[0] === "swap" && action[1] === expected[2] && action[2] === expected[1];
      if (!reversed && action.some((value, i) => expected[i] !== value)) {
        return select(null, "For this walkthrough, follow the highlighted move or choose Next step.");
      }
    }
    const updated = { ...game, history: [...history, { ...result, action }], error: "", selected: null };
    if (!strict && !guided && solved(m, result.state)) return finish(updated);
    setGame(updated);
  }
  function rewind(to) {
    setGame({ ...game, selected: null, history: history.slice(0, to), error: "", faults: faults + moves - to, stars: 0 });
  }
  function undo() {
    rewind(moves - 1);
  }
  function reset() {
    setGame(empty());
  }
  function practice() {
    changeBoard({ hard: m.hard || stars === 3, shuffle: true });
  }
  function changeBoard({ variant = m.variant, hard = m.hard, size, shuffle = false }) {
    if (!shuffle && variant === m.variant && hard === m.hard && (size == null || size === m.size)) return;
    const current = { seed: m.seed, size: m.size, game };
    const saved = { ...round?.saved, [m.variant + "." + m.hard]: current };
    const next = shuffle || size != null ? {
      seed: m.seed + 1, size: size ?? (hard === m.hard ? m.size : undefined),
    } : saved[variant + "." + hard];
    delete saved[variant + "." + hard];
    saveRound(() => ({ variant, hard, saved, ...next }));
  }
  function toggleGuide() {
    setGame({ ...game, coaching: !coaching, selected: null, error: "", hints: hints + Number(!coaching) });
  }
  const review = free && onReviewMoves && moves <= ASSIGNMENT_REPLAY_LIMIT ?
    () => onReviewMoves(m, history.map(move => move.action)) : null;
  const blocked = recovery != null ? m.id === "stack" ?
    "Crate " + m.goal[state.output.length] + " is trapped under another crate." :
    "No route from here fits the remaining budget." : "";
  const message = complete ? (strict && !stars ? "Objective reached. Answer the final question." : "Objective reached.") :
    selected != null ? "Select the destination for " + state.values[selected] + "." :
    history.at(-1)?.message;
  return <div className="pl-content mission-layout">
    <LabMissionStage {...board} {...{ m, state, complete, moves, selected, select, locked, message, cue }}
      act={act} undo={undo} reset={reset}
      recovery={recovery != null && <button className="pl-btn" onClick={() => rewind(recovery)}>
        <Undo2 size={14}/>Rewind {moves - recovery}</button>}
      error={locked ? "Limit reached. Undo or restart to try another approach." : complete ? "" : blocked || error}>
      {guided ? <div className="mission-controls">
        <button className="pl-btn pl-run" onClick={() => complete ? advance(m) : act(m.solution[moves])}>
          {complete ? "Play the game" : "Next step"}<ChevronRight size={16}/></button>
        <span>Step {moves} of {m.budget}</span>
        <button className="pl-btn" disabled={!moves} onClick={undo}>Back</button>
        <button className="pl-btn pl-quiet" aria-label="Restart lesson" onClick={reset}><RotateCcw size={15}/></button>
      </div> : null}
    </LabMissionStage>
    <aside ref={panel} className="mission-panel">
      <Info {...{ m, mode, scenario, stage }} completed={cleared}>
        {!scenario && <MissionPicker {...{ m, mode, round, changeBoard, coaching, toggleGuide }}/>}
        {daily && (scenario ? <div className="mission-chapter">
          <span>Stage {index + 1} of {scenario.stages.length}</span>
          {scenario.stages.map(([id, title], i) => <i key={id} title={title} data-passed={!!stageScores[i]} data-current={i === index}/>)}
          <button className="pl-btn pl-quiet" onClick={() => openScenario("")}>Exit scenario</button>
        </div> : <details className="mission-scenarios">
          <summary>Multi-stage scenarios · {Object.keys(labScenarios).length}</summary>
          <div>{Object.entries(labScenarios).map(([id, path]) => <button key={id} className="pl-btn" title={path.brief} onClick={() => openScenario(id)}>
            {path.title}<small>{path.stages.length} stages</small><ChevronRight size={14}/></button>)}</div>
        </details>)}
      </Info>
      {scenario && stars ? <ScenarioResults {...{ scenario, stageScores, index, nextStage, restartScenario, openScenario, m }} earned={game.earned}/> :
        stars ? <Results {...{ m, stars, mode, practice, review }}
          nextMission={() => changeBoard({ variant: (m.variant + 1) % assignments[m.id].length })}
          advance={free ? () => onReviewMoves(m, null) : advance} earned={game.earned} again={reset}/> :
        strict && complete ? <ScenarioCheck {...{ m, game, finish }} update={setGame}/> :
        <>
          {cue && <Prediction key={"predict-" + m.seed + "-" + moves} cue={cue} index={moves + m.seed}/>}
          <Log {...{ m, state, history, strict }} rewind={free ? rewind : null}/>
          {!guided && <div className="mission-checks">
            <strong>Star goals</strong>
            {[[{ stack: "Ship every crate", queue: m.variant === 1 ? "Board all passengers" : "Deliver every bag", linked: m.circular ? "Complete the ring" : "Repair the line", sorting: "Sort every bar",
              networks: "Reach " + m.destination + " via all stops", cpu: "Complete all jobs", search: "Resolve every query" }[m.id], "open"],
            [m.id === "networks" ? "Use the cheapest route" : "Finish within " + m.budget + " moves", locked || (m.id !== "networks" && moves > m.budget) ? "lost" : "open"],
            ["Solve without hints or corrections", hints || faults ? "lost" : "open"]].map(([title, status]) =>
              <div key={title} data-goal={status}><Star size={14}/>{title}</div>)}
          </div>}
          {free && <div className="mission-code-link">
            <button className="pl-btn" onClick={() => onReviewMoves(m, null)}><Code2 size={15}/>Solve in code</button>
            {moves > 0 && review && <button className="pl-btn pl-quiet" onClick={review}>Review moves<ChevronRight size={15}/></button>}
          </div>}
          {guided ? <div className="lesson-tip"><strong>{complete ? "Takeaway" : "How it works"}</strong>
            <p>{complete ? m.lesson : m.hint}</p></div> :
            <LabMentor key={"mentor-" + m.seed + "-" + moves} m={m} state={state} problem={error} onHint={() => setGame(g => ({ ...g, hints: g.hints + 1 }))}/>}
        </>}
      {scenario && !stars && <section className="mission-itinerary">
        <strong>{scenario.title}</strong>
        <p>{scenario.brief}</p>
        {scenario.stages.map(([id, title], i) => <div key={id} aria-current={i === index ? "step" : undefined}>
          {stageScores[i] ? <Check size={14}/> : i + 1} {title}{!!stageScores[i] && <span>{stageScores[i]} ★</span>}
        </div>)}
        <small>Complete each board and its calculation. Stars and XP count toward the daily challenge for that topic.</small>
      </section>}
      {!scenario && mode === "challenge" && <footer>
        <small>{progress.days.includes(calendar.day) ? "Daily bonus collected" : "Daily bonus · +10 XP"}</small>
      </footer>}
    </aside>
  </div>;
}

export default function LabMission(props) {
  const { subject, mode, calendar, round, scenario, review } = props;
  const variant = scenario?.stages.find(([id]) => id === subject)?.[3] ?? round?.variant ?? 0;
  const hard = mode === "challenge" || Boolean(round?.hard);
  const seed = mode === "challenge" ? calendar.day + variant * 997 + (scenario?.seed ?? 0) * 173 :
    round?.seed ?? variant * 997 + Number(hard);
  const size = round?.size;
  const mission = useMemo(() => mode === "code" ? review?.mission ?? makeMission(subject) :
    makeMission(subject, seed, hard, { variant, size }), [subject, seed, hard, variant, size, mode, review?.mission]);
  return mode === "code" ? <Suspense fallback={<div className="pl-loading">Opening CodeMatrix…</div>}>
    <LabCoding {...props} m={mission} review={review?.actions}/>
  </Suspense> : <Round key={[variant, seed, size, hard].join("-")} {...props} m={mission}/>;
}
