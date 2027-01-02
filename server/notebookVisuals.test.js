import assert from "node:assert/strict";
import test from "node:test";
import { LEARNING_PRIVACY_CONSENT_VERSION } from "../src/utils/learningPrivacyConsent.js";
import { registerLearningNotebookRoutes } from "./learningNotebookRoutes.js";
import {
  buildNotebookVisualPrompts,
  buildNotebookVisualSchema,
  includedVisualRequests,
  readNotebookVisuals,
} from "./notebookVisuals.js";
import { SAMPLE_VISUALS, visualItem } from "./test-fixtures/sampleVisuals.js";

const NOTEBOOK_ID = "507f1f77bcf86cd799439011";
const PROFILE_ID = "legacy:user-1:profile-a";
const QUOTA = { limit: 100, remaining: 99, resetAt: "2027-02-01T00:00:00.000Z" };

// Saved notebooks give each topic an id that starts with its chapter's.
const topicsNamed = (count, text = "How it works.") => Array.from({ length: count }, (_, index) => ({
  id: `chapter-1-topic-${index + 1}`, title: `Topic ${index + 1}`, explanation: `${text} (${index + 1})`, keyPoints: ["Point one"],
}));

// The AI fills every field of the strict schema, used or not.
const described = (topicId, kind = "steps", extra = {}) => ({
  tip: "", items: [], columns: [], rows: [], expression: "", resultLabel: "", resultUnit: "", variables: [],
  ...SAMPLE_VISUALS[kind], ...extra, topicId,
});
const groqAnswer = (visuals) => ({
  ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ visuals }) } }] }),
});
const providerFailure = (status) => ({
  ok: false, status, headers: { get: () => null }, json: async () => ({ error: { code: "server_error", message: "Down" } }),
});
const askedTopics = (body) => JSON.parse(body.messages[1].content.split("Topics (study data): ")[1]).map((topic) => topic.topicId);

function readPath(record, path) {
  return path.split(".").reduce((value, key) => value?.[key], record);
}

function memoryCollection(document) {
  const state = { document, updates: [] };
  const matches = (filter) => state.document && Object.entries(filter).every(([path, wanted]) => {
    const value = readPath(state.document, path);
    return wanted?.$gt === undefined ? String(value) === String(wanted) : value > wanted.$gt;
  });
  const apply = (update) => {
    state.updates.push(update);
    const next = structuredClone(state.document);
    const write = (path, change) => {
      const keys = path.split(".");
      const parent = keys.slice(0, -1).reduce((value, key) => (value[key] ??= {}), next);
      parent[keys.at(-1)] = change(parent[keys.at(-1)]);
    };
    for (const [path, value] of Object.entries(update.$set || {})) write(path, () => value);
    for (const [path, value] of Object.entries(update.$inc || {})) write(path, (current = 0) => current + value);
    state.document = next;
  };
  return {
    state,
    findOne: async (filter) => (matches(filter) ? structuredClone(state.document) : null),
    updateOne: async (filter, update) => {
      if (!matches(filter)) return { matchedCount: 0 };
      apply(update);
      return { matchedCount: 1 };
    },
    findOneAndUpdate: async (filter, update) => {
      if (!matches(filter)) return null;
      apply(update);
      return structuredClone(state.document);
    },
  };
}

