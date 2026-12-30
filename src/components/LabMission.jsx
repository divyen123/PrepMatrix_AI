import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronRight, CircleCheck, Code2, Compass, Crown, Flame, Gamepad2, Heart, ListChecks, LockKeyhole, RotateCcw, Shuffle, Star, Swords, Undo2, Trophy, Zap } from "lucide-react";
import { applyMove, makeMission, solved, traversal } from "../utils/labMissions.js";
import { guidedTurn, recoveryPoint } from "../utils/labGuidance.js";
import { labScenarios, stageQuestion } from "../utils/labScenarios.js";
import { assignments, boardSizes, ASSIGNMENT_REPLAY_LIMIT } from "../utils/labAssignments.js";
import { missionXP } from "../utils/labProgress.js";
import { campaignStatus, challengeTurn, isCampaign, levels, missionKey, moveLimit } from "../utils/labCampaign.js";
import useBoardFullscreen from "./useBoardFullscreen";
import LabMissionStage from "./LabMissionStage";
import LabMentor from "./LabMentor";
import "./LabMission.css";

const LabCoding = lazy(() => import("./LabCoding"));
const names = { play: "Free play", challenge: "Daily challenge", explore: "Guided lesson" };
const icons = { play: Gamepad2, challenge: Swords, explore: ListChecks };
const empty = () => ({ history: [], error: "", faults: 0, hints: 0, selected: null, stars: 0 });

