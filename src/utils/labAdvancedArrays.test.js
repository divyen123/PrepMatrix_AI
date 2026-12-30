import assert from "node:assert/strict";
import test from "node:test";
import { guidedTurn } from "./labGuidance.js";
import { applyMove, makeMission, solved, suggestedMove, traversal } from "./labMissions.js";
import { missionInputs } from "./labMissionCode.js";

function play(m, state = m.initial) {
  for (let i = 0; !solved(m, state); i++) {
    assert.ok(i < m.budget + 4, "Guidance must recover even after a detour");
    const action = suggestedMove(m, state);
    const cue = guidedTurn(m, state);
    assert.equal(cue.command, action[0]);
    assert.doesNotMatch(cue.why, /undefined/);
    const result = applyMove(m, state, action);
    assert.ok(result.state, result.error);
    state = result.state;
  }
  return state;
}

test("railway levels enforce exclusive arrivals, explicit cuts and the two-cut limit", () => {
  for (const variant of [3, 4, 5]) {
    const m = makeMission("linked", 33, true, { variant, size: 8 });
    const { values, next } = m.initial;
    const wrong = values.findIndex((_, i) => i !== 0 && i !== next[0]);
    const occupied = values[next[0]];
    assert.match(applyMove(m, m.initial, ["connect", values[wrong], occupied]).error, /incoming/);
    const cut = applyMove(m, m.initial, ["connect", values[0], null]).state;
    const link = applyMove(m, cut, ["connect", values[wrong], occupied]);
    if (variant === 3) assert.ok(link.state);
    else assert.match(link.error, /null/);
    const end = traversal(play(m));
    assert.deepEqual(end.path, m.goal);
    assert.equal(end.repeat, variant === 3 ? null : 0);
  }

  const boss = makeMission("linked", 60, true, { variant: 5, size: 12 });
  // Cut two unrelated local loops. Neither free station can reach its
  // intended successor until one temporarily uses the other free end.
  let state = boss.initial;
  for (const index of [0, 3]) state = applyMove(boss, state, ["connect", boss.goal[index], null]).state;
  assert.match(applyMove(boss, state, ["connect", boss.goal[6], null]).error, /already open/);
  assert.ok(solved(boss, play(boss, state)));
});

test("fixed lift, moving pallet and folded track require different legal swaps", () => {
  for (const size of [8, 15, 24]) {
    const [lift, pallet, folded] = [3, 4, 5].map(variant => makeMission("sorting", 9, true, { variant, size }));
    assert.ok(lift.budget < pallet.budget && pallet.budget < folded.budget);
    assert.match(applyMove(lift, lift.initial, ["swap", 1, 2]).error, /index 0/);
    const shifted = applyMove(pallet, pallet.initial, ["swap", 0, 1]).state;
    assert.match(applyMove(pallet, shifted, ["swap", 0, 2]).error, /lightest/);
    assert.ok(applyMove(pallet, shifted, ["swap", 1, 2]).state);
    assert.match(applyMove(folded, folded.initial, ["swap", 0, 1]).error, /two slots/);
    assert.ok(applyMove(folded, folded.initial, ["swap", size - 1, size - 2]).state);
    const slots = Array.from({ length: size }, (_, i) => i);
    const track = [...slots.filter(i => i % 2 === 0), ...slots.filter(i => i % 2).reverse()];
    const target = track.map(i => folded.goal[i]);
    const ranks = track.map(i => target.indexOf(folded.initial.values[i]));
    const inversions = ranks.reduce((sum, r, i) => sum + ranks.slice(i + 1).filter(value => value < r).length, 0);
    assert.equal(folded.budget, inversions);
    for (const m of [lift, pallet, folded]) assert.deepEqual(play(m).values, m.goal);
  }
});

test("timetable searches distinguish strict and inclusive bounds, duplicates and missing records", () => {
  for (const variant of [3, 4, 5]) {
    for (const size of [8, 23, 64]) {
      const m = makeMission("search", 94, false, { variant, size });
      const { values, targets, queries } = missionInputs(m);
      assert.equal(queries.length, variant + 1);
      const expected = targets.map((t, i) => {
        const index = {
          "first =": () => values.indexOf(t),
          "last =": () => values.lastIndexOf(t),
          "first ≥": () => values.findIndex(v => v >= t),
          "last ≤": () => values.findLastIndex(v => v <= t),
          "first >": () => values.findIndex(v => v > t),
          "last <": () => values.findLastIndex(v => v < t),
        }[queries[i]]();
        return index === -1 ? null : index;
      });
      assert.ok(expected.includes(null));
      assert.deepEqual(play(m).results, expected);
      const probed = applyMove(m, m.initial, m.solution[0]).state;
      const opposite = m.solution[1][0] === "left" ? "right" : "left";
      assert.ok(applyMove(m, probed, [opposite]).error);
      assert.deepEqual(probed.results, []);
    }
  }
});
