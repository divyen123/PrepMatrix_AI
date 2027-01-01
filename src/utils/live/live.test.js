import assert from "node:assert/strict";
import test from "node:test";
import { engineFor, levelFor, liveLevels } from "./index.js";
import { bestFrom, playBack, review, runBot } from "./liveRules.js";
import { createLiveGame } from "./liveGame.js";

const subjects = ["stack", "queue", "linked", "sorting", "networks", "search", "cpu"];
const every = (run, seeds = [0, 1, 2]) => subjects.forEach(id => [0, 1, 2].forEach(index => seeds.forEach(seed => run(engineFor(id, index), levelFor(id, index, seed), id + " " + index + " seed " + seed))));
const freeze = value => { if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(freeze); } return value; };

test("every level can be won and careless play loses something", () => {
  every((engine, level, name) => {
    const goals = engine.goals(level, level.best.result, 0);
    assert.equal(goals.length, 3);
    assert.ok(goals.every(goal => goal[1]), name + " best run earns three stars");
    assert.ok(level.rivals.some(rival => engine.goals(level, rival.result, 0).filter(goal => goal[1]).length < 3), name);
    assert.equal(engine.goals(level, null, 0).filter(goal => goal[1]).length, 0, name + " has no stars before it ends");
  }, [0, 1, 2, 3, 4, 5]);
});

test("all listed boss boards stay fair", () => {
  for (const id of subjects) {
    const { boards } = liveLevels(id)[2];
    assert.equal(new Set(boards).size, 12);
    boards.forEach((_, seed) => assert.ok(engineFor(id, 2).fair(levelFor(id, 2, seed), levelFor(id, 2, seed).rivals), id + " board " + seed));
  }
});

test("positions are never changed in place and replays are exact", () => {
  every((engine, level, name) => {
    for (const rival of level.rivals) {
      const run = playBack(engine, level, rival.log, rival.ticks);
      assert.deepEqual(engine.result(level, run.now), rival.result, name + " " + rival.key);
      assert.equal(run.states.length, rival.ticks + 1);
      assert.equal(run.acted.length, rival.ticks);
    }
    let state = freeze(engine.start(level));
    for (const [at, action] of level.best.log.slice(0, 12)) {
      while (state.clock < at) state = freeze(engine.tick(level, state).state);
      state = freeze(engine.act(level, state, action).state);
    }
    freeze(engine.tick(level, state));
  }, [0]);
});

test("doing nothing earns no stars", () => {
  every((engine, level, name) => {
    if (engine.blocked?.(level, engine.start(level))) return;
    let state = engine.start(level);
    while (!engine.done(level, state) && state.clock < 200) state = engine.tick(level, state).state;
    assert.equal(engine.goals(level, engine.result(level, state), 0).filter(goal => goal[1]).length, 0, name);
  }, [0]);
});

test("a costly call names a better move, and following it reaches the promised result", () => {
  let found = 0;
  every((engine, level, name) => {
    const worst = level.rivals.at(-1), run = playBack(engine, level, worst.log, worst.ticks), calls = review(engine, level, { ...run, log: worst.log });
    assert.ok(calls.length, name + " explains the worst run");
    for (const call of calls) {
      found++;
      assert.ok(engine.better(call.after, call.before) > 0, name);
      assert.deepEqual(bestFrom(engine, level, run.states[call.at]).result, call.before, name);
      const state = run.states[call.at];
      for (const action of [...call.mine, ...call.should]) assert.equal(typeof engine.phrase(level, state, action), "string");
      assert.match(engine.cost(call.before, call.after), /^That .+\.$/);
      assert.doesNotMatch(engine.cost(call.before, call.after), /NaN|undefined|-\d/);
    }
  }, [0, 1]);
  assert.ok(found > 100);
});

