import assert from "node:assert/strict";
import test from "node:test";
import { academicProfileStorageKey, clearAcademicProfileBrowserData } from "./academicProfileScope.js";
import { readLecturePlayerLayout, saveLecturePlayerLayout } from "./lecturePlayerLayout.js";

function browser() {
  const items = new Map();
  return { localStorage: {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  } };
}

const layout = { left: 145.5, top: 67, width: 512 };

test("lecture layout saves only the floating dimensions for the active profile", () => {
  const runtime = browser();
  assert.equal(readLecturePlayerLayout("profile-a", runtime), null);
  saveLecturePlayerLayout("profile-a", { ...layout, height: 335, videoId: "ignored" }, runtime);
  assert.deepEqual(readLecturePlayerLayout("profile-a", runtime), layout);
  assert.equal(readLecturePlayerLayout("profile-b", runtime), null);
  saveLecturePlayerLayout("profile-a", { ...layout, left: 20 }, runtime);
  assert.deepEqual(readLecturePlayerLayout("profile-a", runtime), { ...layout, left: 20 });
});

test("invalid measurements do not replace a valid layout or break the player", () => {
  const runtime = browser();
  const key = academicProfileStorageKey("profile-b", "notebook-lecture-player");
  saveLecturePlayerLayout("profile-b", layout, runtime);
  saveLecturePlayerLayout("profile-b", { ...layout, width: NaN }, runtime);
  assert.deepEqual(readLecturePlayerLayout("profile-b", runtime), layout);
  for (const bad of ["{", "null", "{}", JSON.stringify({ ...layout, width: 0 }), JSON.stringify({ ...layout, top: "10px" })]) {
    runtime.localStorage.setItem(key, bad);
    assert.equal(readLecturePlayerLayout("profile-b", runtime), null);
  }
});

test("a blocked storage write still remembers the last placement until profile data is cleared", () => {
  const blocked = { get localStorage() { throw new Error("Storage disabled"); } };
  assert.equal(readLecturePlayerLayout("private-profile", blocked), null);
  saveLecturePlayerLayout("private-profile", layout, blocked);
  assert.deepEqual(readLecturePlayerLayout("private-profile", blocked), layout);
  clearAcademicProfileBrowserData("private-profile");
  assert.equal(readLecturePlayerLayout("private-profile", blocked), null);
});
