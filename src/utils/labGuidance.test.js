import assert from "node:assert/strict";
import test from "node:test";
import { guidedTurn, recoveryPoint } from "./labGuidance.js";
import { applyMove, makeMission, solved, SUBJECTS, suggestedMove, traversal } from "./labMissions.js";

test("guided moves and predictions follow actual board state on all seven topics and both difficulties", () => {
  for (const id of Object.keys(SUBJECTS)) {
    for (const seed of [0, 1, 42, 113, 556, 2026, 30203]) {
      for (const hard of [false, true]) {
        const m = makeMission(id, seed, hard);
        let state = structuredClone(m.initial);
        let steps = 0;
        while (!solved(m, state)) {
          const before = structuredClone(state);
          const cue = guidedTurn(m, state);
          assert.deepEqual(state, before);
          const action = suggestedMove(m, state);
          assert.equal(cue.command, action[0]);
          assert.notEqual(cue.answer, cue.other);
          assert.match(cue.focus, /^(item:\d|slot:\d|[A-D]|null)$/);
          assert.doesNotMatch(cue.gesture + cue.why + cue.answer + cue.other, /undefined|NaN/);
          const next = applyMove(m, state, action).state;
          const expected = {
            stack: next.values.at(-1) ?? "Empty",
            queue: next.values.at(action[0] === "rotate" ? -1 : 0) ?? "Empty",
            sorting: next.values[action[1]],
            linked: id === "linked" && traversal(next).visited.length,
            search: solved(m, next) ? "Found it" : next.high < state.high ? "Go left" : "Go right",
            networks: m.limit - next.cost,
            cpu: (state.values.length - 1) * action[1] + " ms",
          }[id];
          assert.equal(cue.answer, String(expected));
          state = next;
          assert.ok(++steps <= 64);
        }
        assert.equal(guidedTurn(m, state), null);
      }
    }
  }
});

test("two-part actions guide the destination, a reversed swap, or reselection", () => {
  const linked = makeMission("linked");
  assert.equal(guidedTurn(linked, linked.initial).focus, "item:2");
  assert.equal(guidedTurn(linked, linked.initial, 2).focus, "item:3");
  assert.match(guidedTurn(linked, linked.initial, 1).gesture, /clear/);
  const sorting = makeMission("sorting");
  assert.equal(guidedTurn(sorting, sorting.initial, 5).focus, "item:0");
  assert.equal(guidedTurn(sorting, sorting.initial, 0).focus, "item:5");
});

test("rewind finds the last playable position after stacked mistakes or an unaffordable route", () => {
  const stack = makeMission("stack");
  const first = applyMove(stack, stack.initial, ["push"]);
  const second = applyMove(stack, first.state, ["push"]);
  assert.equal(guidedTurn(stack, second.state), null);
  assert.equal(recoveryPoint(stack, [first, second]), 0);
  const route = makeMission("networks");
  const ab = applyMove(route, route.initial, ["hop", "B"]);
  const bd = applyMove(route, ab.state, ["hop", "D"]);
  assert.equal(recoveryPoint(route, [ab]), null);
  assert.equal(recoveryPoint(route, [ab, bd]), 1);
  const bc = applyMove(route, ab.state, ["hop", "C"]);
  const cd = applyMove(route, bc.state, ["hop", "D"]);
  assert.equal(recoveryPoint(route, [ab, bc, cd]), null);
});
