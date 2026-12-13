import assert from "node:assert/strict";
import test from "node:test";
import { clearAcademicProfileBrowserData } from "./academicProfileScope.js";
import { lectureEmbedUrl, trackLecturePlayback } from "./lecturePlayback.js";

const videoId = "A1234567890";
const profile = "profile-a";
const origin = "https://example.org";

function browser() {
  const items = new Map();
  const runtime = Object.assign(new EventTarget(), {
    document: new EventTarget(),
    localStorage: {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => items.set(key, value),
      removeItem: (key) => items.delete(key),
    },
    setInterval(tick) { this.tick = tick; return 1; },
    clearInterval() { this.tick = null; },
    setTimeout(fn) { this.onTimeout = fn; return 2; },
    clearTimeout() { this.onTimeout = null; },
  });
  return runtime;
}

function startTime(runtime, id = videoId, owner = profile) {
  return new URL(lectureEmbedUrl(owner, id, origin, runtime)).searchParams.get("start");
}

async function openPlayer(runtime) {
  const video = { id: videoId, state: -1, time: 0 };
  class Player {
    constructor(frame, { events }) {
      video.ready = () => events.onReady({ target: this });
      video.change = (state) => {
        video.state = state;
        events.onStateChange({ data: state, target: this });
      };
    }
    getVideoUrl() { return "https://www.youtube.com/watch?v=" + video.id; }
    getPlayerState() { return video.state; }
    getCurrentTime() { return video.time; }
    loadVideoById(id, time) { video.id = id; video.time = time; video.change(1); }
    destroy() { video.destroyed = true; }
  }
  const frame = { src: lectureEmbedUrl(profile, videoId, origin, runtime) };
  video.close = trackLecturePlayback(frame, profile, videoId, {
    runtime, loadApi: async () => ({ Player }), onStalled: (action) => { video.startOver = action; },
  });
  await Promise.resolve();
  video.ready();
  return video;
}

test("the lecture resumes from the last watched second, including a rewind before closing", async () => {
  const runtime = browser();
  const video = await openPlayer(runtime);
  assert.equal(startTime(runtime), null);
  video.change(1);
  video.time = 120.8;
  runtime.tick();
  assert.equal(startTime(runtime), "120");
  video.time = 128;
  video.change(2);
  assert.equal(runtime.tick, null);
  assert.equal(startTime(runtime), "128");
  video.change(1);
  video.time = 47.9;
  video.close();
  assert.equal(video.destroyed, true);
  assert.equal(runtime.tick, null);
  assert.equal(startTime(runtime), "47");
  assert.equal(startTime(runtime, "B1234567890"), null);
  assert.equal(startTime(runtime, videoId, "profile-b"), null);
});

test("page exits save progress, a closed loading player preserves it, and finishing clears it", async () => {
  const runtime = browser();
  const video = await openPlayer(runtime);
  video.change(1);
  video.time = 75;
  runtime.dispatchEvent(new Event("pagehide"));
  assert.equal(startTime(runtime), "75");
  video.close();
  (await openPlayer(runtime)).close();
  assert.equal(startTime(runtime), "75");
  const resumed = await openPlayer(runtime);
  resumed.change(1);
  resumed.time = 320;
  resumed.change(0);
  resumed.close();
  assert.equal(startTime(runtime), null);
});

test("a related video cannot overwrite the original lecture position", async () => {
  const runtime = browser();
  const video = await openPlayer(runtime);
  video.change(1);
  video.time = 38;
  video.change(2);
  video.id = "B1234567890";
  video.change(1);
  video.time = 10;
  video.close();
  assert.equal(startTime(runtime), "38");
});

test("a stalled seek keeps the saved point unless the viewer chooses to start over", async () => {
  const runtime = browser();
  const original = await openPlayer(runtime);
  original.change(1);
  original.time = 145;
  original.close();

  const delayed = await openPlayer(runtime);
  delayed.change(3);
  runtime.onTimeout();
  assert.equal(typeof delayed.startOver, "function");
  delayed.close();
  assert.equal(startTime(runtime), "145");

  const retry = await openPlayer(runtime);
  runtime.onTimeout();
  retry.startOver();
  assert.equal(retry.startOver, null);
  assert.equal(retry.state, 1);
  assert.equal(startTime(runtime), null);
  retry.close();
});

test("a closed player ignores an API that loads late", async () => {
  const runtime = browser();
  let created = false;
  class Player { constructor() { created = true; } }
  const close = trackLecturePlayback({}, profile, videoId, { runtime, loadApi: async () => ({ Player }) });
  close();
  await Promise.resolve();
  assert.equal(created, false);
});

test("blocked storage supports resuming until the profile is cleared", async () => {
  const runtime = browser();
  Object.defineProperty(runtime, "localStorage", { get() { throw new Error("blocked"); } });
  const video = await openPlayer(runtime);
  video.change(1);
  video.time = 32;
  video.close();
  assert.equal(startTime(runtime), "32");
  clearAcademicProfileBrowserData(profile);
  assert.equal(startTime(runtime), null);
});
