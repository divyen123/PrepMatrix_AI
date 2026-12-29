import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowRight, Check, ChevronRight, CircleCheck, Code2, Compass, Flame, Gamepad2, GraduationCap, ListChecks, RotateCcw, Shuffle, Star, Swords, Undo2, Trophy, Users, Zap } from "lucide-react";
import { applyMove, makeMission, solved, traversal } from "../utils/labMissions.js";
import { guidedTurn, recoveryPoint } from "../utils/labGuidance.js";
import { labScenarios, stageQuestion } from "../utils/labScenarios.js";
import { AWARDS } from "../utils/labProgress.js";
import LabMissionStage from "./LabMissionStage";
import LabMentor from "./LabMentor";
import "./LabMission.css";

const LabCoding = lazy(() => import("./LabCoding"));
const names = { play: "Free play", challenge: "Daily challenge", mastery: "Mastery check", explore: "Guided lesson" };
const icons = { play: Gamepad2, challenge: Swords, mastery: GraduationCap, explore: ListChecks };
const empty = () => ({ history: [], error: "", faults: 0, hints: 0, selected: null, stars: 0 });

function Info({ m, mode, completed, duel, scenario, stage, children }) {
  const Icon = duel ? Users : icons[mode];
  return <header className="mission-info">
    <div className="mission-type"><Icon size={16}/>{scenario ? scenario.title : duel ? "Weekly duel" : names[mode]}
      {mode !== "explore" && !duel && <span>{completed ? <><CircleCheck size={14}/>Cleared</> : <><Zap size={14}/>{AWARDS[mode]} XP</>}</span>}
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
  const elapsed = state.output.reduce((sum, item) => sum + item, 0);
  const wait = state.output.reduce((sum, v, i) => sum + (state.output.length - 1 - i) * v, 0);
  return <div className="mission-log">
    <div><strong>{network ? "Route cost" : strict ? "Move limit" : "Moves"}</strong>
      <samp>{current} / {total}{!network && !strict ? " ideal" : ""}</samp>
    </div>
    <div className="mission-meter" aria-hidden="true" data-over={current > total}>
      {Array.from({ length: total }, (_, i) => <i key={i} data-lit={i < current}/>)}
    </div>
    {walk && <small>{walk.visited.length} / {state.values.length} reachable · {walk.cycle ? "Loop detected" : "No cycle"}</small>}
    {m.id === "cpu" && <small>Total waiting time · {wait + elapsed * state.values.length} ms</small>}
    {m.id === "search" && <small>{state.low} ≤ index ≤ {state.high}</small>}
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

function Question({ m, choose, error }) {
  const [question, correct, ...others] = m.quiz;
  const answers = [...others];
  answers.splice((m.seed + m.id.charCodeAt(0) + m.id.length) % 3, 0, correct);
  return <section className="mission-question">
    <strong>Final check</strong>
    <p>{question}</p>
    {answers.map(answer => <button className="pl-btn" key={answer} onClick={() => choose(answer === correct)}>{answer}</button>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}

function Results({ m, stars, again, advance, mode, earned, practice, review }) {
  const next = { explore: "Play the game", play: "Solve in code", challenge: "Try mastery", mastery: "Next topic" };
  return <div className="mission-results" role="status">
    <div className="mission-stars">{[1, 2, 3].map(i => <Star size={23} key={i} fill={stars >= i ? "currentColor" : "none"} data-earned={stars >= i}/>)}</div>
    <h4>{mode === "mastery" ? "Topic mastered" : "Mission complete"}{earned > 0 && <span>+{earned} XP</span>}</h4>
    <p>{m.lesson}</p>
    <small>One star each for finishing, meeting the target and solving without hints or corrections.</small>
    <div>
      <button className="pl-btn pl-run" onClick={advance}>{next[mode]}<ArrowRight size={15}/></button>
      {review && <button className="pl-btn" onClick={review}><Code2 size={15}/>Review as code</button>}
      <button className="pl-btn" onClick={again}><RotateCcw size={14}/>Retry</button>
      {mode === "play" && <button className="pl-btn" onClick={practice}>
        <Shuffle size={14}/>{stars === 3 && !m.hard ? "Harder board" : "Practice again"}</button>}
    </div>
  </div>;
}

function Duel({ first, score, ready, start, exit, best }) {
  const result = score === first ? "Draw" : score < first ? "Player 2 wins" : "Player 1 wins";
  return <div className="mission-results duel-card">
    <Trophy size={28}/>
    <h4>{score != null ? result : first != null ? "Pass to player 2" : "Weekly duel"}</h4>
    <p>Two players share this device. Solve the same board in turns. Fewest moves plus corrections wins. No hints.</p>
    {best != null && <small>Best this week · {best}</small>}
    {first != null && <strong>Player 1 · {first}{score != null ? "   /   Player 2 · " + score : ""}</strong>}
    {ready && <div><button className="pl-btn pl-run" onClick={start}>Start player {first != null ? 2 : 1}<ArrowRight size={14}/></button>
      <button className="pl-btn" onClick={exit}>Exit duel</button></div>}
    {score != null && <div><button className="pl-btn pl-run" onClick={exit}>Back to daily challenge</button></div>}
  </div>;
}

function Round({ m, mode, progress, calendar, record, advance, board, round, saveRound, onReviewMoves,
  scenario, openScenario, stageScores, nextStage, restartScenario }) {
  const [duelGame, setDuelGame] = useState(empty);
  const [duel, setDuel] = useState(null);
  const game = duel ? duelGame : round?.game ?? empty();
  const weekly = useMemo(() => duel && makeMission(m.id, calendar.week, true), [m.id, calendar.week, duel]);
  if (weekly) m = weekly;
  function setGame(next) {
    if (duel) return setDuelGame(next);
    saveRound(previous => ({ ...previous, game: typeof next === "function" ? next(previous?.game ?? empty()) : next }));
  }
  const { selected, error, history, faults, stars, hints } = game;
  const moves = history.length;
  const state = history.at(-1)?.state ?? m.initial;
  const complete = solved(m, state);
  const strict = mode === "challenge" || mode === "mastery";
  const guided = mode === "explore";
  const locked = !complete && strict && (m.id === "networks" ? state.cost >= m.limit : moves >= m.budget);
  const cleared = progress.records[m.id + "." + mode];
  const best = progress.weekly[m.id];
  const daily = mode === "challenge" && !duel;
  const free = mode === "play";
  const index = scenario?.stages.findIndex(([id]) => id === m.id);
  const stage = scenario?.stages[index];
  const coaching = free && !!game.coaching;
  const cue = coaching ? guidedTurn(m, state, selected) : null;
  const recovery = free ? recoveryPoint(m, history) : null;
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
    const updated = { ...game, history: [...history, { ...result, action }], error: "", selected: null };
    if (solved(m, result.state) && !guided) {
      if (duel) {
        const score = moves + 1 + faults;
        if (duel.first == null) {
          setDuel({ first: score, ready: true });
          setGame(empty());
        } else {
          setDuel({ first: duel.first, score });
          setGame(updated);
          record({ id: m.id, mode: "duel", score: Math.min(duel.first, score) });
        }
        return;
      }
      if (mode !== "mastery" && !scenario) return finish(updated);
    }
    setGame(updated);
  }
  function rewind(to) {
    setGame({ ...game, selected: null, history: history.slice(0, to), error: "", faults: faults + moves - to, stars: 0 });
  }
  function undo() {
    rewind(moves - 1);
  }
  function reset() {
    setGame({ ...empty(), faults: duel ? faults + moves : 0 });
  }
  function toggleDuel(next) {
    setDuelGame(empty());
    setDuel(next);
  }
  function practice() {
    changeLevel(m.hard || stars === 3, true);
  }
  function changeLevel(hard, shuffle = false) {
    if (hard === m.hard && !shuffle) return;
    // Keep the unfinished board for the other difficulty when switching tabs.
    const current = { seed: m.seed, game };
    const next = !shuffle && round?.other;
    const seed = shuffle || hard ? (m.seed || calendar.day) + 1 : 0;
    saveRound(() => ({
      hard, seed: next?.seed ?? seed, game: next?.game ?? empty(),
      other: hard === m.hard ? round?.other : current,
    }));
  }
  function toggleGuide() {
    setGame({ ...game, coaching: !coaching, selected: null, error: "", hints: hints + Number(!coaching) });
  }
  const review = free && !m.hard && !m.seed && onReviewMoves && moves <= 64 ?
    () => onReviewMoves(m, history.map(move => move.action)) : null;
  const blocked = recovery != null ? m.id === "stack" ?
    "Crate " + m.goal[state.output.length] + " is trapped under another crate." :
    "No route from here fits the remaining budget." : "";
  const message = complete ? "Objective reached. " + ((mode === "mastery" || scenario) && !stars ? "Answer the final question." : "") :
    selected != null ? "Select the destination for " + state.values[selected] + "." :
    history.at(-1)?.message;
  return <div className="pl-content mission-layout">
    {duel?.ready ? <section className="duel-cover"><Duel {...duel} start={() => setDuel({ ...duel, ready: false })}
      exit={() => toggleDuel(null)} best={best?.week === calendar.week ? best.score : null}/></section> :
    <LabMissionStage {...board} {...{ m, state, complete, moves, selected, select, locked, message, cue }}
      act={guided ? undefined : act} undo={undo} reset={reset}
      recovery={recovery != null && <button className="pl-btn" onClick={() => rewind(recovery)}>
        <Undo2 size={14}/>Rewind {moves - recovery}</button>}
      error={locked ? "Limit reached. Undo or restart to try another approach." : complete ? "" : blocked || error}>
      {guided ? <div className="mission-controls">
        <button className="pl-btn pl-run" onClick={() => complete ? advance() : act(m.solution[moves])}>
          {complete ? "Play the game" : "Next step"}<ChevronRight size={16}/></button>
        <span>Step {moves} of {m.budget}</span>
        <button className="pl-btn" disabled={!moves} onClick={undo}>Back</button>
        <button className="pl-btn pl-quiet" aria-label="Restart lesson" onClick={reset}><RotateCcw size={15}/></button>
      </div> : duel?.score != null ? <div className="mission-controls"><Check size={16}/>Duel finished</div> : null}
    </LabMissionStage>}
    <aside className="mission-panel">
      <Info {...{ m, mode, duel, scenario, stage }} completed={cleared}>
        {free && !complete && <PracticeTools {...{ hard: m.hard, changeLevel, coaching, toggleGuide }}/>}
        {daily && (scenario ? <div className="mission-chapter">
          <span>Stage {index + 1} of {scenario.stages.length}</span>
          {scenario.stages.map(([id, title], i) => <i key={id} title={title} data-passed={!!stageScores[i]} data-current={i === index}/>)}
          <button className="pl-btn pl-quiet" onClick={() => openScenario("")}>Exit scenario</button>
        </div> : <div className="mission-scenarios">
          <strong>Multi-stage scenarios</strong>
          <div>{Object.entries(labScenarios).map(([id, path]) => <button key={id} className="pl-btn" title={path.brief} onClick={() => openScenario(id)}>
            {path.title}<small>{path.stages.length} stages</small><ChevronRight size={14}/></button>)}</div>
        </div>)}
      </Info>
      {duel?.score != null ?
        <Duel {...duel} exit={() => toggleDuel(null)} best={best?.week === calendar.week ? best.score : null}/> :
        scenario && stars ? <ScenarioResults {...{ scenario, stageScores, index, nextStage, restartScenario, openScenario, m }} earned={game.earned}/> :
        stars ? <Results {...{ m, stars, mode, advance, practice, review }} earned={game.earned} again={reset}/> :
        scenario && complete ? <ScenarioCheck {...{ m, game, finish }} update={setGame}/> :
        complete && mode === "mastery" ? <Question {...{ m, error }} choose={correct => correct ? finish(game) :
          select(null, "Try again. Think about what the last operation changed.")}/> :
        !duel?.ready && <>
          {duel && <div className="duel-turn">Player {duel.first == null ? 1 : 2} · {faults} corrections</div>}
          {cue && <Prediction key={"predict-" + m.seed + "-" + moves} cue={cue} index={moves + m.seed}/>}
          <Log {...{ m, state, history, strict }} rewind={free ? rewind : null}/>
          {!guided && !duel && <div className="mission-checks">
            <strong>Star goals</strong>
            {[[{ stack: "Ship every crate", queue: "Deliver every bag", linked: "Restore the chain", sorting: "Sort every bar",
              networks: "Reach D", cpu: "Complete all jobs", search: "Find the target" }[m.id], "open"],
            [m.id === "networks" ? "Use the cheapest route" : "Finish within " + m.budget + " moves", locked || (m.id !== "networks" && moves > m.budget) ? "lost" : "open"],
            ["Solve without hints or corrections", hints || faults ? "lost" : "open"]].map(([title, status]) =>
              <div key={title} data-goal={status}><Star size={14}/>{title}</div>)}
          </div>}
          {guided ? <div className="lesson-tip"><strong>{complete ? "Takeaway" : "How it works"}</strong>
            <p>{complete ? m.lesson : m.hint}</p></div> : mode === "mastery" ?
            <div className="lesson-tip">Solve independently, then answer a concept question to earn mastery.</div> :
            !duel && <LabMentor key={"mentor-" + m.seed + "-" + moves} m={m} state={state} problem={error} onHint={() => setGame(g => ({ ...g, hints: g.hints + 1 }))}/>}
        </>}
      {scenario && !stars && <section className="mission-itinerary">
        <strong>{scenario.title}</strong>
        <p>{scenario.brief}</p>
        {scenario.stages.map(([id, title], i) => <div key={id} aria-current={i === index ? "step" : undefined}>
          {stageScores[i] ? <Check size={14}/> : i + 1} {title}{!!stageScores[i] && <span>{stageScores[i]} ★</span>}
        </div>)}
        <small>Complete each board and its calculation. Stars and XP count toward the daily challenge for that topic.</small>
      </section>}
      {!scenario && mode === "challenge" && !duel?.ready && duel?.score == null && <footer className="duel-switch">
        <small>{duel ? "Same device · Two players" : progress.days.includes(calendar.day) ? "Daily bonus collected" : "Daily bonus · +10 XP"}</small>
        <button className="pl-btn" onClick={() => toggleDuel(duel ? null : { ready: true })}><Users size={15}/>{duel ? "Exit duel" : "Weekly duel"}</button>
      </footer>}
    </aside>
  </div>;
}

export default function LabMission(props) {
  const { subject, mode, calendar, round } = props;
  const seed = mode === "challenge" ? calendar.day : mode === "mastery" ? calendar.day + 101 : round?.seed ?? 0;
  const hard = mode === "challenge" || mode === "mastery" || Boolean(round?.hard);
  const mission = useMemo(() => makeMission(subject, seed, hard), [subject, seed, hard]);
  return mode === "code" ? <Suspense fallback={<div className="pl-loading">Opening CodeMatrix…</div>}>
    <LabCoding m={mission} {...props}/>
  </Suspense> : <Round {...props} m={mission}/>;
}
