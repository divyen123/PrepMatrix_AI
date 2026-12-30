import assert from "node:assert/strict";
import test from "node:test";
import { assignments, laneItems } from "./labAssignments.js";
import { campaignStatus, challengeTurn, levels, missionKey, moveLimit } from "./labCampaign.js";
import { applyMove, makeMission, solved } from "./labMissions.js";
import { missionInputs, readMissionRun } from "./labMissionCode.js";
import { awardLab, labStats, mergeLabProgress, missionXP } from "./labProgress.js";
import { stageQuestion } from "./labScenarios.js";
import { linkId } from "./routingLab.js";

const day = 21300;
const award = (progress, variant, options) => awardLab(progress,
  { id: "stack", mode: "challenge", daily: true, stars: 2, variant, ...options }, { day });

test("legacy clears open the second mission, each tier pays once, and replays keep the best rating", () => {
  let progress = mergeLabProgress({ records: { "stack.challenge": 1 } });
  let total = 30;
  assert.equal(labStats(progress, day).xp, total);
  assert.equal(campaignStatus(progress.records, "stack", "challenge").next, 1);
  for (let i = 1; i < levels.length; i++) {
    const before = campaignStatus(progress.records, "stack", "challenge");
    assert.equal(before.unlocked, i + 1);
    assert.equal(before.completed, i);
    assert.equal(award(progress, i + 1), progress);
    assert.ok(missionXP("challenge", i) > missionXP("challenge", i - 1));
    total += missionXP("challenge", i);
    for (const stars of [1, 3, 2]) progress = award(progress, i, { stars });
    assert.equal(progress.records[missionKey("stack", "challenge", i)], 3);
    assert.equal(labStats(progress, day).xp, total + 10);
  }
  assert.equal(campaignStatus(progress.records, "stack", "challenge").next, -1);
  assert.equal(campaignStatus(progress.records, "queue", "challenge").unlocked, 1);
  assert.equal(award(progress, "3"), progress);
  assert.equal(award(progress, 2, { mode: "code" }), progress);
});

test("practice, scenario awards and partial device sync respect the daily unlock path", () => {
  const empty = mergeLabProgress();
  assert.equal(campaignStatus({}, "stack", "play").unlocked, levels.length);
  const play = award(empty, 5, { mode: "play", daily: false });
  assert.equal(award(play, 1), play);
  assert.equal(award(play, 5, { scenario: "airport" }), play);
  const scenario = award(play, 1, { scenario: "airport" });
  assert.equal(award(scenario, 1), scenario);
  const first = award(scenario, 0);
  const other = { records: { "stack.challenge.2": 3, "stack.challenge.4": 1, "stack.challenge.9": 3 } };
  const synced = mergeLabProgress(first, other);
  assert.deepEqual(synced, mergeLabProgress(other, first));
  assert.deepEqual(synced.records, { "stack.play.6": 2, "stack.challenge.airport": 2,
    "stack.challenge": 2, "stack.challenge.2": 3 });
  assert.equal(campaignStatus(synced.records, "stack", "challenge").next, 2);
  assert.equal(labStats(synced, day).xp, 55 + 30 + 30 + 35 + 10);
});

test("valid chains restore one heart, mistakes break chains and the boss has no spare moves", () => {
  for (const [i, level] of levels.entries()) {
    if (i) {
      assert.ok(level.hearts <= levels[i - 1].hearts);
      assert.ok(level.combo > levels[i - 1].combo);
      assert.ok(level.spare <= levels[i - 1].spare);
    }
    let state = challengeTurn({ combo: level.combo - 1 }, level, false);
    assert.deepEqual(state, { hearts: level.hearts - 1, combo: 0 });
    for (let k = 0; k < level.combo - 1; k++) state = challengeTurn(state, level, true);
    assert.equal(state.hearts, level.hearts - 1);
    assert.deepEqual(challengeTurn(state, level, true), { hearts: level.hearts, combo: 0 });
    assert.equal(challengeTurn({ combo: level.combo - 1 }, level, true).hearts, level.hearts);
    assert.equal(challengeTurn({ hearts: 0 }, level, false).hearts, 0);
  }
  for (const id in assignments) {
    const m = makeMission(id, 9, true, { variant: 5 });
    assert.equal(moveLimit(m), id === "networks" ? m.limit : m.budget);
  }
});