function createHarness({ answer, commit, gemini = false, reserve, topics = topicsNamed(7), ...notebook } = {}) {
  const routes = new Map();
  const app = {};
  for (const method of ["get", "post", "patch", "delete"]) {
    app[method] = (path, handler) => routes.set(`${method.toUpperCase()} ${path}`, handler);
  }
  const collection = memoryCollection({
    _id: NOTEBOOK_ID, userId: "user-1", academicProfileId: PROFILE_ID, title: "Data structures", subjectName: "Data structures",
    chapters: [{ id: "chapter-1", title: "Basics", topics }], sources: [],
    createdAt: new Date("2026-12-01T00:00:00.000Z"), updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...notebook,
  });
  const quota = { reserve: [], commit: [], refund: [] };
  const requests = [];
  registerLearningNotebookRoutes(app, {
    aiQuota: {
      async reserve(input) {
        quota.reserve.push(input);
        return reserve?.(input) ?? { state: "reserved", eventId: "event-1", reservationToken: "token-1", cost: 1, quota: QUOTA };
      },
      async commit(input) {
        quota.commit.push(input);
        return commit?.(input) ?? { quota: QUOTA };
      },
      async refund(input) {
        quota.refund.push(input);
        return { refunded: true, quota: QUOTA };
      },
      responseHeaders: (_quota, cost) => ({ "X-AI-Credit-Cost": cost }),
    },
    assertProfileWritable: async () => ({}),
    withProfileWriteFence: async (_db, _req, write) => write(),
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      requests.push(body);
      return answer ? answer(body, requests.length) : groqAnswer(askedTopics(body).map((id) => described(id)));
    },
    getDb: async () => ({ collection: () => collection }),
    getGeminiConfigStatus: () => ({ available: gemini, apiKey: "gemini-key" }),
    getGroqConfigStatus: () => ({ available: !gemini, apiKey: "groq-key" }),
    groqLearningModel: "openai/gpt-oss-120b",
    now: () => new Date("2026-12-02T00:00:00.000Z"),
    requireAuth: (handler) => (req, res) => handler(Object.assign(req, { academicProfileId: PROFILE_ID }), res),
  });
  const call = async (route, body) => {
    const res = {
      statusCode: 200, headers: {}, body: null,
      set(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; },
    };
    await routes.get(route)({
      body, params: { id: NOTEBOOK_ID }, headers: { "idempotency-key": "018f47d2-8f0b-4b62-9d2e-111111111111" },
      user: { _id: "user-1", academicLevel: "Undergraduate / Bachelor's", degree: "B.Tech", department: "IT" },
    }, res);
    return res;
  };
  return {
    collection, quota, requests,
    saved: () => collection.state.document,
    teachBack: (body = {}) => call("POST /api/learning-notebooks/:id/teach-back", {
      privacyConsent: { accepted: true, version: LEARNING_PRIVACY_CONSENT_VERSION },
      topicId: "chapter-1-topic-1", transcript: "I can explain the first step.", ...body,
    }),
    draw: (body = {}) => call("POST /api/learning-notebooks/:id/visuals", {
      privacyConsent: { accepted: true, version: LEARNING_PRIVACY_CONSENT_VERSION }, ...body,
    }),
    patch: (notebookPatch) => call("PATCH /api/learning-notebooks/:id", { notebook: notebookPatch }),
  };
}

test("teach-back checks consent, profile ownership, topic and transcript before spending credits", async () => {
  const harness = createHarness();
  assert.equal((await harness.teachBack({ privacyConsent: null })).statusCode, 428);
  assert.equal((await harness.teachBack({ topicId: "missing" })).statusCode, 404);
  assert.equal((await harness.teachBack({ transcript: " " })).statusCode, 400);
  assert.equal((await harness.teachBack({ transcript: "a".repeat(5001) })).statusCode, 400);
  harness.saved().academicProfileId = "another-profile";
  assert.equal((await harness.teachBack()).statusCode, 404);
  assert.equal(harness.quota.reserve.length, 0);
  assert.equal(harness.requests.length, 0);
});

test("teach-back reviews only the selected topic and saves feedback without the transcript", async () => {
  const feedback = { covered: ["First step"], missing: ["Second step"], corrections: [], followUp: "What follows?" };
  const harness = createHarness({ answer: () => ({
    ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(feedback) } }] }),
  }) });
  const before = structuredClone(harness.saved());
  const response = await harness.teachBack();
  assert.equal(response.statusCode, 200, JSON.stringify(response.body));
  assert.deepEqual(response.body.feedback, feedback);
  const body = JSON.parse(harness.requests[0].messages[1].content);
  assert.equal(body.topic, "Topic 1");
  assert.match(body.reference, /Point one/u);
  assert.equal(body.transcript, "I can explain the first step.");
  assert.equal(harness.quota.reserve[0].feature, "teach_back");
  assert.deepEqual(harness.quota.commit[0].replayPayload, response.body);
  assert.equal(JSON.stringify(response.body).includes(body.transcript), false);
  assert.deepEqual(harness.saved(), before);
});

test("teach-back refunds when the provider returns unusable feedback", async () => {
  const harness = createHarness({ answer: () => groqAnswer([]) });
  const response = await harness.teachBack();
  assert.ok(response.statusCode >= 400);
  assert.equal(harness.quota.refund.length, 1);
  assert.equal(harness.quota.commit.length, 0);
});

test("asks for one visual per topic in a strict format every provider can follow", () => {
  const topics = topicsNamed(2);
  const check = (schema) => {
    if (schema.type === "object") {
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual(schema.required, Object.keys(schema.properties));
      Object.values(schema.properties).forEach(check);
    } else if (schema.type === "array") check(schema.items);
  };
  const schema = buildNotebookVisualSchema(topics);
  check(schema);
  assert.deepEqual(schema.properties.visuals.items.properties.topicId.enum, ["chapter-1-topic-1", "chapter-1-topic-2"]);
  assert.equal(schema.properties.visuals.minItems, 2);

  const prompts = buildNotebookVisualPrompts({ learnerContext: { promptText: "Exact school class: Class 9." }, subjectName: "Physics", topics });
  assert.match(prompts.systemPrompt, /Exact school class: Class 9\./u);
  assert.match(prompts.userPrompt, /"topicId":"chapter-1-topic-2","title":"Topic 2","text":"How it works\. \(2\)"/u);
  assert.doesNotMatch(prompts.userPrompt, /different visual/u);
  const again = buildNotebookVisualPrompts({ current: SAMPLE_VISUALS.cycle, subjectName: "Physics", topics });
  assert.match(again.userPrompt, /different visual than their current one: \{"kind":"cycle","title":"Process states"\}/u);
});

