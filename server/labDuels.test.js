import assert from "node:assert/strict";
import test from "node:test";
import { SUBJECTS, makeMission } from "../src/utils/labMissions.js";
import { changeDuel, createDuel, duelView, expireDuel, joinDuel, participant, playerKey, replayBoard, roomCode } from "./labDuels.js";

const a = { userId: "student-a", academicProfileId: "profile-a" };
const b = { userId: "student-b", academicProfileId: "profile-b" };
const other = { userId: "student-c", academicProfileId: "profile-c" };

function start(subject = "search") {
  const waiting = createDuel(a, subject, true, 0);
  const pair = joinDuel(waiting, b, 100);
  const ready = changeDuel(pair, b, { type: "ready" }, 120);
  return changeDuel(ready, a, { type: "ready" }, 200);
}

function command(room, who, type, action, when = room.start + 1) {
  const turn = room.players[participant(room, who)].turn;
  return changeDuel(room, who, { type, turn, action }, when);
}

function solve(room, who, elapsed) {
  const m = makeMission(room.subject, room.seed, true);
  return m.solution.reduce((r, action) => command(r, who, "move", action, r.start + elapsed), room);
}

test("room codes normalize pasted invitations, reject invalid values, and only pair two accounts", () => {
  const waiting = createDuel(a, "stack", false, 100);
  assert.equal(roomCode(waiting._id.toLowerCase()), waiting._id);
  assert.equal(roomCode(" abcd-23EF "), "ABCD23EF");
  for (const bad of [null, { code: 123 }, "x", "AAA00000"]) assert.throws(() => roomCode(bad), { code: "LAB_CODE" });
  assert.throws(() => createDuel(a, "constructor", true, 0), { code: "LAB_TOPIC" });
  assert.throws(() => joinDuel(waiting, { ...a, academicProfileId: "alt" }, 150), { code: "LAB_SELF" });
  assert.throws(() => joinDuel(waiting, b, waiting.deadline), { code: "LAB_ROOM_GONE" });
  const pair = joinDuel(waiting, b, 150);
  assert.deepEqual(pair.activePlayers, [playerKey(a), playerKey(b)]);
  assert.throws(() => joinDuel(pair, other, 200), { code: "LAB_ROOM_GONE" });
  assert.throws(() => duelView(pair, { ...a, academicProfileId: "alt" }, 200), { code: "LAB_ROOM_MISSING" });
  assert.throws(() => changeDuel(pair, other, { type: "leave" }, 200), { code: "LAB_ROOM_MISSING" });
});

test("the same board unlocks only after both players are ready and the countdown ends", () => {
  const waiting = createDuel(a, "stack", true, 0);
  assert.equal(waiting.waitingTopic, "stack");
  assert.throws(() => changeDuel(waiting, a, { type: "ready" }, 1), { code: "LAB_WAIT" });
  const ready = changeDuel(joinDuel(waiting, b, 1), a, { type: "ready" }, 2);
  assert.equal(ready.waitingTopic, undefined);
  assert.equal(duelView(ready, b, 2).opponent.ready, true);
  assert.equal(changeDuel(ready, a, { type: "ready" }, 3), ready);
  const game = changeDuel(ready, b, { type: "ready" }, 4);
  assert.ok(game.start > 4);
  assert.equal(game.deadline - game.start, 300000);
  assert.equal(duelView(game, a, game.start - 1).seed, undefined);
  assert.throws(() => command(game, a, "move", ["pop"], game.start - 1), { code: "LAB_EARLY" });
  assert.equal(duelView(game, a, game.start).seed, game.seed);
  assert.equal(duelView(game, b, game.start).seed, game.seed);
});