test("each topic ramps up the average solution length on standard and advanced boards", () => {
  for (const id in assignments) for (const hard of [false, true]) {
    let previous = 0;
    for (const variant of levels.keys()) {
      let moves = 0;
      for (let i = 0; i < 24; i++) moves += makeMission(id, 997 * variant + i, hard, { variant }).budget;
      assert.ok(moves > previous, id + " mission " + (variant + 1));
      previous = moves;
    }
  }
});

function replay(m, inspect) {
  let state = m.initial;
  const history = m.solution.map(action => {
    const before = state;
    const result = applyMove(m, before, action);
    assert.ok(result.state, result.error);
    state = result.state;
    inspect?.(before, action, state);
    return { ...result, action };
  });
  assert.ok(solved(m, state));
  const stdout = m.solution.map((move, i) => "@@LAB_MOVE@@" + JSON.stringify([i + 1, ...move])).join("\n");
  assert.ok(readMissionRun(m, { status: "success", stdout }, history.length, "javascript").complete);
  return stageQuestion(m, history);
}

test("paired lifts and linked rotations move the correct tags and count toward the final check", () => {
  for (const id of ["stack", "queue"]) {
    const m = makeMission(id, 21, true, { variant: 5 });
    let tags = 0, pairs = 0, linked = 0;
    const question = replay(m, (s, [op, lane], after) => {
      const items = laneItems(s, lane);
      if (op === "ship") {
        const dock = items.at(-1) % 2;
        assert.equal(lane, Math.floor(s.output.length / 3) % 2 ? 1 - dock : dock);
      } else if (op === "liftPair") {
        assert.ok(items.at(-1) < items.at(-2));
        assert.deepEqual(laneItems(after, 1 - lane).slice(-2), items.slice(-2).reverse());
        tags += 2;
        pairs++;
      } else if (op === "rotatePair") {
        pairs++;
        tags += 2;
        const other = laneItems(s, 1 - lane);
        if (s.output.length % 2 === 0) {
          assert.deepEqual(laneItems(after, 1 - lane), other.slice(1).concat(other[0]));
          tags++;
          linked++;
        } else assert.deepEqual(laneItems(after, 1 - lane), other);
      } else if (op !== "serve") tags++;
    });
    assert.ok(pairs > 0 && (id === "stack" || linked > 0));
    assert.equal(question.answer, tags);
  }
});

test("the final two router missions reprice only at scans and the boss rotates outages", () => {
  for (const variant of [4, 5]) {
    const m = makeMission("networks", 77, true, { variant });
    assert.equal(missionInputs(m).phases.length, variant + 1);
    let scans = 0;
    const question = replay(m, (s, [, node], after) => {
      const edge = s.links[linkId(s.active, node)];
      assert.ok(edge.up);
      assert.equal(after.cost, s.cost + edge.cost);
      if (after.leg === s.leg || node === m.destination) return assert.equal(after.links, s.links);
      scans++;
      const ids = Object.keys(s.links);
      assert.ok(ids.every(id => s.links[id].cost !== after.links[id].cost));
      assert.equal(ids.some(id => s.links[id].up !== after.links[id].up), variant === 5);
    });
    assert.equal(scans, variant);
    if (variant === 5) assert.equal(question.answer, m.limit + 2 * m.budget + 3 * scans);
  }
});

test("CPU boss switches between highest response ratio and least slack with deterministic ties", () => {
  const m = makeMission("cpu", 57, true, { variant: 5 });
  const policies = new Set();
  let lastSlack;
  const question = replay(m, (s, [, id]) => {
    const ready = s.values.map(i => m.jobs[i]).filter(job => job.release <= s.clock);
    const slack = job => job.deadline - s.clock - job.burst;
    const urgent = ready.some(job => slack(job) <= 2);
    policies.add(urgent);
    const ratio = job => 1 + (s.clock - job.release) / job.burst;
    const expected = ready.sort((a, b) => (urgent ? slack(a) - slack(b) : ratio(b) - ratio(a)) ||
      a.burst - b.burst || a.id - b.id)[0];
    assert.equal(id, expected.id);
    lastSlack = slack(expected);
  });
  assert.equal(policies.size, 2);
  assert.equal(question.answer, lastSlack);
});