test("keeps only the visuals that were asked for and can be drawn", () => {
  const topics = topicsNamed(3);
  const visuals = readNotebookVisuals({ visuals: [
    described("chapter-1-topic-1", "formula"), described("chapter-1-topic-2", "steps", { items: [visualItem("Only one")] }), described("elsewhere"), null,
  ] }, topics);
  assert.deepEqual(Object.keys(visuals), ["chapter-1-topic-1"]);
  assert.equal(visuals["chapter-1-topic-1"].kind, "formula");
  for (const value of [null, {}, { visuals: "none" }, []]) assert.deepEqual(readNotebookVisuals(value, topics), {});
});

test("a new notebook draws all its topics without spending credits", async () => {
  const harness = createHarness({ visualRequestsLeft: includedVisualRequests(7) });
  const counts = [];
  for (let round = 0; round < 4; round += 1) {
    const res = await harness.draw();
    assert.equal(res.statusCode, 200);
    counts.push([Object.keys(res.body.topicVisuals).length, res.body.visualRequestsLeft]);
  }
  // Seven topics need three requests; asking again costs nothing and calls nobody.
  assert.deepEqual(counts, [[3, 4], [6, 3], [7, 2], [7, 2]]);
  assert.deepEqual(harness.requests.map(askedTopics), [["chapter-1-topic-1", "chapter-1-topic-2", "chapter-1-topic-3"], ["chapter-1-topic-4", "chapter-1-topic-5", "chapter-1-topic-6"], ["chapter-1-topic-7"]]);
  assert.equal(harness.quota.reserve.length, 0);
  assert.equal(harness.saved().topicVisuals["chapter-1-topic-7"].title, "Enqueue");
  // Drawing is not studying, so the notebook keeps its place in the history.
  assert.equal(harness.saved().updatedAt.toISOString(), "2026-12-01T00:00:00.000Z");
});

test("an older notebook spends one credit, once, and only when the learner agreed", async () => {
  const harness = createHarness();
  const refused = await harness.draw();
  assert.equal(refused.statusCode, 409);
  assert.equal(refused.body.code, "LEARNING_VISUALS_CREDIT_NEEDED");
  assert.equal(harness.requests.length, 0);

  const first = await harness.draw({ useCredit: true });
  assert.equal(first.statusCode, 200);
  assert.equal(first.body.visualRequestsLeft, includedVisualRequests(4));
  assert.equal(first.headers["X-AI-Credit-Cost"], "1");
  const second = await harness.draw({ useCredit: true });
  assert.equal(Object.keys(second.body.topicVisuals).length, 6);
  assert.deepEqual(harness.quota.reserve.map(({ feature }) => feature), ["notebook_visuals"]);
  assert.equal(harness.quota.commit.length, 1);
});

test("drawing one topic again costs a credit and leaves the others alone", async () => {
  const topicVisuals = { "chapter-1-topic-1": SAMPLE_VISUALS.cycle, "chapter-1-topic-2": SAMPLE_VISUALS.steps };
  const harness = createHarness({
    topicVisuals, visualRequestsLeft: 2, answer: () => groqAnswer([described("chapter-1-topic-1", "comparison")]),
  });
  assert.equal((await harness.draw({ topicId: "chapter-1-topic-1" })).statusCode, 409);
  const res = await harness.draw({ topicId: "chapter-1-topic-1", useCredit: true });
  assert.equal(res.body.topicVisuals["chapter-1-topic-1"].kind, "comparison");
  assert.equal(res.body.topicVisuals["chapter-1-topic-2"].kind, "steps");
  assert.equal(res.body.visualRequestsLeft, 2);
  assert.match(harness.requests[0].messages[1].content, /"kind":"cycle"/u);
  assert.equal(harness.quota.commit.length, 1);

  const repeated = createHarness({ topicVisuals, reserve: () => ({ state: "replay", cost: 1, quota: QUOTA }) });
  assert.equal((await repeated.draw({ topicId: "chapter-1-topic-1", useCredit: true })).body.topicVisuals["chapter-1-topic-1"].kind, "cycle");
  assert.equal(repeated.requests.length, 0);
});

