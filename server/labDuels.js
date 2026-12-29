import { randomBytes, randomInt } from "node:crypto";
import { applyMove, makeMission, solved, SUBJECTS } from "../src/utils/labMissions.js";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const minute = 60000;
const retention = 30 * 24 * 60 * minute;
const MAX_ACTIONS = 100;

export class LabError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function checkSubject(id) {
  if (typeof id !== "string" || !Object.hasOwn(SUBJECTS, id)) throw new LabError(400, "LAB_TOPIC", "Choose a lab topic.");
}

export function roomCode(value) {
  const code = typeof value === "string" ? value.toUpperCase().replace(/[\s-]/g, "") : "";
  if (code.length !== 8 || [...code].some(c => !alphabet.includes(c))) {
    throw new LabError(400, "LAB_CODE", "Enter the eight characters from your opponent’s room.");
  }
  return code;
}

export function playerKey({ userId, academicProfileId }) {
  return String(userId) + ":" + academicProfileId;
}

function player(scope) {
  return { userId: scope.userId, academicProfileId: scope.academicProfileId, ready: false, actions: [], turn: 0, faults: 0, finish: null };
}

export function createDuel(scope, subject, quick, now) {
  checkSubject(subject);
  const code = Array.from(randomBytes(8), b => alphabet[b % alphabet.length]).join("");
  return {
    _id: code, subject, quick, seed: randomInt(1, 2 ** 31), version: 1,
    players: [player(scope)], activePlayers: [playerKey(scope)], ...(quick ? { waitingTopic: subject } : {}),
    phase: "waiting", deadline: now + 10 * minute, createdAt: now, expiresAt: new Date(now + retention),
  };
}

export function joinDuel(room, scope, now) {
  if (!room || room.phase !== "waiting" || room.deadline <= now) {
    throw new LabError(404, "LAB_ROOM_GONE", "That room is full, closed or expired. Check the code or create a new one.");
  }
  if (String(room.players[0].userId) === String(scope.userId)) {
    throw new LabError(409, "LAB_SELF", "A second student account is needed to join this room.");
  }
  const next = {
    ...room, players: [...room.players, player(scope)], activePlayers: [...room.activePlayers, playerKey(scope)],
    phase: "ready", deadline: now + 3 * minute, version: room.version + 1,
  };
  delete next.waitingTopic;
  return next;
}

export function participant(room, scope) {
  const index = room?.players.findIndex(p => String(p.userId) === String(scope.userId) && p.academicProfileId === scope.academicProfileId);
  if (index !== 0 && index !== 1) throw new LabError(404, "LAB_ROOM_MISSING", "This room is no longer available.");
  return index;
}

function finish(room, reason, winner, now) {
  const closed = {
    ...room, reason, winner, phase: "finished", endedAt: now,
    version: room.version + 1, expiresAt: new Date(now + retention),
  };
  delete closed.waitingTopic;
  delete closed.activePlayers;
  return closed;
}

export function expireDuel(room, now) {
  if (!room || room.phase === "finished" || now < room.deadline) return room;
  const winner = room.players.findIndex(p => p.finish != null);
  return finish(room, room.phase === "playing" ? "timeout" : "expired", winner < 0 ? null : winner, room.deadline);
}

function score(p) {
  return p.actions.length + p.faults;
}

function winner([a, b]) {
  if (score(a) !== score(b)) return score(a) < score(b) ? 0 : 1;
  if (Math.abs(a.finish - b.finish) < 1000) return null;
  return a.finish < b.finish ? 0 : 1;
}

export function replayBoard(room, p) {
  const mission = makeMission(room.subject, room.seed, true);
  const state = p.actions.reduce((prev, action) => applyMove(mission, prev, action).state, mission.initial);
  return { mission, state };
}

