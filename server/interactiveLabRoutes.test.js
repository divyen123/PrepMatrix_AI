import test from "node:test";
import assert from "node:assert/strict";
import { PROFILE_SCOPED_OWNED_COLLECTIONS } from "./profileDataScope.js";
import { LAB_DUELS, LAB_PROGRESS, cleanupLabData, enterLabRoom, ensureLabIndexes, registerInteractiveLabRoutes, syncLabProgress } from "./interactiveLabRoutes.js";
import { labStats, mergeLabProgress } from "../src/utils/labProgress.js";
import { createDuel, joinDuel, playerKey } from "./labDuels.js";

const a = { userId: "student-a", academicProfileId: "profile-a" };
const b = { userId: "student-b", academicProfileId: "profile-b" };
const c = { userId: "student-c", academicProfileId: "profile-c" };
const day = 21000;
const now = day * 86400000;

test("the multiplayer access check covers both match reads and writes without blocking solo progress", () => {
  const routes = {};
  const capture = method => (path, ...handlers) => { routes[method + " " + path] = handlers; };
  const app = { get: capture("GET"), put: capture("PUT"), post: capture("POST") };
  registerInteractiveLabRoutes(app, {
    requireAuth: () => "signed-in",
    requireDuelAuth: () => "parent-guided",
    mutationSecurity: "check-origin",
  });
  assert.deepEqual(routes["GET /api/labs/progress"], ["signed-in"]);
  assert.deepEqual(routes["PUT /api/labs/progress"], ["check-origin", "signed-in"]);
  for (const path of ["/api/labs/duels", "/api/labs/duels/:code"]) {
    assert.deepEqual(routes["GET " + path], ["parent-guided"]);
    assert.deepEqual(routes["POST " + path], ["check-origin", "parent-guided"]);
  }
});

test("out-of-order device sync preserves bests, deduplicates activity and restricts the data stored", () => {
  const tablet = {
    records: { "linked.challenge": 3, "queue.code": 1, "stack.explore": 3, "cpu.play": 88 },
    days: [day, day - 1, day, "extra", day + 99],
    weekly: { linked: { week: 3000, score: 6 }, queue: { week: 2999, score: 1 } },
  };
  const laptop = {
    records: { "linked.challenge": 1, "stack.play": 2, "unknown.play": 3, "$set": 3 },
    days: [day - 2, day, -1],
    weekly: { linked: { week: 3000, score: 5 }, queue: { week: 3000, score: 7 }, cpu: { week: 5000, score: 2 } },
    xp: 99999, level: 3000,
  };
  const merged = mergeLabProgress(tablet, laptop, day);
  assert.deepEqual(merged, mergeLabProgress(laptop, tablet, day));
  assert.deepEqual(merged, mergeLabProgress(merged, tablet, day));
  assert.deepEqual(merged.records, { "linked.challenge": 3, "queue.code": 1, "stack.play": 2 });
  assert.deepEqual(merged.weekly, { linked: { week: 3000, score: 5 }, queue: { week: 3000, score: 7 } });
  assert.deepEqual(merged.days, [day, day - 1, day - 2]);
  assert.equal(labStats(merged, day).xp, 120);
  assert.equal(labStats(merged, day).streak, 3);
  const year = mergeLabProgress({ days: Array.from({ length: 500 }, (_, i) => day - i) }, null, day);
  assert.equal(year.days.length, 366);
  assert.equal(year.days.at(-1), day - 365);
});

