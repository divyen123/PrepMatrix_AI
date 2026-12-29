import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { arcadeLevels, ARCADE_GROUPS } from "./labProgress.js";
import { boardState, newRound, showHint, takeTurn, undoTurn } from "./arcadeRounds.js";
import { osGames } from "./arcadeOperatingSystems.js";
import { dbGames } from "./arcadeDatabases.js";
import { range, simulation, total } from "./arcadeSimulation.js";
import { arcadeProgram } from "./arcadePrograms.js";
import { readCodeTrace, traceProgram } from "./labCodeTrace.js";

const games = { ...osGames, ...dbGames };
const frames = e => range(e.view(0).tasks.length).map(i => e.view(i));
const end = e => e.view(e.view(0).tasks.length);

test("the two subjects and their three independent ratings are registered", () => {
  assert.deepEqual(Object.keys(osGames), ARCADE_GROUPS.os);
  assert.deepEqual(Object.keys(dbGames), ARCADE_GROUPS.dbms);
  for (const id of Object.keys(games)) assert.deepEqual(arcadeLevels(id), ["standard", "advanced", "expert"]);
});

for (const [id, game] of Object.entries(games)) {
  test(id + " has solvable boards with stable replay and explained alternatives at each difficulty", () => {
    for (const level of arcadeLevels(id)) {
      assert.notDeepEqual(simulation(game,0,level).inputs, simulation(game,1,level).inputs);
      for (const seed of range(24)) {
        const engine = simulation(game, seed, level);
        const initial = boardState(engine, newRound(seed));
        assert.ok(initial.tasks.length >= 4 && initial.tasks.length < 24);
        let round = newRound(seed);
        for (const view of frames(engine)) {
          assert.equal(view.index, round.history.length);
          assert.equal(view.scene != null, true);
          assert.ok(view.prompt && view.detail && view.hint && view.message);
          const labels = view.options.map(option => option.label);
          assert.equal(new Set(labels).size, labels.length);
          assert.ok(labels.includes(view.answer));
          for (const key of labels.filter(label => label !== view.answer)) {
            const wrong = takeTurn(engine, round, key);
            assert.ok(wrong.error.message);
            assert.equal(wrong.history, round.history);
          }
          round = takeTurn(engine, round, view.answer);
        }
        assert.equal(round.stars, 3);
        assert.equal(boardState(engine,round).complete, true);
        assert.deepEqual(boardState(engine,round,0), initial);
        const replay = simulation(game,seed,level);
        assert.deepEqual(boardState(replay,round,2),boardState(engine,round,2));
        const hint = showHint(newRound(seed));
        assert.deepEqual(boardState(engine,undoTurn(takeTurn(engine,hint,initial.answer))), initial);
      }
    }
  });

  test(id + " visualizer program independently reproduces the gameplay without a clipped trace", () => {
    for (const level of arcadeLevels(id)) {
      for (const seed of [0,1,7,41]) {
        const e = simulation(game,seed,level);
        const sample = arcadeProgram(id, game.name, level, seed, e.inputs);
        assert.ok(sample.python && sample.lesson && sample.experiment);
        let stdout = "";
        // Only the locally authored sample runs in this test context.
        vm.runInNewContext(traceProgram(sample.javascript, "javascript"), {
          console: { log(value) { stdout += value + "\n"; } },
        }, { timeout: 3000 });
        const trace = readCodeTrace({ status: "success", stdout }, "javascript");
        assert.equal(trace.truncated, false, sample.key);
        assert.ok(trace.frames.some(frame => frame.variables[sample.focus] != null));
        const answers = frames(e).map(v => v.answer);
        const out = trace.output.trim().split("\n");
        const final = end(e);
        switch (id) {
          case "dispatch":
          case "allocation":
            assert.deepEqual(out, answers.filter(s => Number.isNaN(+s)));
            break;
          case "translation":
            assert.deepEqual(out, final.strip.values.map(String));
            break;
          case "joins": {
            const pairs = final.strip.values.map(pair => {
              const [name, order] = pair.split("·");
              return (final.scene.customers.indexOf(name)+1) + "-" + order;
            });
            assert.deepEqual(out, [...pairs,String(pairs.length)]);
            break;
          }
          case "groups":
            assert.deepEqual(out, final.scene.passed.map(i => final.scene.teams[i]));
            break;
          case "indexScan":
            assert.deepEqual(out.map(Number), final.strip.values);
            break;
          case "recovery":
            assert.deepEqual(out.map(Number), final.scene.disk);
            break;
          case "closure":
            assert.deepEqual(out, final.strip.values.map(s => s.split(" ")[1]));
            break;
          default:
            assert.deepEqual(out, answers);
        }
      }
    }
  });
}

test("Expert scheduling preempts, page hits reuse a frame, and memory stays conserved", () => {
  const cpu = end(simulation(osGames.dispatch, 0, "expert")).scene;
  assert.ok(cpu.segments.length > cpu.jobs.length);
  assert.equal(cpu.clock, total(cpu.jobs.map(row => row[1])));
  for (const [i,[arrival,burst]] of cpu.jobs.entries()) {
    const slices = cpu.segments.filter(s => s.i === i);
    assert.ok(slices[0].start >= arrival);
    assert.equal(total(slices.map(s => s.end - s.start)), burst);
  }
  const { requests, history } = end(simulation(osGames.paging,0,"expert")).scene;
  history.forEach(({ hit, values, i },j) => {
    assert.equal(hit, !!history[j-1]?.values.includes(requests[j]));
    assert.equal(values[i], requests[j]);
  });
  const { pools,free,placed } = end(simulation(osGames.allocation,0,"expert")).scene;
  assert.equal(total(pools),total(free)+total(placed.map(x => x.size)));
  assert.ok(free.every(n => n >= 0));
});

test("safety audits include both safe and unsafe boards, and page faults differ from denied writes", () => {
  const unsafe = simulation(osGames.banker,0,"expert");
  const safe = simulation(osGames.banker,1,"expert");
  assert.equal(frames(unsafe).at(-1).answer, "Unsafe");
  assert.equal(end(unsafe).scene.sequence.length, 4);
  assert.equal(end(safe).scene.sequence.length,6);
  const results = end(simulation(osGames.translation,0,"expert")).strip.values;
  assert.ok(results.includes("Read only") && results.includes("Page fault"));
});

test("Expert database boards cover duplicates, missing rows, cycles and reverse rollbacks", () => {
  const rows = end(simulation(dbGames.joins,0,"expert")).strip.values;
  assert.equal(rows.length,8);
  assert.equal(rows.filter(s => s.endsWith("NULL")).length,2);
  const locks = simulation(dbGames.locks,0,"expert");
  const deadlock = frames(locks).find(view => view.answer === "Abort");
  assert.equal(Object.keys(deadlock.scene.waiting).length,2);
  assert.deepEqual(end(locks).scene.owners, {});
  assert.deepEqual(end(locks).scene.waiting, {});
  const chain = simulation(dbGames.locks,1,"expert");
  assert.ok(frames(chain).some(v => Object.keys(v.scene.waiting).length === 2));
  assert.deepEqual(Object.values(end(chain).scene.finished), Array(3).fill("Committed"));
  const log = simulation(dbGames.recovery,0,"expert");
  const { writes,committed } = log.inputs;
  assert.deepEqual(end(log).scene.disk, [1,2,3].map(t => {
    const changes = writes.filter(row => row[0] === t);
    return committed.includes(t) ? changes.at(-1)[2] : changes[0][1];
  }));
});
