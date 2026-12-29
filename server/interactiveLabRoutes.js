import { academicProfileFilter, AcademicProfileScopeError, withAcademicProfileWriteFence } from "./profileDataScope.js";
import { mergeLabProgress } from "../src/utils/labProgress.js";
import { LabError, changeDuel, checkSubject, createDuel, duelView, expireDuel, joinDuel, participant, playerKey, roomCode } from "./labDuels.js";

export const LAB_PROGRESS = "interactiveLabProgress";
export const LAB_DUELS = "interactiveLabDuels";
const RATE_LIMITS = "interactiveLabLimits";

export async function ensureLabIndexes(db) {
  const rooms = db.collection(LAB_DUELS);
  await Promise.all([
    db.collection(LAB_PROGRESS).createIndex({ userId: 1, academicProfileId: 1 }, { unique: true }),
    rooms.createIndex({ activePlayers: 1 }, { unique: true, sparse: true }),
    rooms.createIndex({ waitingTopic: 1 }, { unique: true, sparse: true }),
    rooms.createIndex({ "players.userId": 1, "players.academicProfileId": 1, endedAt: -1 }),
    rooms.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection(RATE_LIMITS).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

export async function cleanupLabData(db, { userId, academicProfileId }) {
  const filter = academicProfileId ? { userId, academicProfileId } : { userId };
  await Promise.all([
    db.collection(LAB_DUELS).deleteMany({ players: { $elemMatch: filter } }),
    db.collection(LAB_PROGRESS).deleteMany(filter),
    db.collection(RATE_LIMITS).deleteMany(filter),
  ]);
}

function validBody(body, limit) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > limit) {
    throw new LabError(400, "LAB_INPUT", "Invalid lab request or request too large.");
  }
}

async function limitRequests(db, scope, group, now, limit) {
  const bucket = Math.floor(now / 60000);
  const _id = playerKey(scope) + ":" + group + ":" + bucket;
  const counter = await db.collection(RATE_LIMITS).findOneAndUpdate({ _id }, {
    $inc: { count: 1 }, $setOnInsert: { ...scope, expiresAt: new Date(now + 120000) },
  }, { upsert: true, returnDocument: "after", includeResultMetadata: false });
  if (counter.count > limit) throw new LabError(429, "LAB_SLOW_DOWN", "Too many requests. Wait a minute before trying again.");
}

// The profile write fence serializes updates across servers. Store dotted
// client keys as values so they never become MongoDB paths.
export async function syncLabProgress(db, scope, now, incoming) {
  const day = Math.floor(now / 86400000);
  const collection = db.collection(LAB_PROGRESS);
  const saved = await collection.findOne(scope);
  const current = saved ? { ...saved, records: Object.fromEntries(saved.ratings) } : null;
  if (incoming !== undefined) {
    validBody(incoming, 10000);
    if (!incoming.records || typeof incoming.records !== "object" || Array.isArray(incoming.records) ||
        !Array.isArray(incoming.days) || incoming.days.length > 366 || !incoming.weekly ||
        typeof incoming.weekly !== "object" || Array.isArray(incoming.weekly)) {
      throw new LabError(400, "LAB_PROGRESS_FORMAT", "Invalid lab progress.");
    }
  }
  const progress = mergeLabProgress(current, incoming, day);
  if (incoming) {
    await collection.updateOne(scope, {
      $set: { ratings: Object.entries(progress.records), days: progress.days, weekly: progress.weekly, updatedAt: new Date(now) },
      $setOnInsert: { ...scope, createdAt: new Date(now) },
    }, { upsert: true });
  }
  return { academicProfileId: scope.academicProfileId, progress, day };
}

async function mutate(rooms, code, transform) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const prev = await rooms.findOne({ _id: code });
    if (!prev) throw new LabError(404, "LAB_ROOM_MISSING", "No room found. Check the code or create another room.");
    const next = transform(prev);
    if (prev === next) return prev;
    const result = await rooms.replaceOne({ _id: code, version: prev.version }, next);
    if (result.matchedCount === 1) return next;
  }
  throw new LabError(409, "LAB_ROOM_BUSY", "The match changed. Refresh and try again.");
}

async function activeRoom(rooms, scope, now) {
  const current = await rooms.findOne({ activePlayers: playerKey(scope) });
  if (!current || current.deadline > now) return current;
  const settled = await mutate(rooms, current._id, room => expireDuel(room, now));
  return settled.phase === "finished" ? null : settled;
}