test("every view of a run has complete text", () => {
  every((engine, level, name) => {
    for (const rival of [level.best, level.rivals.at(-1)]) {
      const run = playBack(engine, level, rival.log, rival.ticks);
      for (const t of [0, 1, rival.ticks >> 1, rival.ticks]) {
        const state = run.states[t], parts = [engine.stats(level, state), engine.marks(level, state, true), engine.panel(level, state, null), engine.cells(level, rival.result), engine.summary(level, rival.result)];
        const text = JSON.stringify(parts, (key, value) => typeof value === "number" && !Number.isFinite(value) ? "NaN" : value);
        assert.doesNotMatch(text, /undefined|NaN|\[object/, name + " at " + t);
      }
      for (const lane of engine.lanes(level, run)) assert.equal(lane.cells.length, rival.ticks, name);
      assert.equal(engine.cells(level, rival.result).length, engine.columns.length);
    }
  }, [0]);
});

// Every button in the panel has to be a legal move, since it is the only way to
// play without the 3D board.
test("enabled panel controls are always accepted", () => {
  every((engine, level, name) => {
    const run = playBack(engine, level, level.best.log, level.best.ticks);
    for (let t = 0; t < level.best.ticks; t += 2) {
      const state = run.states[t];
      for (const section of engine.panel(level, state, null)) {
        const controls = [...(section.rows ?? []).flatMap(row => row.actions ?? []), ...(section.buttons ?? []), ...(section.cards ?? []).filter(card => !card.pressed), ...(section.grid ?? []).filter(item => !item.disabled)];
        for (const control of controls) if (!control.disabled) assert.equal(engine.act(level, state, control.action).error, undefined, name + " at " + t + ": " + (control.aria ?? control.label));
      }
    }
  }, [0, 1]);
});

test("the clock plays a saved run, reports it and retries from a costly call", () => {
  for (const id of subjects) {
    const engine = engineFor(id, 1), level = levelFor(id, 1, 0), poor = level.rivals.at(-1);
    const game = createLiveGame(engine, level, { log: poor.log, ticks: poor.ticks });
    assert.equal(game.mode, "report", id);
    assert.deepEqual(game.result, poor.result);
    const at = game.calls[0].at;
    game.play(true);
    for (let i = 0; i < 4000 && game.playing; i++) game.advance(.05);
    assert.equal(game.time, at, id + " stops at the first costly call");
    assert.equal(game.view().ghostName, game.calls[0].bot);
    game.rewind(at);
    assert.equal(game.mode, "live");
    assert.equal(game.state.clock, at);
    assert.equal(game.rewinds, 1);
    for (let i = 0; i < 400 && game.mode === "live"; i++) {
      const next = bestFrom(engine, level, game.state);
      for (const [when, action] of next.log) if (when === game.state.clock) assert.ok(game.act(action), game.message);
      const before = game.state.clock;
      game.setAutoPause(false);
      game.play(true);
      for (let k = 0; k < 200 && game.mode === "live" && game.state.clock === before; k++) game.advance(engine.pace / 20);
      if (game.mode === "live") game.play(false);
    }
    assert.ok(engine.better(game.result, game.calls[0]?.before ?? game.result) >= 0);
    assert.ok(engine.better(game.result, poor.result) < 0, id + " retry improves the run");
    assert.ok(!engine.goals(level, game.result, game.rewinds)[2][1], "a retry cannot earn the last star");
  }
});

test("an illegal or damaged saved run is refused", () => {
  for (const id of subjects) assert.throws(() => createLiveGame(engineFor(id, 0), levelFor(id, 0, 0), { log: [[0, { type: "nonsense", lane: 9, counter: 9, job: 99, core: 7, method: "x", i: -4, from: 77, to: 78, rate: 99 }]], ticks: 1 }), id);
});

test("signature failures happen for the reasons the games teach", () => {
  const ops = (id, index, actions) => { const engine = engineFor(id, index), level = levelFor(id, index, 0); let s = engine.start(level); const notes = [];
    for (const action of actions(level, s)) { if (action) s = engine.act(level, s, action).state; const next = engine.tick(level, s); s = next.state; notes.push(...next.notes.map(note => note[0])); } return { s, notes, level, engine }; };
  const cut = ops("linked", 0, () => [{ type: "link", from: 2, to: null }, null]);
  assert.equal(cut.s.lost, 3);
  assert.match(cut.notes.join(" "), /C, D, E rolled away/);
  const safe = ops("linked", 0, () => [{ type: "hold", car: 3 }, { type: "link", from: 2, to: null }, null, null]);
  assert.equal(safe.s.lost, 0, "the crane keeps the rest of the train attached");
  const tower = ops("stack", 1, (level, s) => { const order = s.towers.map((t, i) => [t.length, i]).sort((a, b) => b[0] - a[0]); return [order[0][0] === 4 ? { type: "move", from: order[1][1], to: order[0][1] } : null]; });
  assert.match(tower.notes.join(" "), /toppled/);
  assert.ok(tower.s.busy > 0);
  const storm = ops("networks", 0, () => Array.from({ length: 9 }, (_, i) => i ? null : { type: "rate", rate: 6 }));
  assert.ok(storm.s.burst > 0);
  const jam = ops("queue", 1, () => Array(20).fill(null));
  assert.ok(jam.s.spills > 0);
  const level = levelFor("sorting", 2, 0), engine = engineFor("sorting", 2);
  assert.ok(runBot(engine, level, "median").result.rejected > 0, "an unstable sort breaks the order of equal items");
  assert.equal(runBot(engine, level, "merge").result.rejected, 0);
});

test("the clock always stops by itself, even when nobody plays", () => {
  for (const id of subjects) for (const index of [0, 1, 2]) {
    const engine = engineFor(id, index), level = levelFor(id, index, 0), game = createLiveGame(engine, level, { autoPause: false });
    game.play(true);
    for (let i = 0; i < 3000 && game.playing; i++) game.advance(.25);
    assert.ok(!game.playing && game.state.clock < 200, id + " " + index + " stopped at " + game.state.clock);
    if (game.mode === "live") { assert.ok(game.blocked, id + " says what it is waiting for"); game.play(true); assert.ok(!game.playing); assert.equal(game.message, game.blocked); }
  }
});
