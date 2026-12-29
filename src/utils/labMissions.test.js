import assert from "node:assert/strict";
import test from "node:test";
import { SUBJECTS, applyMove, boardFrame, makeMission, solved, suggestedMove, traversal } from "./labMissions.js";
import { actionText, missionInputs, missionProgram, missionStarter, readMissionRun } from "./labMissionCode.js";
import { awardLab, labCalendar, labStats, readLabProgress, saveLabProgress } from "./labProgress.js";

test("every game, daily challenge and alternate input can be solved within its displayed budget", () => {
  for (const id of Object.keys(SUBJECTS)) {
    for (const hard of [false, true]) {
      for (const seed of [0, 1, 15, 33, 137, 1000, 20600, 21345, 21346, 22103]) {
        const m = makeMission(id, seed, hard);
        assert.deepEqual(m, makeMission(id, seed, hard));
        const original = structuredClone(m.initial);
        let state = m.initial;
        assert.equal(solved(m, state), false);
        assert.equal(m.budget, m.solution.length);
        for (const action of m.solution) {
          assert.ok(applyMove(m, state, suggestedMove(m, state)).state);
          const move = applyMove(m, state, action);
          assert.ok(move.state, JSON.stringify({ id, seed, hard, action }));
          state = move.state;
          const frame = boardFrame(m, state);
          assert.equal(new Set(frame.ids).size, frame.values.length);
          assert.ok(frame.values.length <= (m.model === "sorting" ? 8 : 6));
          if (id === "networks") continue;
          for (const i of [...frame.active, ...frame.sorted ?? [], ...frame.dim ?? []]) {
            assert.ok(i >= 0 && i < frame.values.length);
          }
        }
        assert.ok(solved(m, state));
        assert.deepEqual(m.initial, original);
        assert.ok(applyMove(m, state, m.solution[0]).error);
      }
    }
  }
});

test("stack and queue enforce which element can leave and never consume an incorrect delivery", () => {
  const stack = makeMission("stack");
  const pushed = applyMove(stack, stack.initial, ["push"]).state;
  assert.match(applyMove(stack, pushed, ["pop"]).error, /ticket is 7/);
  assert.deepEqual(pushed.values, [12, 29, 7, 35]);
  assert.deepEqual(pushed.arrivals, [42]);
  const queue = makeMission("queue");
  assert.ok(applyMove(queue, queue.initial, ["take"]).error);
  const rotated = applyMove(queue, queue.initial, ["rotate"]).state;
  assert.deepEqual(rotated.values, [43, 27, 6, 18]);
  assert.deepEqual(applyMove(queue, rotated, ["take"]).state.output, [43]);
});

test("railway repair highlights lost links and detects loops even when every car is reachable", () => {
  const m = makeMission("linked");
  assert.deepEqual(boardFrame(m, m.initial).dim, [2]);
  const detached = applyMove(m, m.initial, ["connect", 25, 31]).state;
  assert.deepEqual(traversal(detached).path, [12, 25, 31]);
  assert.deepEqual(boardFrame(m, detached).dim, [3, 4]);
  const cyclic = applyMove(m, detached, ["connect", 54, 12]).state;
  const all = applyMove(m, cyclic, ["connect", 31, 38]).state;
  assert.equal(traversal(all).cycle, true);
  assert.equal(solved(m, all), false);
  assert.equal(solved(m, applyMove(m, all, ["connect", 54, null]).state), true);
  assert.ok(applyMove(m, m.initial, ["connect", 25, -1]).error);
});

test("alternate routing paths must be live and optimal, with every cost counted", () => {
  const m = makeMission("networks");
  const a = applyMove(m, m.initial, ["hop", "B"]).state;
  const b = applyMove(m, a, ["hop", "D"]).state;
  assert.equal(b.cost, 7);
  assert.equal(solved(m, b), false);
  assert.equal(suggestedMove(m, b), undefined);
  assert.ok(applyMove(m, a, ["hop", "A"]).error);
  assert.ok(applyMove(m, m.initial, ["hop", "D"]).error);
  const offline = { ...m.initial, links: { ...m.initial.links, AB: { up: false, cost: 2 } } };
  assert.ok(applyMove(m, offline, ["hop", "B"]).error);
});

test("binary search discards half the range and scheduling always dispatches a minimum burst", () => {
  const search = makeMission("search");
  assert.ok(applyMove(search, search.initial, ["probe", 4]).error);
  const after = applyMove(search, search.initial, ["probe", 3]).state;
  assert.equal(after.low, 4);
  assert.deepEqual(boardFrame(search, after).dim, [0, 1, 2, 3]);
  const cpu = makeMission("cpu");
  assert.ok(applyMove(cpu, cpu.initial, ["run", 8]).error);
  assert.deepEqual(applyMove(cpu, cpu.initial, ["run", 2]).state.values, [8, 3, 12, 5]);
  const sorting = makeMission("sorting", 72, true);
  assert.ok(applyMove(sorting, sorting.initial, ["swap", 0, 2]).error);
});