// A per-player sequence prevents a double click, a retry, or an older tab from
// advancing the board twice. The room revision arbitrates simultaneous players.
export function changeDuel(room, scope, body, now) {
  const index = participant(room, scope);
  if (room.phase === "finished") return room;
  const expired = expireDuel(room, now);
  if (expired !== room) return expired;
  const p = { ...room.players[index] };
  const { type } = body;
  if (type === "leave") {
    if (room.phase === "playing" && p.finish != null) throw new LabError(409, "LAB_DONE", "You finished. Wait for the match result.");
    return room.phase === "playing" && now >= room.start
      ? finish(room, "forfeit", 1 - index, now) : finish(room, "cancelled", null, now);
  }
  const next = { ...room, version: room.version + 1, players: room.players.map((other, i) => index === i ? p : other) };
  if (type === "ready") {
    if (p.ready) return room;
    if (room.phase !== "ready") throw new LabError(409, "LAB_WAIT", "Wait for a second player.");
    p.ready = true;
    if (next.players.every(other => other.ready)) {
      next.start = now + 4000;
      next.deadline = next.start + 5 * minute;
      next.phase = "playing";
    }
    return next;
  }
  if (!["move", "undo", "reset"].includes(type) || !Number.isSafeInteger(body.turn) || body.turn < 0) {
    throw new LabError(400, "LAB_ACTION", "Send a move with a valid turn number.");
  }
  if (room.phase !== "playing" || now < room.start) throw new LabError(409, "LAB_EARLY", "The match hasn’t started yet.");
  if (p.finish != null || p.turn !== body.turn) return room;
  p.turn++;
  p.error = "";
  if (type === "undo" || type === "reset") {
    if (!p.actions.length) return room;
    const remove = type === "undo" ? 1 : p.actions.length;
    p.actions = p.actions.slice(0, -remove);
    p.faults += remove;
    p.message = type === "undo" ? "Last move undone." : "Board reset. Previous moves still count.";
  } else {
    const action = body.action;
    const { mission, state } = replayBoard(room, p);
    if (!Array.isArray(action) || action.length > 3 || typeof action[0] !== "string" || !Object.hasOwn(mission.commands, action[0]) ||
        action.slice(1).some(v => v !== null && !Number.isSafeInteger(v) && !(typeof v === "string" && /^[A-D]{1,2}$/.test(v)))) {
      throw new LabError(400, "LAB_MOVE", "Invalid board command.");
    }
    const result = applyMove(mission, state, action);
    if (result.error) {
      p.error = result.error;
      p.faults++;
    } else {
      p.actions = [...p.actions, action];
      p.message = result.message;
      if (solved(mission, result.state)) p.finish = now;
    }
  }
  if (next.players.every(other => other.finish != null)) return finish(next, "solved", winner(next.players), now);
  if (p.turn >= MAX_ACTIONS && p.finish == null) return finish(next, "limit", 1 - index, now);
  return next;
}

function publicScore(p, start) {
  return {
    ready: p.ready, moves: p.actions.length, corrections: p.faults, score: score(p),
    elapsed: p.finish == null ? null : p.finish - start,
  };
}

// Never send a peer's profile, board, moves or contact details. The seed is
// withheld through the countdown, and only the viewer gets their own trace.
export function duelView(room, scope, now, summary = false) {
  const index = participant(room, scope);
  const me = room.players[index], peer = room.players[1 - index];
  const visible = room.phase === "playing" && now >= room.start;
  const finished = room.phase === "finished";
  return {
    code: room._id, subject: room.subject, quick: room.quick, version: room.version,
    phase: room.phase, start: room.start, deadline: room.deadline, endedAt: room.endedAt, reason: room.reason,
    outcome: !finished ? null : room.winner == null ? (room.reason === "solved" ? "draw" : "void") :
      room.winner === index ? "win" : "loss",
    me: publicScore(me, room.start), opponent: peer ? publicScore(peer, room.start) : null,
    ...(visible && !summary ? { seed: room.seed, turn: me.turn, actions: me.actions, error: me.error, message: me.message } : {}),
  };
}