export async function enterLabRoom(rooms, scope, input, now) {
  const { kind, subject } = input;
  if (!["quick", "host", "join"].includes(kind)) throw new LabError(400, "LAB_KIND", "Choose a match type.");
  const code = kind === "join" ? roomCode(input.code) : null;
  if (!code) checkSubject(subject);
  for (let attempt = 0; attempt < 6; attempt++) {
    const active = await activeRoom(rooms, scope, now);
    if (active) {
      if (code && active._id !== code) throw new LabError(409, "LAB_ACTIVE", "Leave your current match before joining another room.");
      return active;
    }
    try {
      if (code) {
        return await mutate(rooms, code, room => {
          if (room.quick) throw new LabError(404, "LAB_ROOM_MISSING", "This is not a private room.");
          return joinDuel(room, scope, now);
        });
      }
      if (kind === "quick") {
        const queued = await rooms.findOne({ waitingTopic: subject });
        if (queued) {
          const joined = await mutate(rooms, queued._id, room => {
            const current = expireDuel(room, now);
            return current.phase === "waiting" ? joinDuel(current, scope, now) : current;
          });
          if (joined.activePlayers?.includes(playerKey(scope))) return joined;
          continue;
        }
      }
      const room = createDuel(scope, subject, kind === "quick", now);
      await rooms.insertOne(room);
      return room;
    } catch (error) {
      // The unique queue and active-player indexes select one winner when
      // two quick-match requests or tabs arrive at the same instant.
      if (error.code !== 11000) throw error;
    }
  }
  throw new LabError(409, "LAB_RETRY", "Matchmaking is busy. Please try again.");
}

export function registerInteractiveLabRoutes(app, {
  getDb, requireAuth, requireDuelAuth = requireAuth, mutationSecurity, now = Date.now, withProfileWriteFence = withAcademicProfileWriteFence,
}) {
  const base = "/api/labs";
  function route(method, path, handler) {
    const write = method !== "get";
    const middleware = write && mutationSecurity ? [mutationSecurity] : [];
    const authenticate = path === "/progress" ? requireAuth : requireDuelAuth;
    app[method](base + path, ...middleware, authenticate(async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const scope = academicProfileFilter(req);
        if (write) validBody(req.body, path === "/progress" ? 12000 : 512);
        const db = await getDb();
        const run = async () => {
          const time = now();
          const rooms = db.collection(LAB_DUELS);
          if (write) await limitRequests(db, scope, path, time, path === "/duels" ? 18 : 150);
          const data = await handler({ db, rooms, scope, time, body: req.body, params: req.params });
          return { ...data, serverTime: now() };
        };
        return res.json(await (write ? withProfileWriteFence(db, req, run) : run()));
      } catch (error) {
        if (error instanceof LabError || error instanceof AcademicProfileScopeError) {
          if (error.status === 429) res.set("Retry-After", "60");
          return res.status(error.status).json({ error: error.message, code: error.code });
        }
        return res.status(503).json({ code: "LAB_UNAVAILABLE", error: "The labs server is unavailable. Please retry." });
      }
    }));
  }

  route("get", "/progress", ({ db, scope, time }) => syncLabProgress(db, scope, time));
  route("put", "/progress", ({ db, scope, time, body }) => syncLabProgress(db, scope, time, body.progress ?? null));

  route("get", "/duels", async ({ rooms, scope, time }) => {
    const active = await activeRoom(rooms, scope, time);
    const history = await rooms.find({ players: { $elemMatch: scope }, phase: "finished", reason: { $in: ["timeout", "forfeit", "limit", "solved"] } })
      .sort({ endedAt: -1 }).limit(5).toArray();
    return { room: active ? duelView(active, scope, time) : null, recent: history.map(item => duelView(item, scope, time, true)) };
  });
  route("post", "/duels", async ({ rooms, scope, time, body }) => ({
    room: duelView(await enterLabRoom(rooms, scope, body, time), scope, time),
  }));
  route("get", "/duels/:code", async ({ rooms, scope, time, params }) => {
    const room = await mutate(rooms, roomCode(params.code), current => {
      participant(current, scope);
      return expireDuel(current, time);
    });
    return { room: duelView(room, scope, time) };
  });
  route("post", "/duels/:code", async ({ rooms, scope, time, params, body }) => ({
    room: duelView(await mutate(rooms, roomCode(params.code), room => changeDuel(room, scope, body, time)), scope, time),
  }));
}
