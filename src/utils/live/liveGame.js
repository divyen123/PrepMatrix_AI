import { playBack, review } from "./liveRules.js";

// The clock, pending decisions, replay position and retries for one run. React
// redraws on change. The 3D scene reads view() on every frame.
export function createLiveGame(engine, level, { log = [], ticks = 0, rewinds = 0, autoPause = level.autoPause, reduced = false, onChange, onEvent } = {}) {
  let run = playBack(engine, level, log, ticks), rival = level.best, rivalRun = playBack(engine, level, rival.log, rival.ticks);
  let history = log.slice(), now = run.now, frac = 0, slow = false, hurry = false, held = 0, focus = null, warned = new Set();
  let T = 0, nextStop = 0, shown = -1;
  let mode = "live", playing = false, speed = 1, selected = null, message = "", tone = "", calls = [], call = -1, result = null;
  const say = (text, kind = "") => { message = text; tone = kind; };
  const changed = () => onChange?.();
  const length = () => Math.max(run.acted.length, rival.ticks);
  const pick = (source, t) => source.acted[Math.floor(t)] ?? source.states.at(-1);

  function settle() {
    if (!engine.done(level, now)) return false;
    playing = false;
    mode = "report";
    result = engine.result(level, now);
    calls = review(engine, level, { ...run, log: history });
    call = calls.length ? 0 : -1;
    T = length();
    focus = selected = null;
    const gap = engine.better(result, level.best.result);
    say(gap < 0 ? "Finished. You beat every strategy." : gap === 0 ? "Finished. You matched the best strategy." : "Finished.", gap <= 0 ? "good" : "");
    return true;
  }
  function commit() {
    run.acted.push(now);
    const next = engine.tick(level, now);
    now = next.state;
    run.states.push(now);
    focus = null;
    slow = false;
    for (const event of next.events ?? []) onEvent?.(event);
    const notes = next.notes ?? [], bad = notes.find(note => note[1] === "bad"), warn = notes.find(note => note[1] === "warn");
    // Keep a failure or a last warning on screen ahead of routine news.
    if (bad) { say(...bad); held = now.clock + 3 * Math.max(1, Math.round(.5 / engine.pace)); }
    else if (warn) say(...warn);
    else if (notes.length && now.clock >= held) say(...notes.at(-1));
    else if (game.blocked) say(game.blocked, "warn");
    if (selected != null && engine.valid && !engine.valid(level, now, selected)) selected = null;
    if (settle()) return true;
    let stop = Boolean(next.stop);
    if (next.focus != null && !warned.has(next.focus)) { warned.add(next.focus); focus = next.focus; slow = true; stop = true; }
    return stop;
  }

  const game = {
    engine, level,
    get mode() { return mode; }, get playing() { return playing; }, get speed() { return speed; }, get autoPause() { return autoPause; },
    get selected() { return selected; }, get message() { return message; }, get tone() { return tone; }, get rewinds() { return rewinds; },
    get calls() { return calls; }, get call() { return call; }, get result() { return result; }, get rival() { return rival; }, get rivalRun() { return rivalRun; },
    get run() { return run; }, get log() { return history; }, get ticks() { return run.acted.length; }, get length() { return length(); }, get final() { return now; },
    get state() { return mode === "live" ? now : pick(run, T); }, get time() { return mode === "live" ? now.clock + frac : T; },
    get blocked() { return mode === "live" ? engine.blocked?.(level, now) ?? "" : ""; },
    get stopped() { return mode === "replay" && !playing ? calls.find(item => item.at === T) ?? null : null; },
    setSpeed(value) { speed = value; changed(); },
    setAutoPause(value) { autoPause = value; changed(); },
    play(on = !playing) {
      if (mode === "live") {
        const reason = on && game.blocked;
        if (reason) { say(reason, "warn"); return changed(); }
        playing = on;
      } else {
        if (on && (mode === "report" || T >= length())) { T = 0; shown = -1; }
        if (on) nextStop = calls.findIndex((item, i) => i !== shown && item.at >= T - .001);
        mode = "replay";
        playing = on;
      }
      hurry = false;
      changed();
    },
    // Run on to the next moment that needs a decision.
    next() {
      if (mode !== "live") return;
      if (game.blocked) { say(game.blocked, "warn"); return changed(); }
      if (reduced) { for (let i = 0; i < 900 && !commit() && !game.blocked; i++); frac = 0; } else { hurry = true; playing = true; }
      changed();
    },
    select(id) { selected = selected === id ? null : id; changed(); },
    act(action) {
      if (mode !== "live") return false;
      const next = engine.act(level, now, action);
      if (next.error) { say(next.error, "bad"); onEvent?.({ type: "refuse", action }); changed(); return false; }
      history.push([now.clock, action]);
      now = next.state;
      selected = null;
      focus = null; slow = false;
      if (next.message) say(next.message, next.tone);
      if (next.event) onEvent?.(next.event);
      changed();
      return true;
    },
    // A tap selects a part or completes a move that an earlier tap began.
    tap(id) {
      if (mode !== "live") return;
      const move = engine.gesture(level, now, selected, id);
      if (move?.action) game.act(move.action);
      else if (move?.error) { say(move.error, "bad"); onEvent?.({ type: "refuse", id }); changed(); }
      else if (move?.select !== undefined) { selected = selected === move.select ? null : move.select; changed(); }
    },
    drop(from, to) {
      if (mode !== "live") return;
      const move = engine.gesture(level, now, from, to);
      if (move?.action) game.act(move.action);
      else { if (move?.error) say(move.error, "bad"); onEvent?.({ type: "refuse", id: from }); changed(); }
    },
    advance(dt) {
      if (!playing) return;
      if (mode === "replay") {
        const was = T;
        T = Math.min(length(), T + dt * 2.2 * speed / engine.pace);
        const item = calls[nextStop];
        if (item && was <= item.at && T >= item.at) { T = item.at; call = shown = nextStop++; playing = false; }
        else if (T >= length()) playing = false;
        if (!playing || Math.floor(was) !== Math.floor(T)) changed();
        return;
      }
      frac += dt / engine.pace * speed * (hurry ? 5 : slow ? .4 : 1);
      let moved = false;
      while (frac >= 1 && playing) {
        frac -= 1;
        moved = true;
        if ((commit() && (autoPause || hurry)) || game.blocked) { playing = false; hurry = false; frac = 0; }
      }
      if (moved) changed();
    },
    seek(t) { T = Math.max(0, Math.min(length(), t)); mode = "replay"; playing = false; changed(); },
    openCall(i) { call = shown = i; game.seek(calls[i].at); },
    report() { mode = "report"; playing = false; T = length(); changed(); },
    setRival(row) { rival = row; rivalRun = playBack(engine, level, row.log, row.ticks); changed(); },
    // Keep everything before this tick and play on from there.
    rewind(t) {
      history = history.filter(([at]) => at < t);
      run = { states: run.states.slice(0, t + 1), acted: run.acted.slice(0, t) };
      now = run.states.at(-1);
      frac = 0; held = 0; slow = hurry = playing = false; focus = selected = result = null; warned = new Set();
      mode = "live"; calls = []; call = -1; rewinds++;
      say("Back at " + t + " " + engine.unit + ". Make a different call.");
      changed();
    },
    view() {
      const live = mode === "live", stop = game.stopped, state = game.state;
      let ghost = null, ghostName = rival.name;
      if (mode === "replay") {
        if (stop) {
          ghostName = stop.bot;
          ghost = stop.steps.reduce((s, action) => engine.act(level, s, action).state ?? s, run.states[stop.at]);
        } else ghost = pick(rivalRun, T);
      }
      return { level, state, frac: live ? frac : Math.floor(T) < run.acted.length ? T % 1 : 0, flowing: playing, pace: hurry ? 3 : slow ? .4 : 1,
        selected, focus, ghost, ghostName, live, over: mode === "report", result };
    },
  };
  if (!settle()) say(ticks || history.length ? "Your run was saved at " + now.clock + " " + engine.unit + "." : level.intro);
  return game;
}
