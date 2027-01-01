import test from "node:test";
import assert from "node:assert/strict";
import { PROFILE_SCOPED_OWNED_COLLECTIONS } from "./profileDataScope.js";
import { LAB_PROGRESS, cleanupLabData, ensureLabIndexes, registerInteractiveLabRoutes, syncLabProgress } from "./interactiveLabRoutes.js";
import { labStats, mergeLabProgress } from "../src/utils/labProgress.js";

const a = { userId: "student-a", academicProfileId: "profile-a" };
const b = { userId: "student-b", academicProfileId: "profile-b" };
const day = 21000;
const now = day * 86400000;

test("only authenticated progress routes are registered and writes require an origin check", () => {
  const routes = {};
  const capture = method => (path, ...handlers) => { routes[method + " " + path] = handlers; };
  const app = { get: capture("GET"), put: capture("PUT"), post: capture("POST") };
  registerInteractiveLabRoutes(app, {
    requireAuth: () => "signed-in",
    mutationSecurity: "check-origin",
  });
  assert.deepEqual(routes, {
    "GET /api/labs/progress": ["signed-in"],
    "PUT /api/labs/progress": ["check-origin", "signed-in"],
  });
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
  const profileKey = ({ userId, academicProfileId }) => JSON.stringify([userId, academicProfileId]);
  const db = { collection(name) {
    assert.equal(name, LAB_PROGRESS);
    return {
      findOne: filter => rows.get(profileKey(filter)),
      updateOne(filter, { $set, $setOnInsert }, options) {
        assert.equal(options.upsert, true);
        const key = profileKey(filter);
        rows.set(key, { ...(rows.get(key) || $setOnInsert), ...$set });
      },
    };
  } };
  const sample = { records: { "stack.code": 3 }, days: [day], weekly: {} };
  const sync = (scope, progress) => syncLabProgress(db, scope, now, progress);
  await sync(a, { ...sample, ...b });
  await sync(a, { ...sample, records: { "stack.code": 2 } });
  assert.equal(rows.size, 1);
  assert.deepEqual(rows.get(profileKey(a)).ratings, [["stack.code", 3]]);
  assert.deepEqual((await sync(a)).progress, sample);
  for (const other of [b, { ...a, academicProfileId: "another" }, { ...b, academicProfileId: a.academicProfileId }]) {
    assert.deepEqual((await sync(other)).progress, mergeLabProgress());
  }
  for (const bad of [null, {}, [], { ...sample, days: new Array(367).fill(1) }, { ...sample, junk: "x".repeat(11000) }]) {
    await assert.rejects(sync(a, bad), { status: 400 });
  }
  assert.deepEqual((await sync(a)).progress, sample);

  // A sync with only current topics must preserve retired ratings, including
  // those from older devices that earned an Expert score offline.
  const ratings = { "cpu.mastery": 2, "bst.standard": 2, "bst.advanced": 3, "paging.expert": 2, "joins.expert": 3 };
  await sync(a, {
    records: { ...ratings, "bst.expert": 3, "heap.play": 3, "cpu.advanced": 1, "bfs.standard": 4 },
    days: [], weekly: { bst: { week: 3000, score: 1 } },
  });
  await sync(a, sample);
  const loaded = (await sync(a)).progress;
  assert.deepEqual(loaded, { ...sample, records: { ...sample.records, ...ratings } });
  assert.equal(labStats(loaded, day).xp, 265);
  assert.deepEqual((await sync(b)).progress, mergeLabProgress());
});

test("only progress and write limits need indexes, and deletion covers historical records", async () => {
  const indexes = [];
  const removed = {};
  const db = { collection: name => ({
    createIndex: (keys, options) => indexes.push({ name, keys, options }),
    deleteMany: filter => { removed[name] = filter; },
  }) };
  await ensureLabIndexes(db);
  assert.deepEqual(indexes, [
    { name: LAB_PROGRESS, keys: { userId: 1, academicProfileId: 1 }, options: { unique: true } },
    { name: "interactiveLabLimits", keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  ]);
  assert.ok(PROFILE_SCOPED_OWNED_COLLECTIONS.includes(LAB_PROGRESS));
  await cleanupLabData(db, a);
  assert.deepEqual(removed.interactiveLabDuels, { players: { $elemMatch: a } });
  assert.deepEqual(removed[LAB_PROGRESS], a);
  await cleanupLabData(db, { userId: a.userId });
  assert.deepEqual(removed.interactiveLabDuels, { players: { $elemMatch: { userId: a.userId } } });
  assert.deepEqual(removed[LAB_PROGRESS], { userId: a.userId });
});

test("a profile with every record earned still fits in one sync request", () => {
  const every = new Proxy({}, { get: () => 3 }), topics = ["stack", "queue", "linked", "sorting", "networks", "search", "cpu"];
  const progress = mergeLabProgress({
    records: every,
    days: Array.from({ length: 366 }, (_, i) => day - i),
    weekly: Object.fromEntries(topics.map(id => [id, { week: 3000, score: 99999 }])),
  }, null, day);
  for (const id of topics) assert.equal(progress.records[id + ".live.3"], 3);
  assert.ok(Buffer.byteLength(JSON.stringify({ progress })) < 10000);
});