test("all seven topics can be completed on the server, and only one's own moves are visible", () => {
  for (const subject of Object.keys(SUBJECTS)) {
    const game = start(subject);
    const first = solve(game, a, 3400);
    const mine = duelView(first, a, game.start + 3500);
    const peer = duelView(first, b, game.start + 3500);
    assert.equal(mine.me.elapsed, 3400, subject);
    assert.deepEqual(mine.actions, makeMission(subject, game.seed, true).solution);
    assert.deepEqual(peer.actions, []);
    assert.deepEqual(peer.opponent, mine.me);
    assert.doesNotMatch(JSON.stringify(peer), /userId|academicProfileId|student-a|profile-a/);
    assert.equal(command(first, a, "reset"), first);
    const result = solve(first, b, 5000);
    assert.equal(result.phase, "finished");
    assert.equal(result.reason, "solved");
    assert.equal(result.activePlayers, undefined);
    assert.equal(duelView(result, a, result.endedAt).outcome, "win");
    assert.equal(duelView(result, b, result.endedAt).outcome, "loss");
    assert.equal(duelView(result, a, result.endedAt).actions, undefined);
  }
});

test("turns are independent and idempotent, and submitted scores and completion flags have no effect", () => {
  const game = start();
  const first = { type: "move", turn: 0, action: ["probe", 3], score: 1, finish: 1, winner: 0, seed: 0 };
  const moved = changeDuel(game, a, first, game.start);
  assert.equal(moved.players[0].finish, null);
  assert.equal(moved.seed, game.seed);
  assert.equal(moved.winner, undefined);
  assert.equal(changeDuel(moved, a, first, game.start + 1), moved);
  assert.equal(changeDuel(moved, a, { ...first, turn: 5 }, game.start + 2), moved);
  const both = changeDuel(moved, b, first, game.start + 3);
  assert.deepEqual(both.players.map(p => p.turn), [1, 1]);
  for (const bad of [["swap", 1, 2], ["probe", {}], ["probe", 0, 0, 0], ["constructor"], []]) {
    assert.throws(() => command(both, b, "move", bad), { code: "LAB_MOVE" });
  }
  assert.throws(() => command(both, b, "win"), { code: "LAB_ACTION" });
});

test("invalid moves, undo and restart preserve cost, and fewer moves beat an earlier finish", () => {
  let game = start();
  game = command(game, a, "move", ["probe", 0]);
  assert.match(game.players[0].error, /midpoint/);
  assert.deepEqual(game.players[0].actions, []);
  game = command(game, a, "move", ["probe", 3]);
  game = command(game, a, "undo");
  game = command(game, a, "move", ["probe", 3]);
  game = command(game, a, "reset");
  const { mission, state } = replayBoard(game, game.players[0]);
  assert.deepEqual(state, mission.initial);
  assert.equal(duelView(game, a, game.start + 100).me.score, 3);
  const result = solve(solve(game, a, 1200), b, 15000);
  assert.equal(duelView(result, b, result.endedAt).outcome, "win");
});

test("close finishes draw, and timeouts settle once even if no players reconnect until later", () => {
  const game = start();
  const first = solve(game, b, 3000);
  const draw = solve(first, a, 3999);
  assert.equal(duelView(draw, a, draw.endedAt).outcome, "draw");
  assert.equal(expireDuel(draw, draw.deadline + 1), draw);
  assert.equal(expireDuel(first, game.deadline - 1), first);
  const expired = expireDuel(first, game.deadline + 5000);
  assert.equal(expired.endedAt, game.deadline);
  assert.equal(duelView(expired, b, expired.endedAt).outcome, "win");
  const neither = command(game, b, "move", ["probe", 3], game.deadline);
  assert.equal(duelView(neither, a, neither.endedAt).outcome, "void");
  assert.equal(neither.reason, "timeout");
});

test("cancellations, a forfeit and the turn limit release both seats with the correct result", () => {
  const game = start();
  const waiting = createDuel(b, "queue", true, 0);
  const expired = expireDuel(waiting, waiting.deadline);
  assert.equal(expired.activePlayers, undefined);
  assert.equal(expired.waitingTopic, undefined);
  const cancel = changeDuel(game, a, { type: "leave" }, game.start - 1);
  assert.equal(cancel.reason, "cancelled");
  assert.equal(cancel.winner, null);
  assert.equal(command(game, b, "leave").winner, 0);
  assert.throws(() => command(solve(game, a, 500), a, "leave"), { code: "LAB_DONE" });
  let limited = game;
  for (let n = 0; n < 100; n++) limited = command(limited, a, "move", ["probe", 0]);
  assert.equal(limited.reason, "limit");
  assert.equal(limited.winner, 1);
  assert.equal(limited.activePlayers, undefined);
});
