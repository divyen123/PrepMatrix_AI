import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { registerLearningNotebookRoutes } from "./learningNotebookRoutes.js";
import { createLectureFinder, selectLectures } from "./notebookLectures.js";
import { lectureQuery } from "../src/utils/notebookLectures.js";

const video = (id, title, extra = {}) => ({ id, title, channel: "Tutor", duration: "12:34", ...extra });

test("lecture suggestions filter audio, unrelated titles, shorts, duplicates and invalid video IDs", () => {
  const list = [
    video("bad-id", "Stack tutorial in Tamil"),
    video("A1234567890", "Stack in Tamil", { audio: "hi" }),
    video("B1234567890", "Queue in Tamil"),
    video("C1234567890", "Stack in Hindi"),
    video("D1234567890", "Stack in Tamil", { duration: "0:43" }),
    video("E1234567890", "Stack introduction in Tamil"),
    video("E1234567890", "Stack introduction in Tamil"),
    video("F1234567890", "Stack ADT", { audio: "ta" }),
    video("G1234567890", "Stack operations in Tamil"),
  ];
  assert.deepEqual(selectLectures(list, "Stack", "ta").map(({ id }) => id), ["F1234567890", "E1234567890"]);
  assert.deepEqual(selectLectures(list, "Stack", "hi").map(({ id }) => id), ["A1234567890", "C1234567890"]);
  assert.equal(selectLectures(list, "Stack", "en").length, 0);
});

test("public lecture search coalesces lookups and caches each language separately", async () => {
  const urls = [];
  const find = createLectureFinder({ apiKey: "", fetchImpl: async (url) => {
    urls.push(url);
    const videoRenderer = {
      videoId: "a1234567890", title: { runs: [{ text: "Stack in Tamil" }] },
      lengthText: { simpleText: "7:10" }, ownerText: { runs: [{ text: "Teacher" }] },
    };
    const lockupViewModel = {
      contentId: "b1234567890", contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
      metadata: { lockupMetadataViewModel: {
        title: { content: "Stack operations in Tamil" },
        image: { decoratedAvatarViewModel: { a11yLabel: "Go to channel Professor" } },
      } },
      contentImage: { thumbnailViewModel: { overlays: [{
        thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: "10:02" } }] },
      }] } },
    };
    const contents = [{ itemSectionRenderer: { contents: [{ videoRenderer }, { lockupViewModel }] } }];
    const data = { contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents } } } } };
    return new Response("<script>var ytInitialData = " + JSON.stringify(data) + ";</script>");
  } });
  const tamil = () => find("Stack", "Data structures", "ta");
  const [a, b] = await Promise.all([tamil(), tamil()]);
  assert.deepEqual(a, b);
  assert.equal(a[0].id, "a1234567890");
  assert.deepEqual(a[1], { id: "b1234567890", title: "Stack operations in Tamil", channel: "Professor", duration: "10:02" });
  assert.deepEqual(await tamil(), a);
  assert.deepEqual(await find("Stack", "Data structures", "en"), []);
  assert.equal(urls.length, 2);
  assert.equal(urls[0].searchParams.get("search_query"), "Stack Data structures lecture in Tamil");
  assert.equal(lectureQuery("a@example.org https://example.org Stack", "DSA", "en"), "Stack DSA lecture in English");
  assert.equal(lectureQuery("Stack", "DSA", "fr"), "");
});

test("configured search requests embeddable lectures and checks the video's audio language", async () => {
  const find = createLectureFinder({ apiKey: "test", fetchImpl: async (url, options) => {
    assert.equal(options.headers["X-Goog-Api-Key"], "test");
    assert.equal(url.hostname, "www.googleapis.com");
    if (url.pathname.endsWith("/search")) {
      assert.equal(url.searchParams.get("relevanceLanguage"), "hi");
      assert.equal(url.searchParams.get("videoEmbeddable"), "true");
      assert.equal(url.searchParams.get("videoSyndicated"), "true");
      return Response.json({ items: [{ id: { videoId: "a1234567890" } }] });
    }
    return Response.json({ items: [{
      id: "a1234567890", snippet: { defaultAudioLanguage: "hi-IN", title: "Stack", channelTitle: "Teacher" },
      contentDetails: { duration: "PT1H3M9S" },
    }] });
  } });
  assert.deepEqual(await find("Stack", "Data structures", "hi"), [
    { id: "a1234567890", title: "Stack", channel: "Teacher", duration: "1:03:09" },
  ]);
});

test("unavailable YouTube results return an empty list for the search fallback", async () => {
  const find = createLectureFinder({ apiKey: "", fetchImpl: async () => new Response("Unavailable", { status: 503 }) });
  assert.deepEqual(await find("Stack", "DSA", "en"), []);
});

test("the lectures endpoint resolves only a saved topic in the signed-in academic profile", async () => {
  let route;
  const id = new ObjectId();
  const calls = [];
  const app = {
    get(path, handler) { if (path.endsWith("/lectures")) route = handler; },
    post() {}, patch() {}, delete() {},
  };
  registerLearningNotebookRoutes(app, {
    requireAuth: (callback) => callback,
    getDb: async () => ({ collection: () => ({
      findOne: async (filter) => {
        assert.equal(filter.userId, "student");
        assert.equal(String(filter._id), String(id));
        if (filter.academicProfileId !== "student:1") return null;
        return { subjectName: "DSA", chapters: [{ topics: [{ id: "stack", title: "Stack", explanation: "private" }] }] };
      },
    }) }),
    findLectures: async (...args) => { calls.push(args); return []; },
  });
  const req = {
    params: { id: String(id) }, query: { topicId: "stack", language: "ta" },
    user: { _id: "student", academicLevel: "Undergraduate / Bachelor's" }, academicProfileId: "student:1",
  };
  const res = {
    set() {}, status(code) { this.code = code; return this; }, json(data) { return data; },
  };
  assert.deepEqual(await route(req, res), { videos: [] });
  await route({ ...req, academicProfileId: "student:2" }, res);
  assert.equal(res.code, 404);
  await route({ ...req, query: { topicId: "stack", language: "other" } }, res);
  assert.equal(res.code, 400);
  assert.deepEqual(calls, [["Stack", "DSA", "ta"]]);
});
