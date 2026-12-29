import { memo, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clock3, Copy, Flag, Globe2, History, KeyRound, LoaderCircle, Radio, RefreshCw, Swords, Trophy, UserRound, UserRoundPlus, UsersRound } from "lucide-react";
import useLabDuel from "../hooks/useLabDuel.js";
import { applyMove, makeMission, SUBJECTS } from "../utils/labMissions.js";
import LabMissionStage from "./LabMissionStage";
import "./LabMission.css";
import "./LabOnline.css";

const outcomes = { win: "You won", loss: "Opponent won", draw: "Draw", void: "No result" };
const reasons = {
  expired: "The room expired before both players were ready.",
  cancelled: "A player left before the start.",
  forfeit: "The match ended by forfeit.",
  timeout: "Time’s up. Only completed boards qualify.",
  limit: "A player reached the 100-turn limit.",
};
const clock = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const finishTime = ms => (ms / 1000).toFixed(1) + "s";

function Join({ subject, send, disabled }) {
  const [code, setCode] = useState("");
  return <section className="online-actions">
    <button className="pl-btn pl-run" disabled={disabled} onClick={() => send({ kind: "quick", subject })}>
      <Swords size={17}/>Find an opponent</button>
    <button className="pl-btn" disabled={disabled} onClick={() => send({ kind: "host", subject })}>
      <UserRoundPlus size={17}/>Create private room</button>
    <form onSubmit={event => { event.preventDefault(); if (!disabled && code.length === 8) send({ kind: "join", code }); }}>
      <label htmlFor="lab-room-code">Have a room code?</label>
      <div><input id="lab-room-code" autoComplete="off" spellCheck={false} aria-label="Room code"
        placeholder="8 characters" value={code}
        onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}/>
        <button className="pl-btn" type="submit" disabled={disabled || code.length !== 8}>Join<ArrowRight size={15}/></button></div>
    </form>
  </section>;
}

function Invite({ code }) {
  const [copied, setCopied] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("done");
    } catch { setCopied("manual"); }
  }
  return <div className="online-invite">
    <strong><KeyRound size={15}/>Private room code</strong>
    <div><samp>{code}</samp>
      <button className="pl-btn" onClick={copy} aria-label="Copy room code">
        {copied === "done" ? <><Check size={15}/>Copied</> : <><Copy size={15}/>Copy</>}
      </button>
    </div>
    <small>{copied === "manual" ? "Select the code to copy it manually." : "Share this code with another student. They can join from Online in their labs."}</small>
  </div>;
}

