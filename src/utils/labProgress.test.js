import assert from "node:assert/strict";
import test from "node:test";
import {
  AWARDS, LIVE_XP, awardLab, labStats, liveKey, liveStars, mergeLabProgress, readLabProgress, saveLabProgress,
} from "./labProgress.js";

const calendar = { day: 21000, week: 3000 };

test("active lab modes award XP once and keep the highest star count", () => {
  let progress = mergeLabProgress();
  for (const [mode, xp] of Object.entries(AWARDS)) {
    const before = labStats(progress, calendar.day).xp;
    for (const stars of [1, 3, 2]) {
      progress = awardLab(progress, { id: "stack", mode, stars }, calendar);
      assert.equal(labStats(progress, calendar.day).xp, before + xp);
    }
    assert.equal(progress.records["stack." + mode], 3);
  }
  const stats = labStats(progress, calendar.day);
  assert.equal(stats.xp, 90);
  assert.equal(stats.stars, 9);
  assert.equal(stats.level, 1);
  assert.notEqual(stats.next.id, "stack");
});

test("retired mastery scores still count, but only current activities can be recommended or completed", () => {
  const empty = mergeLabProgress();
  const legacy = mergeLabProgress({ records: { "stack.mastery": 3 } });
  const stats = labStats(legacy, calendar.day);
  assert.equal(stats.xp, 60);
  assert.equal(stats.stars, 3);
  assert.deepEqual(stats.next, labStats(empty, calendar.day).next);
  assert.equal(awardLab(empty, { id: "stack", mode: "mastery", stars: 3, daily: true }, calendar), empty);
  const cleared = mergeLabProgress({ records: { "stack.play": 1, "stack.code": 3, "stack.challenge": 2 } });
  assert.deepEqual(labStats(cleared, calendar.day).next, { id: "queue", mode: "play", completed: 0 });
  assert.equal(labStats(mergeLabProgress(cleared, legacy), calendar.day).level, 2);
});

test("retired games and invalid mission results cannot earn XP, streaks or weekly scores", () => {
  const empty = mergeLabProgress();
  for (const [id, mode, stars] of [
    ["bst", "standard", 3], ["paging", "advanced", 2], ["locks", "expert", 3],
    ["stack", "advanced", 2], ["heap", "mastery", 3], ["bst", "duel", 1],
    ["cpu", "play", 0], ["queue", "code", 4], ["search", "challenge", "3"], ["linked", "mastery", 1.5],
  ]) {
    assert.equal(awardLab(empty, { id, mode, stars, score: 1, daily: true }, calendar), empty);
  }
});

test("older browser saves keep past ratings without changing mission recommendations", () => {
  const storageData = new Map();
  const storage = { getItem: k => storageData.get(k), setItem: (k, v) => storageData.set(k, v) };
  const legacy = {
    records: { "cpu.play": 2, "linked.challenge": 3 },
    days: [calendar.day], weekly: { cpu: { week: calendar.week, score: 7 } },
  };
  saveLabProgress("student-a", { ...legacy, records: { ...legacy.records, "hash.standard": 3 } }, storage);
  const offline = readLabProgress("student-a", storage);
  const remote = { records: { "hash.standard": 1, "hash.advanced": 2, "cpu.play": 3 } };
  const merged = mergeLabProgress(offline, remote, calendar.day);
  assert.deepEqual(merged, mergeLabProgress(remote, offline, calendar.day));
  assert.deepEqual(merged, mergeLabProgress(merged, legacy, calendar.day));
  assert.deepEqual(merged.records, { ...legacy.records, "cpu.play": 3, "hash.standard": 3, "hash.advanced": 2 });
  assert.deepEqual(merged.weekly, legacy.weekly);
  const before = labStats(legacy, calendar.day);
  assert.deepEqual(labStats(merged, calendar.day), { ...before, xp: 115, stars: 11 });
  saveLabProgress("student-a", merged, storage);
  assert.deepEqual(readLabProgress("student-a", storage), merged);
  assert.deepEqual(readLabProgress("student-b", storage), mergeLabProgress());
});

test("live games award each level once, keep the best stars and never count as the daily challenge", () => {
  let progress = mergeLabProgress();
  LIVE_XP.forEach((xp, variant) => {
    const before = labStats(progress, calendar.day).xp;
    for (const stars of [2, 3, 1]) {
      progress = awardLab(progress, { id: "queue", mode: "live", variant, stars, daily: true }, calendar);
      assert.equal(labStats(progress, calendar.day).xp, before + xp);
    }
  });
  assert.deepEqual(liveStars(progress.records, "queue"), [3, 3, 3]);
  assert.deepEqual(liveStars(progress.records, "stack"), [0, 0, 0]);
  assert.deepEqual(progress.days, []);
  assert.deepEqual(mergeLabProgress(progress, { records: { [liveKey("queue", 2)]: 1 } }).records, progress.records);
  // Live stars stay separate from missions, so they never unlock or hide one.
  assert.deepEqual(labStats(progress, calendar.day).next, labStats(mergeLabProgress(), calendar.day).next);
  for (const bad of [{ variant: 3 }, { variant: -1 }, { variant: "1" }, { stars: 0 }, { stars: 4 }, { scenario: "x" }, { algorithm: "quick" }, { id: "bst" }, { id: "toString" }]) {
    assert.equal(awardLab(progress, { id: "cpu", mode: "live", variant: 0, stars: 3, ...bad }, calendar), progress);
  }
});
