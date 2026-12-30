import assert from "node:assert/strict";
import test from "node:test";
import { assignments, boardSizes, defaultBoardSize, laneItems, shipLane } from "./labAssignments.js";
import { guidedTurn } from "./labGuidance.js";
import { missionInputs, readMissionRun } from "./labMissionCode.js";
import { applyMove, boardFrame, makeMission, solved, SUBJECTS, traversal } from "./labMissions.js";
import { labScenarios, stageQuestion } from "./labScenarios.js";
import { linkId, routingFrames } from "./routingLab.js";

function play(m, checkMove = () => {}) {
  let state = m.initial;
  const history = [];
  for (const action of m.solution) {
    const result = applyMove(m, state, action);
    assert.ok(result.state, result.error);
    checkMove(state, action, result.state);
    history.push({ ...result, action });
    state = result.state;
  }
  assert.ok(solved(m, state));
  return history;
}

test("all topics have solvable missions with consistent guidance, results and board identities", () => {
  for (const id of Object.keys(SUBJECTS)) {
    assert.equal(assignments[id].length, 6);
    for (const variant of assignments[id].keys()) {
      for (const hard of [false, true]) {
        const defaultSize = defaultBoardSize(id, variant, hard);
        if (variant) assert.ok(defaultSize > defaultBoardSize(id, variant - 1, hard));
        for (const size of [8, undefined, boardSizes[id][2]]) {
          const m = makeMission(id, 21451, hard, { variant, size });
          const original = structuredClone(m.initial);
          assert.equal(m.size, size ?? defaultSize);
          assert.ok(!solved(m, m.initial));
          const history = play(m, (before, [command], after) => {
            const cue = guidedTurn(m, before);
            assert.equal(cue.command, command);
            assert.notEqual(cue.answer, cue.other);
            const frame = boardFrame(m, after);
            assert.equal(new Set(frame.ids).size, frame.values.length);
          });
          assert.equal(history.length, m.budget);
          assert.deepEqual(m.initial, original);
          assert.ok(Number.isInteger(stageQuestion(m, history).answer));
        }
      }
    }
  }
});

test("shipments use the top crate and correct dock, standby preserves FIFO and rolling arrivals join the serving belt", () => {
  const stack = makeMission("stack", 7, true, { variant: 2 });
  assert.ok(applyMove(stack, stack.initial, ["ship", 2]).error);
  play(stack, (before, [op, lane], after) => {
    const top = laneItems(before, lane).at(-1);
    if (op === "transfer") assert.equal(laneItems(after, 1 - lane).at(-1), top);
    else {
      assert.equal(shipLane(stack, top), lane);
      assert.equal(after.output.at(-1), top);
    }
  });
  for (const variant of [1, 2]) {
    const queue = makeMission("queue", 27, true, { variant });
    play(queue, (before, [op, lane], after) => {
      if (op === "divert") assert.deepEqual(laneItems(after, 1), [...laneItems(before, 1), before.values[0]]);
      if (op === "serve") {
        assert.equal(after.output.at(-1), laneItems(before, lane)[0]);
        if (before.arrivals.length) assert.equal(laneItems(after, lane).at(-1), before.arrivals[0]);
      }
    });
  }
});

test("circular service returns to the head after one complete lap and the repaired line terminates", () => {
  for (const variant of [0, 1, 2]) {
    const m = makeMission("linked", 11, true, { variant, size: 24 });
    const last = play(m).at(-1).state;
    const walk = traversal(last);
    assert.equal(walk.repeat, variant === 1 ? null : 0);
    assert.deepEqual(walk.path, m.goal);
    const wrong = last.next.slice();
    wrong[walk.visited.at(-1)] = 1;
    assert.equal(solved(m, { ...last, next: wrong }), false);
  }
});

test("search verifies each narrowing decision, handles missing keys and distinguishes duplicate boundaries", () => {
  for (const variant of [0, 1, 2]) {
    const m = makeMission("search", 4, true, { variant, size: 64 });
    assert.ok(applyMove(m, m.initial, ["probe", 32]).error);
    const last = play(m, (before, [op]) => {
      if (op !== "probe") assert.ok(applyMove(m, before, [op === "right" ? "left" : "right"]).error);
    }).at(-1).state;
    assert.ok(last.results.includes(null));
    assert.deepEqual(last.results, m.goal.map(key => {
      const i = variant === 2 ? last.values.lastIndexOf(key) : last.values.indexOf(key);
      return i < 0 ? null : i;
    }));
  }
});

test("only adjacent swaps are legal in the narrow conveyor and each optimal swap removes one inversion", () => {
  const m = makeMission("sorting", 5, true, { variant: 0 });
  assert.ok(applyMove(m, m.initial, ["swap", 0, 2]).error);
  const { values } = m.initial;
  const inversions = values.reduce((n, v, i) => n + values.slice(i + 1).filter(w => w < v).length, 0);
  assert.equal(m.budget, inversions);
});

test("a 26-router route uses live cables, visits both checkpoints in order and prices the actual destination", () => {
  const m = makeMission("networks", 30, true, { variant: 2, size: 26 });
  const { links, nodes } = m.initial;
  assert.equal(Object.keys(links).length, 61);
  assert.equal(Object.values(links).filter(e => !e.up).length, 3);
  const last = play(m, (before, [, to], after) => {
    const cable = links[linkId(before.active, to)];
    assert.ok(cable.up);
    assert.equal(after.cost - before.cost, cable.cost);
  }).at(-1).state;
  assert.equal(last.active, "Z");
  assert.equal(last.leg, 3);
  assert.equal(last.cost, m.limit);
  const trip = routingFrames(links, nodes, "Z", "F").at(-1);
  assert.equal(trip.cost, trip.distances.F);
  assert.equal(trip.path.at(-1), "F");
  assert.deepEqual(missionInputs(m).stops, m.goal);
});

test("scenario stages have distinct topics and use the played history for the final calculation", () => {
  for (const { seed, stages } of Object.values(labScenarios)) {
    assert.equal(new Set(stages.map(([id]) => id)).size, stages.length);
    for (const [id, , , variant] of stages) {
      const m = makeMission(id, seed, true, { variant });
      const history = play(m);
      const q = stageQuestion(m, history);
      assert.ok(q.data && q.prompt && q.hint && q.answer >= 0);
      if (id === "cpu") {
        const job = m.jobs[history.at(-1).action[1]];
        assert.equal(q.answer, history.at(-2).state.clock - job.release);
      }
    }
  }
});

test("replay accepts long assignment solutions and rejects a modified command", () => {
  const m = makeMission("stack", 4, true, { variant: 1, size: 24 });
  assert.ok(m.budget > 64);
  const run = actions => readMissionRun(m, {
    status: "success", stdout: actions.map((action, i) => "@@LAB_MOVE@@" + JSON.stringify([i + 1, ...action])).join("\n"),
  }, actions.length, "javascript");
  assert.ok(run(m.solution).complete);
  assert.equal(run([["ship", 0], ...m.solution.slice(1)]).complete, false);
});