test("draws with Gemini too", async () => {
  const harness = createHarness({
    gemini: true, visualRequestsLeft: 4,
    answer: () => ({
      ok: true, status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ visuals: [described("chapter-1-topic-3", "formula")] }) }] } }] }),
    }),
  });
  const res = await harness.draw();
  assert.equal(res.body.topicVisuals["chapter-1-topic-3"].kind, "formula");
  const [request] = harness.requests;
  assert.match(request.systemInstruction.parts[0].text, /one small interactive visual/u);
  assert.match(request.contents[0].parts[0].text, /chapter-1-topic-3/u);
  assert.equal(request.generationConfig.responseJsonSchema.properties.visuals.type, "array");
});

test("a provider that is down costs the learner nothing", async () => {
  const included = createHarness({ visualRequestsLeft: 4, answer: () => providerFailure(401) });
  const failed = await included.draw();
  assert.ok(failed.statusCode >= 500, String(failed.statusCode));
  assert.equal(included.saved().visualRequestsLeft, 4);
  assert.equal(included.saved().topicVisuals, undefined);

  const paid = createHarness({ answer: () => providerFailure(401) });
  const refunded = await paid.draw({ useCredit: true });
  assert.equal(refunded.body.creditsRefunded, true);
  assert.equal(paid.quota.refund.length, 1);
  assert.equal(paid.quota.commit.length, 0);
});

test("an unusable answer is tried with the next model, and never saved", async () => {
  const useless = groqAnswer([described("chapter-1-topic-1", "steps", { items: [] })]);
  const rescued = createHarness({
    visualRequestsLeft: 4,
    answer: (body) => (body.model === "openai/gpt-oss-20b" ? groqAnswer([described("chapter-1-topic-2")]) : useless),
  });
  const res = await rescued.draw();
  assert.deepEqual(Object.keys(res.body.topicVisuals), ["chapter-1-topic-2"]);

  const harness = createHarness({ visualRequestsLeft: 4, answer: () => useless });
  const failed = await harness.draw();
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.body.code, "LEARNING_OUTPUT_INVALID");
  assert.equal(harness.saved().visualRequestsLeft, 3);
  assert.equal(harness.saved().topicVisuals, undefined);
});

test("needs consent, and a notebook and topic that belong to the learner", async () => {
  const harness = createHarness({ visualRequestsLeft: 4 });
  const consent = await harness.draw({ privacyConsent: { accepted: true, version: "old" } });
  assert.equal(consent.statusCode, 428);
  assert.equal(consent.body.code, "LEARNING_PRIVACY_CONSENT_REQUIRED");
  assert.equal((await harness.draw({ topicId: "chapter-1-topic-99", useCredit: true })).statusCode, 404);
  for (const other of [{ userId: "user-2" }, { academicProfileId: "legacy:user-1:profile-b" }, { artifactKind: "placement-workspace" }]) {
    assert.equal((await createHarness({ visualRequestsLeft: 4, ...other }).draw()).statusCode, 404, JSON.stringify(other));
  }
  assert.equal(harness.requests.length, 0);
});

test("fits the largest topics in any script inside the free provider limit", async () => {
  const text = "स्टैक में अंतिम वस्तु पहले निकलती है। ".repeat(200);
  const topics = topicsNamed(3, text).map((topic) => ({
    ...topic, title: text.slice(0, 170), keyPoints: Array(12).fill(text.slice(0, 430)), examples: [text.slice(0, 1_200)],
    subtopics: Array.from({ length: 8 }, (_, index) => ({ title: `Part ${index} ${text.slice(0, 120)}`, explanation: text })),
  }));
  const harness = createHarness({ topics, visualRequestsLeft: 3 });
  const res = await harness.draw();
  assert.equal(res.statusCode, 200);
  assert.ok(harness.requests[0].max_completion_tokens >= 3_000, String(harness.requests[0].max_completion_tokens));
  assert.doesNotMatch(harness.requests[0].messages[1].content, /\uFFFD/u);
});

test("saving progress never changes the visuals or what is left to draw", async () => {
  const topicVisuals = { "chapter-1-topic-1": SAMPLE_VISUALS.cycle };
  const harness = createHarness({ topicVisuals, visualRequestsLeft: 2 });
  const res = await harness.patch({ pinned: true, topicVisuals: { "chapter-1-topic-1": SAMPLE_VISUALS.steps }, visualRequestsLeft: 900 });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.notebook.pinned, true);
  assert.equal(res.body.notebook.topicVisuals["chapter-1-topic-1"].kind, "cycle");
  assert.equal(res.body.notebook.visualRequestsLeft, 2);
  const [{ $set: written }] = harness.collection.state.updates;
  assert.equal(written.pinned, true);
  assert.equal("topicVisuals" in written || "visualRequestsLeft" in written, false);
});