function ResultsHistory({ recent }) {
  if (!recent.length) return null;
  return <section className="online-history">
    <strong><History size={16}/>Recent matches</strong>
    {recent.map(match => <div key={match.code}>
      <time dateTime={new Date(match.endedAt).toISOString()}>{new Date(match.endedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>
      <span>{SUBJECTS[match.subject].title}</span>
      <span>{match.me.score} – {match.opponent.score}</span>
      <b data-outcome={match.outcome}>{({ win: "Win", loss: "Loss", draw: "Draw", void: "Unfinished" })[match.outcome]}</b>
    </div>)}
  </section>;
}

function Arena({ room, seconds }) {
  const ended = room.phase === "finished";
  const countdown = room.phase === "playing";
  function player(person, you) {
    return <div className="online-seat" data-team={you ? "teal" : "purple"} data-empty={!person}>
      <div>{person ? <UserRound size={46}/> : ended ? <UsersRound size={40}/> : <LoaderCircle size={33} className="lab-spin"/>}</div>
      <strong>{you ? "You" : "Opponent"}</strong>
      <span>{!person ? ended ? "No player" : "Waiting…" : ended ?
        person.elapsed == null ? "Unfinished" : finishTime(person.elapsed) :
        person.ready ? <><Check size={14}/>Ready</> : "In room"}</span>
    </div>;
  }
  return <section className="online-arena" aria-label="Match room">
    <span>{SUBJECTS[room.subject].game}</span>
    <div>{player(room.me, true)}
      <b>{countdown ? seconds || "Go" : ended && room.outcome === "win" ? <Trophy size={32}/> : "VS"}</b>
      {player(room.opponent, false)}</div>
    <strong role="status">{ended ? outcomes[room.outcome] : countdown ? "Get ready" :
      room.opponent ? "Opponent connected" : room.quick ? "Finding an opponent…" : "Waiting for your opponent"}</strong>
  </section>;
}

function Scores({ room }) {
  return <div className="online-scores" aria-label="Match scores">
    {[room.me, room.opponent].map((p, i) => <div key={i} data-team={i ? "purple" : "teal"}>
      <strong>{i ? "Opponent" : "You"}<b aria-label={"Score " + p.score}>{p.score}</b></strong>
      <span>{p.moves} {p.moves === 1 ? "move" : "moves"} · {p.corrections} {p.corrections === 1 ? "correction" : "corrections"}</span>
      <small>{p.elapsed != null ? <><Check size={14}/>Solved in {finishTime(p.elapsed)}</> :
        room.phase === "finished" ? "Unfinished" : "Playing"}</small>
    </div>)}
  </div>;
}

function Exit({ send, disabled, playing }) {
  const [confirm, setConfirm] = useState(false);
  const leave = () => send({ type: "leave" });
  return <div className="online-exit">{playing && confirm ? <>
    <small>Forfeiting gives your opponent the win.</small>
    <button className="pl-btn" disabled={disabled} onClick={() => setConfirm(false)}>Keep playing</button>
    <button className="pl-btn" disabled={disabled} onClick={leave}>Forfeit</button>
  </> : <button className="pl-btn pl-quiet" disabled={disabled} onClick={() => playing ? setConfirm(true) : leave()}>
    <Flag size={15}/>{playing ? "Leave match" : "Leave room"}</button>}</div>;
}

// Timer ticks should not disturb a drag or refresh the 3D scene.
const GameBoard = memo(function GameBoard({ room, mission, board, send, disabled }) {
  const [selection, setSelection] = useState({});
  const { actions, turn, me } = room;
  const state = useMemo(() => actions.reduce((prev, action) => applyMove(mission, prev, action).state, mission.initial), [mission, actions]);
  const selected = selection.turn === turn ? selection.index : null;
  const complete = me.elapsed != null;
  const move = (type, action) => {
    setSelection({});
    send({ type, turn, action });
  };
  return <LabMissionStage {...board} m={mission} state={state} complete={complete} busy={disabled}
    selected={selected} select={(index, error) => setSelection({ index, error, turn })}
    moves={actions.length} undo={() => move("undo")} reset={() => move("reset")} act={action => move("move", action)}
    message={selected != null ? "Select the destination for " + state.values[selected] + "." : room.message}
    error={selection.turn === turn ? selection.error : room.error}>
    {complete && <div className="mission-controls"><strong><Check size={16}/>Board solved</strong>Waiting for your opponent…</div>}
  </LabMissionStage>;
});

export default function LabOnline({ profile, subject, board, setRoomTopic }) {
  const { room, recent, now, send, problem, busy, disconnected, loaded, accessDenied } = useLabDuel(profile, setRoomTopic);
  const id = room?.subject || subject;
  const seed = room?.seed;
  const m = useMemo(() => makeMission(id, seed || 1, true), [id, seed]);
  const disabled = !loaded || busy || disconnected || accessDenied;
  const waiting = room?.phase === "waiting";
  const ready = room?.phase === "ready";
  const ended = room?.phase === "finished";
  const playing = room?.phase === "playing";
  const seconds = playing && Math.max(0, Math.ceil((room.start - now) / 1000));
  const timeLeft = room && room.deadline - now;
  const title = !room ? "Online duel" : ended ? outcomes[room.outcome] : waiting ?
    room.quick ? "Quick match" : "Invite a classmate" : ready ? "Ready to play?" : m.game;
  const description = !room ? "Pick a topic above and compete on the same puzzle from two devices." :
    ended ? reasons[room.reason] || (room.outcome === "draw" ? "Equal scores and finish times less than a second apart." :
      room.me.score === room.opponent.score ? "Equal scores. The faster finish broke the tie." : "Both boards solved. The lower score wins.") :
    waiting ? room.quick ? "Looking for another student who chose " + m.title + "." : "Your board unlocks when both players are ready." :
    m.task;
  if (!profile) return <div className="pl-loading"><Globe2 size={20}/>Sign in and select an academic profile to play online.</div>;
  return <div className="pl-content mission-layout online-layout" data-live={!!seed}>
    {!room ? <LabMissionStage {...board} m={m} state={m.initial} message="Preview board · Select a part to inspect it. Matches use a fresh puzzle.">
      <div className="mission-controls online-preview"><Swords size={17}/>{m.task}</div>
    </LabMissionStage> : seed ? <GameBoard key={room.code} room={room} mission={m} board={board} send={send}
      disabled={disabled || timeLeft <= 0}/> : <Arena room={room} seconds={seconds}/>}
    <aside className="mission-panel">
      <header className="mission-info">
        <div className="mission-type"><Globe2 size={16}/>{m.title} · 1 vs 1
          {!ended && <span><Clock3 size={13}/>{room ? playing && !seed ? "Starting" : clock(timeLeft) : "5 min"}</span>}</div>
        <h3>{title}</h3><p>{description}</p>
        {(problem || disconnected) && <div className="online-notice" role="alert">
          {disconnected ? "Connection lost. Reconnecting…" : problem}
          <button className="pl-btn" disabled={busy} onClick={() => send(null, !room || ended)}><RefreshCw size={14}/>Retry</button>
        </div>}
      </header>
      {!room && (!loaded && !problem && !disconnected ? <div className="online-notice" role="status">Checking for an active match…</div> :
        <Join {...{ subject, send, disabled }}/>)}
      {room && <section className="online-actions">
        {waiting && (room.quick ? <strong><Radio size={17}/>Searching for a player…</strong> : <Invite code={room.code}/>)}
        {ready && <button className="pl-btn pl-run" disabled={disabled || room.me.ready}
          onClick={() => send({ type: "ready" })}><Check size={17}/>{room.me.ready ? "Waiting for opponent" : "I’m ready"}</button>}
        {((ended && room.opponent) || seed) && <Scores room={room}/>}
        {ended ? <button className="pl-btn pl-run" disabled={busy} onClick={() => send(null, true)}><ArrowLeft size={17}/>Back to lobby</button> :
          playing && !seed ? <strong role="status">{seconds ? "Starting in " + seconds + "…" : "Opening your board…"}</strong> :
          room.me.elapsed == null ? <Exit playing={playing} send={send} disabled={disabled}/> :
          <strong><Check size={16}/>Your score is locked in</strong>}
      </section>}
      <section className="online-rules">
        <strong><Trophy size={15}/>How to win</strong>
        <p>Finish with the lowest score. Moves and mistakes cost one point each. Undo and reset keep the cost of earlier moves.</p>
        <small>If scores tie, the faster finish wins. Less than a second apart counts as a draw. Each player gets 100 turns.</small>
      </section>
      {!room && <ResultsHistory recent={recent}/>}
      {room && !ended && <small>Return to Online to resume. The timer keeps running while you’re away.</small>}
    </aside>
  </div>;
}
