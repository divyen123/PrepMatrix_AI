import assert from "node:assert/strict";
import test from "node:test";
import { academicProfileStorageKey } from "../academicProfileScope.js";
import { readLiveRun, saveLiveRun } from "./liveSave.js";

const memory = () => { const data = new Map(); return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };
const run = { index: 1, seed: 4, log: [[0, { type: "place", job: 1, core: 0 }]], ticks: 6, rewinds: 1, autoPause: false };

test("an unfinished run is kept per topic and per profile", () => {
  const storage = memory();
  saveLiveRun("student-a", "cpu", run, storage);
  assert.deepEqual(readLiveRun("student-a", "cpu", storage), run);
  assert.equal(readLiveRun("student-a", "stack", storage), null);
  assert.equal(readLiveRun("student-b", "cpu", storage), null);
  // The key carries the profile prefix, so deleting a profile clears its runs.
  assert.deepEqual([...storage.data.keys()], [academicProfileStorageKey("student-a", "lab-live", "cpu")]);
});

test("damaged saves are ignored", () => {
  for (const change of [{ index: 3 }, { seed: -1 }, { ticks: 1e6 }, { ticks: "6" }, { rewinds: null }, { log: {} }, { log: [[0]] }, { log: [[0, null]] }, { log: [["0", {}]] }]) {
    const storage = memory(), key = academicProfileStorageKey("student-c", "lab-live", "queue");
    storage.data.set(key, JSON.stringify({ ...run, ...change }));
    assert.equal(readLiveRun("student-c", "queue", storage), null, JSON.stringify(change));
  }
  const broken = memory();
  broken.data.set(academicProfileStorageKey("student-d", "lab-live", "queue"), "{oops");
  assert.equal(readLiveRun("student-d", "queue", broken), null);
});

test("a run survives in memory when storage is full or there is no profile", () => {
  const full = { getItem: () => null, setItem() { throw new Error("full"); } };
  saveLiveRun("student-e", "search", run, full);
  assert.deepEqual(readLiveRun("student-e", "search", full), run);
  saveLiveRun("", "search", { ...run, seed: 9 });
  assert.equal(readLiveRun("", "search").seed, 9);
});
