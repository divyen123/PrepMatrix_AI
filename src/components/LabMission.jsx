import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowRight, Check, ChevronRight, CircleCheck, Gamepad2, GraduationCap, ListChecks, RotateCcw, Shuffle, Star, Swords, Trophy, Users, Zap } from "lucide-react";
import { applyMove, makeMission, solved, traversal } from "../utils/labMissions.js";
import { AWARDS } from "../utils/labProgress.js";
import LabMissionStage from "./LabMissionStage";
import LabMentor from "./LabMentor";
import "./LabMission.css";

const LabCoding = lazy(() => import("./LabCoding"));
const names = { play: "Free play", challenge: "Daily challenge", mastery: "Mastery check", explore: "Guided lesson" };
const icons = { play: Gamepad2, challenge: Swords, mastery: GraduationCap, explore: ListChecks };
const empty = () => ({ history: [], error: "", faults: 0, hints: 0, selected: null, stars: 0 });

function Info({ m, mode, completed, duel }) {
  const Icon = duel ? Users : icons[mode];
  return <header className="mission-info">
    <div className="mission-type"><Icon size={16}/>{duel ? "Weekly duel" : names[mode]}
      {mode !== "explore" && !duel && <span>{completed ? <><CircleCheck size={14}/>Cleared</> : <><Zap size={14}/>{AWARDS[mode]} XP</>}</span>}
    </div>
    <h3>{m.game}</h3>
    <p>{m.task}</p>
  </header>;
}

function formatAction([action, ...args]) {
  return action + "(" + args.map(v => JSON.stringify(v)).join(", ") + ")";
}

function Log({ m, history, state, strict }) {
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
    <div><strong>Move history</strong><ListChecks size={16}/></div>
    {count === 0 ? <p>Your first move will appear here.</p> :
      <ol>{history.slice(-3).reverse().map((move, i) => <li key={count - i}>
        <span>{String(count - i).padStart(2, "0")}</span><code>{formatAction(move.action)}</code>
      </li>)}</ol>}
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

function Results({ m, stars, again, advance, mode, earned, practice }) {
  const next = { explore: "Play the game", play: "Solve in code", challenge: "Try mastery", mastery: "Next topic" };
  return <div className="mission-results" role="status">
    <div className="mission-stars">{[1, 2, 3].map(i => <Star size={23} key={i} fill={stars >= i ? "currentColor" : "none"} data-earned={stars >= i}/>)}</div>
    <h4>{mode === "mastery" ? "Topic mastered" : "Mission complete"}{earned > 0 && <span>+{earned} XP</span>}</h4>
    <p>{m.lesson}</p>
    <small>One star each for finishing, meeting the target and solving without hints or corrections.</small>
    <div>
      <button className="pl-btn pl-run" onClick={advance}>{next[mode]}<ArrowRight size={15}/></button>
      <button className="pl-btn" onClick={again}><RotateCcw size={14}/>Retry</button>
      {mode === "play" && <button className="pl-btn" onClick={practice}>
        <Shuffle size={14}/>{stars === 3 ? "Harder board" : "Practice again"}</button>}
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

function Round({ m, mode, progress, calendar, record, advance, board, round, saveRound }) {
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
      if (mode !== "mastery") return finish(updated);
    }
    setGame(updated);
  }
  function undo() {
    setGame({ ...game, selected: null, history: history.slice(0, -1), error: "", faults: faults + 1, stars: 0 });
  }
  function reset() {
    setGame({ ...empty(), faults: duel ? faults + moves : 0 });
  }
  function toggleDuel(next) {
    setDuelGame(empty());
    setDuel(next);
  }
  function practice() {
    saveRound(previous => ({ game: empty(), seed: (previous.seed || calendar.day) + 1, hard: stars === 3 }));
  }
  const message = complete ? "Objective reached. " + (mode === "mastery" && !stars ? "Answer the final question." : "") :
    selected != null ? "Select the destination for " + state.values[selected] + "." :
    history.at(-1)?.message;
  return <div className="pl-content mission-layout">
    {duel?.ready ? <section className="duel-cover"><Duel {...duel} start={() => setDuel({ ...duel, ready: false })}
      exit={() => toggleDuel(null)} best={best?.week === calendar.week ? best.score : null}/></section> :
    <LabMissionStage {...board} {...{ m, state, complete, moves, selected, select, locked, message }}
      act={guided ? undefined : act} undo={undo} reset={reset}
      error={locked ? "Limit reached. Undo or restart to try another approach." : complete ? "" : error}>
      {guided ? <div className="mission-controls">
        <button className="pl-btn pl-run" onClick={() => complete ? advance() : act(m.solution[moves])}>
          {complete ? "Play the game" : "Next step"}<ChevronRight size={16}/></button>
        <span>Step {moves} of {m.budget}</span>
        <button className="pl-btn" disabled={!moves} onClick={undo}>Back</button>
        <button className="pl-btn pl-quiet" aria-label="Restart lesson" onClick={reset}><RotateCcw size={15}/></button>
      </div> : duel?.score != null ? <div className="mission-controls"><Check size={16}/>Duel finished</div> : null}
    </LabMissionStage>}
    <aside className="mission-panel">
      <Info {...{ m, mode, duel }} completed={cleared}/>
      {duel?.score != null ?
        <Duel {...duel} exit={() => toggleDuel(null)} best={best?.week === calendar.week ? best.score : null}/> :
        stars ? <Results {...{ m, stars, mode, advance, practice }} earned={game.earned} again={reset}/> :
        complete && mode === "mastery" ? <Question {...{ m, error }} choose={correct => correct ? finish(game) :
          select(null, "Try again. Think about what the last operation changed.")}/> :
        !duel?.ready && <>
          {duel && <div className="duel-turn">Player {duel.first == null ? 1 : 2} · {faults} corrections</div>}
          <Log {...{ m, state, history, strict }}/>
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
            !duel && <LabMentor key={moves} m={m} state={state} problem={error} onHint={() => setGame(g => ({ ...g, hints: g.hints + 1 }))}/>}
        </>}
      {mode === "challenge" && !duel?.ready && duel?.score == null && <footer className="duel-switch">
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
