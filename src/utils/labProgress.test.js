import assert from "node:assert/strict";
import test from "node:test";
import {
  ARCADE_AWARDS, ARCADE_KEYS, awardLab, labStats, mergeLabProgress, readLabProgress, saveLabProgress,
} from "./labProgress.js";

const calendar = { day: 21000, week: 3000 };

test("each arcade game earns XP once per difficulty and keeps its best star count", () => {
  assert.equal(ARCADE_KEYS.length, 48);
  assert.deepEqual(ARCADE_AWARDS, { standard: 20, advanced: 35, expert: 50 });
  let progress = mergeLabProgress();
  const next = labStats(progress, calendar.day).next;
  for (const key of ARCADE_KEYS) {
    const [id, mode] = key.split(".");
    const before = labStats(progress, calendar.day).xp;
    for (const stars of [1, 3, 2]) {
      progress = awardLab(progress, { id, mode, stars }, calendar);
      assert.equal(labStats(progress, calendar.day).xp, before + ARCADE_AWARDS[mode]);
    }
    assert.equal(progress.records[key], 3);
  }
  assert.deepEqual(labStats(progress, calendar.day), { next, stars: 144, xp: 1590, level: 11, streak: 0 });
});

test("arcade awards reject invalid ratings, mission modes, weekly scores and daily bonuses", () => {
  const empty = mergeLabProgress();
  for (const [id, mode, stars] of [
    ["bogus", "standard", 3], ["stack", "advanced", 2], ["heap", "mastery", 3], ["bst", "duel", 1],
    ["hash", "standard", 0], ["trie", "advanced", 4], ["union", "advanced", "3"], ["bfs", "standard", 1.5],
    ["bst", "expert", 3], ["dispatch", "play", 3], ["locks", "duel", 2],
  ]) {
    assert.equal(awardLab(empty, { id, mode, stars, score: 1 }, calendar), empty);
  }
  const progress = awardLab(empty, { id: "heap", mode: "standard", stars: 1, daily: true }, calendar);
  assert.deepEqual(progress, { records: { "heap.standard": 1 }, days: [], weekly: {} });
});

test("older browser saves and offline arcade results merge without changing mission recommendations", () => {
  const storageData = new Map();
  const storage = { getItem: k => storageData.get(k), setItem: (k, v) => storageData.set(k, v) };
  const legacy = {
    records: { "cpu.play": 2, "linked.challenge": 3 },
    days: [calendar.day], weekly: { cpu: { week: calendar.week, score: 7 } },
  };
  saveLabProgress("student-a", legacy, storage);
  const cached = readLabProgress("student-a", storage);
  const offline = awardLab(cached, { id: "hash", mode: "standard", stars: 3 }, calendar);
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