test("instrumentation preserves strings, comments, loops and member calls and locates both commands on a line", () => {
  const m = makeMission("sorting");
  const script = missionProgram(m, "javascript", '// swap(0,1)\nfor (let i=1;i<4;i++) { swap(i,0); swap(0,i); }\nx.swap("swap()")');
  assert.match(script, /__at\(2,swap\)\(i,0\); __at\(2,swap\)\(0,i\)/);
  assert.ok(script.includes('x.swap("swap()")'));
  assert.throws(() => missionProgram(m, "javascript", "swap("), SyntaxError);
  assert.match(missionProgram(m, "python", "swap(1,2)"), /_getframe/);
  assert.equal(actionText(["connect", 4, null], "python"), "connect(4, None)");
  for (const language of ["python", "javascript"]) {
    const starter = missionStarter(m, language);
    assert.ok(starter.includes(actionText(m.solution[0], language)));
  }
});

test("the code editor provides the data needed for a general solution on each test board", () => {
  for (const seed of [0, 137, 791]) {
    const linked = makeMission("linked", seed);
    const { successors, values } = missionInputs(linked);
    assert.deepEqual(successors, linked.initial.next.map(i => values[i] ?? null));
    assert.ok(missionProgram(linked, "python", "print(successors)").includes("None"));
    const network = makeMission("networks", seed, true);
    const { costs } = missionInputs(network);
    assert.equal(Object.keys(costs).length, 4);
    for (const key of Object.keys(costs)) assert.equal(network.initial.links[key].up, true);
    const search = makeMission("search", seed);
    assert.equal(missionInputs(search).target, search.goal[0]);
    assert.equal(missionInputs(makeMission("sorting", seed)).goal, undefined);
  }
});

test("a replay checks the entire output, rejects extra, malformed and invalid moves and keeps diagnostic output", () => {
  const m = makeMission("linked");
  const stdout = "my output\n@@LAB_MOVE@@[1,\"connect\",31,38]\n@@LAB_MOVE@@[2,\"connect\",25,31]";
  const run = (data, status = "success") => readMissionRun(m, { stdout: data, status }, 2);
  const result = run(stdout);
  assert.equal(result.complete, true);
  assert.equal(result.optimal, true);
  assert.equal(result.output, "my output");
  assert.deepEqual(result.frames.map(f => f.line), [0, 1, 2]);
  assert.equal(run(stdout, "timeout").complete, false);
  for (const extra of ["[2,\"pop\"]", "x", "[]", "[100]", "[0,\"__proto__\"]"]) {
    assert.equal(run(stdout + "\n@@LAB_MOVE@@" + extra).complete, false);
  }
  assert.equal(run('@@LAB_MOVE@@[1,"connect",12,200]').frames.at(-1).failed, true);
  assert.match(readMissionRun(makeMission("queue"), { stdout: '@@LAB_MOVE@@[1,"rotate"]\n'.repeat(65), status: "success" }, 2).error, /64/);
});

test("progress is profile scoped, daily bonuses are unique, and repeated attempts only improve records", () => {
  const db = new Map();
  const storage = { getItem: k => db.get(k), setItem: (k, v) => db.set(k, v) };
  const initial = readLabProgress("student-a", storage);
  const event = { id: "stack", mode: "challenge", stars: 3, daily: true };
  const date = labCalendar(new Date(2026, 11, 28, 23, 50));
  assert.equal(date.week, labCalendar(new Date(2027, 0, 3)).week);
  let p = awardLab(initial, event, date);
  p = awardLab(p, { ...event, stars: 1 }, date);
  assert.equal(labStats(p, date.day).xp, 40);
  assert.equal(labStats(p, date.day).stars, 3);
  p = awardLab(p, event, { ...date, day: date.day + 1 });
  assert.equal(labStats(p, date.day + 1).streak, 2);
  assert.equal(labStats(p, date.day + 3).streak, 0);
  assert.equal(saveLabProgress("student-a", p, storage), true);
  assert.deepEqual(readLabProgress("student-a", storage), p);
  assert.deepEqual(readLabProgress("student-b", storage), initial);
  assert.equal(saveLabProgress("", p, storage), false);
  const denied = { setItem() { throw new Error("quota"); }, getItem() { return "bad data"; } };
  assert.equal(saveLabProgress("student-a", p, denied), false);
  assert.deepEqual(readLabProgress("student-a", denied), initial);
});

test("retired duels cannot award progress or change historical scores", () => {
  const date = labCalendar(new Date(2026, 11, 28));
  const progress = { ...readLabProgress(""), weekly: { cpu: { week: date.week, score: 9 } } };
  assert.equal(awardLab(progress, { id: "cpu", mode: "duel", score: 5, stars: 3, daily: true }, date), progress);
  assert.equal(awardLab(progress, { id: "cpu", mode: "duel", score: 15 }, { ...date, week: date.week + 1 }), progress);
  assert.equal(progress.weekly.cpu.score, 9);
  assert.equal(labStats(progress, date.day).xp, 0);
});
