// Shared rules for every live game. An engine supplies deal, start, act, tick,
// done, result and better, plus bots that can carry on from any position.
// A run is only a list of [clock, action], so it can be replayed exactly.
export function randomizer(seed) {
  let n = seed >>> 0;
  return limit => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return Math.floor(n / 4294967296 * limit);
  };
}
export function shuffled(items, random) {
  const list = items.slice();
  for (let i = list.length - 1; i > 0; i--) { const j = random(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

export function runBot(engine, level, key, from = engine.start(level), limit = 900) {
  const bot = engine.bots[key], log = [];
  let state = from;
  for (let i = 0; i < limit && !engine.done(level, state); i++) {
    for (const action of bot.decide(level, state)) {
      const next = engine.act(level, state, action);
      if (next.error) throw new Error(engine.id + " " + key + ": " + next.error);
      log.push([state.clock, action]);
      state = next.state;
    }
    state = engine.tick(level, state).state;
  }
  return { key, name: bot.name, title: bot.title, log, ticks: state.clock, result: engine.result(level, state) };
}
export const boardNumber = (index, seed, attempt) => seed * 7919 + index * 104729 + attempt * 31337 + 11;
const botKeys = (engine, level) => Object.keys(engine.bots).filter(key => !engine.bots[key].levels || engine.bots[key].levels.includes(level.index));
export const bestFrom = (engine, level, state) =>
  botKeys(engine, level).map(key => runBot(engine, level, key, state)).sort((a, b) => engine.better(a.result, b.result))[0];

// Deal boards until one is winnable and separates good decisions from poor ones.
// Bosses are rare enough that their good boards are listed instead.
export function makeLevel(engine, index, seed = 0) {
  const { boards } = engine.levels[index];
  for (let attempt = 0; attempt < (boards ? 1 : 4000); attempt++) {
    const dealt = engine.deal(index, randomizer(boards ? boards[seed % boards.length] : boardNumber(index, seed, attempt)));
    if (!dealt) continue;
    const level = { ...engine.levels[index], ...dealt, index, seed };
    const rivals = botKeys(engine, level).map(key => runBot(engine, level, key)).sort((a, b) => engine.better(a.result, b.result));
    if (engine.fair(level, rivals)) return { ...level, rivals, best: rivals[0] };
  }
  throw new Error("No fair " + engine.id + " level for seed " + seed);
}

// states[t] is the position when a tick opens. acted[t] includes the decisions
// made during it, which is what the player saw happen.
export function playBack(engine, level, log, ticks) {
  const states = [engine.start(level)], acted = [];
  let i = 0;
  for (let t = 0; t < ticks; t++) {
    let state = states[t];
    for (; i < log.length && log[i][0] === t; i++) {
      const next = engine.act(level, state, log[i][1]);
      if (next.error) throw new Error(next.error);
      state = next.state;
    }
    acted.push(state);
    states.push(engine.tick(level, state).state);
  }
  let now = states.at(-1);
  for (; i < log.length; i++) {
    const next = engine.act(level, now, log[i][1]);
    if (next.error || log[i][0] !== ticks) throw new Error(next.error || "This run does not fit the level.");
    now = next.state;
  }
  return { states, acted, now };
}

// Compare the best result still reachable before and after every tick. When it
// gets worse, that tick holds a costly call and the bot's move is the better one.
export function review(engine, level, { states, acted, log }) {
  const calls = [];
  let before = bestFrom(engine, level, states[0]);
  for (let t = 0; t + 1 < states.length; t++) {
    // Some games run a queued plan, so the step that ran can be older than the tick.
    const chosen = log.filter(([at]) => at === t).map(([, action]) => action);
    const mine = engine.made ? engine.made(level, acted[t]) : chosen;
    if (!chosen.length && engine.quiet?.(level, states[t])) continue;
    const after = bestFrom(engine, level, states[t + 1]);
    if (engine.better(after.result, before.result) > 0) {
      const steps = before.log.filter(([at]) => at === t).map(([, action]) => action), should = steps.filter(action => action.type !== "clear"), last = calls.at(-1);
      if (last && !mine.length && !last.mine.length && last.end === t) { last.end = t + 1; last.after = after.result; }
      else calls.push({ at: t, end: t + 1, before: before.result, after: after.result, mine, should, steps, bot: before.name });
    }
    before = after;
  }
  return calls;
}

export const plural = (n, word, many = word + "s") => n + " " + (n === 1 ? word : many);