function Info({ m, mode, completed, scenario, stage, children, xp }) {
  const Icon = icons[mode];
  return <header className="mission-info" data-boss={m.variant === levels.length - 1}>
    <div className="mission-type"><Icon size={16}/>{scenario ? scenario.title : names[mode]}
      {mode !== "explore" && <span>{completed ? <><CircleCheck size={14}/>XP earned</> : <><Zap size={14}/>{xp} XP</>}</span>}
    </div>
    {!scenario && <div className="mission-rank">
      Mission {m.variant + 1} of {levels.length}
      <b>{m.variant === levels.length - 1 && <Crown size={13}/>} {levels[m.variant].title}</b>
    </div>}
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

function MissionPicker({ m, mode, round, campaign, changeBoard, coaching, toggleGuide }) {
  const [, , max, unit] = boardSizes[m.id];
  const editable = mode !== "challenge";
  const items = assignments[m.id];
  const [preview, setPreview] = useState(null);
  const shown = preview ?? m.variant;
  const locked = shown >= campaign.unlocked;
  return <>
    <div className="mission-track" role="group" aria-label="Mission path" onMouseLeave={() => setPreview(null)}>
      {items.map((title, i) => {
        const current = i === m.variant;
        const saved = current ? round : round?.saved?.[i + "." + m.hard];
        const stars = campaign.ratings[i];
        const unavailable = i >= campaign.unlocked;
        const description = unavailable ? "Locked" : stars ? stars + " of 3 stars" :
          saved?.game?.history.length ? "In progress" : levels[i].title;
        return <button key={title} type="button" className="pl-btn" aria-pressed={current}
          aria-disabled={unavailable} data-finished={!!stars} data-partial={!!saved?.game?.history.length && !stars}
          aria-label={"Mission " + (i + 1) + " · " + title + " · " + description}
          onMouseEnter={() => setPreview(i)} onFocus={() => setPreview(i)} onBlur={() => setPreview(null)}
          onClick={() => unavailable ? setPreview(i) : changeBoard({ variant: i })}>
          {i === items.length - 1 ? <Crown size={17}/> : i + 1}
          {unavailable ? <LockKeyhole className="mission-lock" size={12}/> :
            stars > 0 && <span>{[1,2,3].map(k => <Star key={k} size={9} fill={stars >= k ? "currentColor" : "none"}/>)}</span>}
        </button>;
      })}
    </div>
    <div className="mission-track-caption">
      {locked ? <><LockKeyhole size={12}/>{items[shown]} · Clear mission {shown} first</> :
        preview != null && shown !== m.variant ? <>{items[shown]} · {levels[shown].title}
          {isCampaign(mode) && " · " + missionXP(mode, shown) + " XP"}</> :
        mode === "explore" ? "Choose a mission to learn its moves" :
          <>{campaign.completed} / {items.length} cleared <span><Star size={12}/>{campaign.ratings.reduce((a,b) => a+b,0)} / {items.length * 3}</span></>}
    </div>
    {editable && <div className="mission-picker">
      <label>{m.id === "queue" && m.variant === 1 ? "Passengers" : unit}
        <select aria-label="Board size" value={m.size} onChange={e => changeBoard({ size: Number(e.target.value) })}>
          {Array.from({ length: max - 7 }, (_, i) => <option key={i}>{i + 8}</option>)}
        </select>
      </label>
      <button className="pl-btn" title="Shuffle this board" aria-label="Shuffle this board" onClick={() => changeBoard({ shuffle: true })}>
        <Shuffle size={15}/>Shuffle
      </button>
      {mode === "play" && <button className="pl-btn mission-coach" onClick={toggleGuide} aria-pressed={coaching}
        title="Highlight each move and explain why. This counts as a hint.">
        <Compass size={15}/>{coaching ? "Guide on" : "Guide me"}</button>}
    </div>}
    {mode === "play" && <PracticeTools hard={m.hard} changeLevel={hard => changeBoard({ hard })}/>}
  </>;
}

function PracticeTools({ hard, changeLevel }) {
  return <div className="mission-practice">
    <div role="group" aria-label="Practice difficulty">
      <button className="pl-btn" aria-pressed={!hard} onClick={() => changeLevel(false)}>Standard</button>
      <button className="pl-btn" aria-pressed={hard} onClick={() => changeLevel(true)}><Flame size={14}/>Advanced</button>
    </div>
    <small>Both share one best score</small>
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
  const total = strict || network ? moveLimit(m) : m.budget;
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

function Results({ m, stars, again, advance, mode, earned, practice, review, nextMission, campaign }) {
  const next = { play: "Solve in code", challenge: "Next topic" };
  const nextTitle = assignments[m.id][m.variant + 1];
  return <div className="mission-results" role="status">
    <div className="mission-stars">{[1, 2, 3].map(i => <Star size={23} key={i} fill={stars >= i ? "currentColor" : "none"} data-earned={stars >= i}/>)}</div>
    <h4>{campaign.completed === levels.length ? "All missions cleared" :
      nextTitle ? "Mission complete" : "Boss defeated"}{earned > 0 && <span>+{earned} XP</span>}</h4>
    <p>{m.lesson}</p>
    <small>One star each for finishing, meeting the target and solving without hints or corrections.</small>
    {nextTitle && <div className="mission-up-next">{m.variant + 2 === levels.length ? <Crown size={16}/> : <Zap size={15}/>}
      Up next · {nextTitle}</div>}
    <div>
      {nextTitle && <button className="pl-btn pl-run" onClick={nextMission}>Next mission<ArrowRight size={15}/></button>}
      <button className={nextTitle ? "pl-btn" : "pl-btn pl-run"} onClick={advance}>{next[mode]}<ArrowRight size={15}/></button>
      {review && <button className="pl-btn" onClick={review}><Code2 size={15}/>Review as code</button>}
      <button className="pl-btn" onClick={again}><RotateCcw size={14}/>Retry</button>
      {mode === "play" && <button className="pl-btn" onClick={practice}>
        <Shuffle size={14}/>{stars === 3 && !m.hard ? "Harder board" : "Practice again"}</button>}
    </div>
  </div>;
}

function Round({ m, mode, progress, calendar, record, advance, board, round, saveRound, onReviewMoves,
  scenario, scenarioId, openScenario, stageScores, nextStage, restartScenario, campaign, fullscreen }) {
  const game = round?.game ?? empty();
  function setGame(next) {
    saveRound(previous => ({ ...previous, variant: m.variant, game: typeof next === "function" ? next(previous?.game ?? empty()) : next }));
  }
  const { selected, error, history, faults, stars, hints } = game;
  const moves = history.length;
  const state = history.at(-1)?.state ?? m.initial;
  const complete = solved(m, state);
  const strict = mode === "challenge";
  const guided = mode === "explore";
  const level = levels[m.variant];
  const hearts = game.hearts ?? level.hearts;
  const exhausted = strict && !complete && !hearts;
  const locked = !complete && strict && (exhausted || (m.id === "networks" ? state.cost : moves) >= moveLimit(m));
  const cleared = progress.records[missionKey(m.id, mode, m.variant, scenarioId)];
  const xp = guided ? 0 : missionXP(mode, m.variant, scenarioId);
  const daily = mode === "challenge";
  const free = mode === "play";
  const index = scenario?.stages.findIndex(([id]) => id === m.id);
  const stage = scenario?.stages[index];
  const coaching = free && !!game.coaching;
  const cue = coaching || guided ? guidedTurn(m, state, selected) : null;
  const recovery = free ? recoveryPoint(m, history) : null;
  const panel = useRef(null);
  useLayoutEffect(() => {
    if ((!complete && !exhausted) || guided || fullscreen.expanded) return;
    panel.current.querySelector(".mission-results, .mission-question")?.scrollIntoView({ block: "nearest" });
  }, [complete, guided, stars, exhausted, fullscreen.expanded]);
  function finish(updated) {
    const optimal = m.id === "networks" || updated.history.length <= m.budget;
    const rating = 1 + Number(optimal) + Number(!updated.hints && !updated.faults);
    const earned = (cleared ? 0 : xp) + (daily && !progress.days.includes(calendar.day) ? 10 : 0);
    setGame({ ...updated, stars: rating, earned, error: "" });
    record({ id: m.id, mode, stars: rating, daily, variant: m.variant, scenario: scenarioId });
  }
  function select(index, problem = "") {
    setGame({ ...game, ...(strict && problem ? challengeTurn(game, level, false) : {}),
      selected: index, error: problem, faults: faults + Number(Boolean(problem)), restored: false });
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
    const turn = strict ? challengeTurn(game, level, true) : {};
    const updated = { ...game, ...turn, restored: strict && turn.hearts > hearts, history: [...history, { ...result, action }],
      error: "", selected: null };
    if (!strict && !guided && solved(m, result.state)) return finish(updated);
    setGame(updated);
  }
  function rewind(to) {
    if (exhausted) return;
    setGame({ ...game, ...(strict ? challengeTurn(game, level, false) : {}),
      selected: null, history: history.slice(0, to), error: "", faults: faults + moves - to, stars: 0, restored: false });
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
    if (variant >= campaign.unlocked) return;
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
  const outcome = scenario && stars ? <ScenarioResults {...{ scenario, stageScores, index, nextStage, restartScenario, openScenario, m }} earned={game.earned}/> :
        stars ? <Results {...{ m, stars, mode, practice, review, campaign }}
          nextMission={() => changeBoard({ variant: m.variant + 1 })}
          advance={free ? () => onReviewMoves(m, null) : advance} earned={game.earned} again={reset}/> :
        strict && complete ? <ScenarioCheck {...{ m, game, finish }} update={setGame}/> :
        exhausted ? <section className="mission-results mission-defeat" role="status">
          <h4><Heart size={19}/>Out of hearts</h4>
          <p>{moves} moves played. Your unlocked missions and best stars are safe.</p>
          <p>{m.hint}</p>
          <div><button className="pl-btn pl-run" onClick={reset}><RotateCcw size={15}/>Retry mission</button></div>
        </section> : null;
  return <div className="pl-content mission-layout">
    <LabMissionStage {...board} {...{ m, state, complete, moves, selected, select, locked, message, cue }}
      act={act} undo={undo} reset={reset} exhausted={exhausted}
      fullscreen={fullscreen} outcome={outcome}
      challenge={strict && { hearts, combo: game.combo || 0, restored: game.restored }}
      recovery={recovery != null && <button className="pl-btn" onClick={() => rewind(recovery)}>
        <Undo2 size={14}/>Rewind {moves - recovery}</button>}
      error={exhausted ? "Out of hearts. " + (error || "Retry the mission to replenish them.") :
        locked ? "Limit reached. Undo or restart to try another approach." : complete ? "" : blocked || error}>
      {guided ? <div className="mission-controls">
        <button className="pl-btn pl-run" onClick={() => complete ? advance(m) : act(m.solution[moves])}>
          {complete ? "Play the game" : "Next step"}<ChevronRight size={16}/></button>
        <span>Step {moves} of {m.budget}</span>
        <button className="pl-btn" disabled={!moves} onClick={undo}>Back</button>
        <button className="pl-btn pl-quiet" aria-label="Restart lesson" onClick={reset}><RotateCcw size={15}/></button>
      </div> : null}
    </LabMissionStage>
    <aside ref={panel} inert={fullscreen.expanded} className="mission-panel">
      <Info {...{ m, mode, scenario, stage, xp }} completed={cleared}>
        {!scenario && <MissionPicker {...{ m, mode, round, campaign, changeBoard, coaching, toggleGuide }}/>}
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
      {outcome ? (!fullscreen.expanded && outcome) :
        <>
          {cue && <Prediction key={"predict-" + m.seed + "-" + moves} cue={cue} index={moves + m.seed}/>}
          {strict && <div className="mission-health-tip">
            <Heart size={15} fill="currentColor"/>
            <span>Invalid moves and Undo cost one heart. Make {level.combo} valid moves in a row to restore one.</span>
          </div>}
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
        <small>Complete each board and its calculation. Stage rewards are separate from the mission path.</small>
      </section>}
      {!scenario && mode === "challenge" && <footer>
        <small>{progress.days.includes(calendar.day) ? "Daily bonus collected" : "Daily bonus · +10 XP"}</small>
      </footer>}
    </aside>
  </div>;
}

export default function LabMission(props) {
  const fullscreen = useBoardFullscreen();
  const { subject, mode, calendar, round, scenario, review } = props;
  const campaign = campaignStatus(props.progress.records, subject, mode);
  const variant = scenario?.stages.find(([id]) => id === subject)?.[3] ?? round?.variant ??
    (isCampaign(mode) && campaign.next >= 0 ? campaign.next : 0);
  const hard = mode === "challenge" || Boolean(round?.hard);
  const seed = mode === "challenge" ? calendar.day + variant * 997 + (scenario?.seed ?? 0) * 173 :
    round?.seed ?? variant * 997 + Number(hard);
  const size = round?.size;
  const mission = useMemo(() => mode === "code" ? review?.mission ?? makeMission(subject) :
    makeMission(subject, seed, hard, { variant, size }), [subject, seed, hard, variant, size, mode, review?.mission]);
  return mode === "code" ? <Suspense fallback={<div className="pl-loading">Opening CodeMatrix…</div>}>
    <LabCoding {...props} fullscreen={fullscreen} m={mission} review={review?.actions}/>
  </Suspense> : <Round key={[variant, seed, size, hard].join("-")} {...props} m={mission} campaign={campaign} fullscreen={fullscreen}/>;
}