test("persistence scopes reads and writes to the authenticated profile and stores dotted keys as values", async () => {
  const rows = new Map();
  const db = { collection(name) {
    assert.equal(name, LAB_PROGRESS);
    return {
      findOne: filter => rows.get(playerKey(filter)),
      updateOne(filter, { $set, $setOnInsert }, options) {
        assert.equal(options.upsert, true);
        const key = playerKey(filter);
        rows.set(key, { ...(rows.get(key) || $setOnInsert), ...$set });
      },
    };
  } };
  const sample = { records: { "stack.code": 3 }, days: [day], weekly: {} };
  const sync = (scope, progress) => syncLabProgress(db, scope, now, progress);
  await sync(a, { ...sample, ...b });
  await sync(a, { ...sample, records: { "stack.code": 2 } });
  assert.equal(rows.size, 1);
  assert.deepEqual(rows.get(playerKey(a)).ratings, [["stack.code", 3]]);
  assert.deepEqual((await sync(a)).progress, sample);
  for (const other of [b, { ...a, academicProfileId: "another" }, { ...b, academicProfileId: a.academicProfileId }]) {
    assert.deepEqual((await sync(other)).progress, mergeLabProgress());
  }
  for (const bad of [null, {}, [], { ...sample, days: new Array(367).fill(1) }, { ...sample, junk: "x".repeat(11000) }]) {
    await assert.rejects(sync(a, bad), { status: 400 });
  }
  assert.deepEqual((await sync(a)).progress, sample);

  // An older device syncing mission-only data must preserve every arcade
  // rating, including the Expert boards introduced with OS and DBMS.
  const ratings = { "bst.standard": 2, "bst.advanced": 3, "paging.expert": 2, "joins.expert": 3 };
  await sync(a, {
    records: { ...ratings, "bst.expert": 3, "heap.play": 3, "cpu.advanced": 1, "bfs.standard": 4 },
    days: [], weekly: { bst: { week: 3000, score: 1 } },
  });
  await sync(a, sample);
  const loaded = (await sync(a)).progress;
  assert.deepEqual(loaded, { ...sample, records: { ...sample.records, ...ratings } });
  assert.equal(labStats(loaded, day).xp, 205);
  assert.deepEqual((await sync(b)).progress, mergeLabProgress());
});

test("a racing quick match retries on a new version without replacing another student's seat", async () => {
  const waiting = createDuel(a, "cpu", true, now);
  let first = waiting;
  let second;
  const rooms = {
    async findOne(filter) {
      if (filter.activePlayers) return null;
      if (filter.waitingTopic) return first.waitingTopic === filter.waitingTopic ? first : null;
      return first;
    },
    async replaceOne(filter) {
      assert.equal(filter.version, first.version);
      first = joinDuel(first, c, now + 1);
      return { matchedCount: 0 };
    },
    async insertOne(doc) { second = doc; },
  };
  const result = await enterLabRoom(rooms, b, { kind: "quick", subject: "cpu" }, now + 2);
  assert.deepEqual(first.activePlayers, [playerKey(a), playerKey(c)]);
  assert.equal(result, second);
  assert.equal(result.waitingTopic, "cpu");
  assert.deepEqual(result.activePlayers, [playerKey(b)]);
});

test("room retries resume the current seat and quick queues cannot be joined by code", async () => {
  const waiting = createDuel(a, "sorting", true, now);
  const rooms = {
    findOne: async filter => filter.activePlayers === playerKey(a) || filter._id === waiting._id ? waiting : null,
  };
  assert.equal(await enterLabRoom(rooms, a, { kind: "host", subject: "cpu" }, now), waiting);
  await assert.rejects(enterLabRoom(rooms, b, { kind: "join", code: waiting._id }, now), { code: "LAB_ROOM_MISSING" });
  await assert.rejects(enterLabRoom(rooms, a, { kind: "join", code: waiting._id === "ABCDEFGH" ? "ABCDEFGJ" : "ABCDEFGH" }, now), { code: "LAB_ACTIVE" });
});

test("indexes enforce one active seat and one waiting room per topic, and deletion covers room membership", async () => {
  const indexes = [];
  const removed = {};
  const db = { collection: name => ({
    createIndex: (keys, options) => indexes.push({ name, keys, options }),
    deleteMany: filter => { removed[name] = filter; },
  }) };
  await ensureLabIndexes(db);
  for (const key of ["activePlayers", "waitingTopic"]) {
    const index = indexes.find(i => i.name === LAB_DUELS && i.keys[key] === 1);
    assert.deepEqual(index.options, { unique: true, sparse: true });
  }
  assert.ok(indexes.some(i => i.name === LAB_DUELS && i.keys.expiresAt && i.options.expireAfterSeconds === 0));
  assert.ok(PROFILE_SCOPED_OWNED_COLLECTIONS.includes(LAB_PROGRESS));
  await cleanupLabData(db, a);
  assert.deepEqual(removed[LAB_DUELS], { players: { $elemMatch: a } });
  assert.deepEqual(removed[LAB_PROGRESS], a);
  await cleanupLabData(db, { userId: a.userId });
  assert.deepEqual(removed[LAB_DUELS], { players: { $elemMatch: { userId: a.userId } } });
});
