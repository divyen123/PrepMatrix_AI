import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { createAiSettings, isPersonalAiRequest } from "./aiSettings.js";
import {
  appGeminiConfig, buildAiCatalog, completionConfig, completionModel, completionUrl, listPersonalModels, visionOptions,
} from "./aiProviders.js";
import { createCodeReviewProvider } from "./codeMatrixReview.js";
import { requestGroqJson } from "./examRoutes.js";

const secret = randomBytes(32).toString("base64");
const apiKey = "gsk_synthetic_test_key_1234";
const personal = { source: "personal", provider: "groq", model: "text-model", apiKey };
const defaults = { chat: "openai/gpt-oss-20b", vision: "vision-model", gemini: "gemini-main" };
const catalog = env => buildAiCatalog({
  groq: { available: true, ...defaults, learning: ["big", defaults.chat], review: defaults.vision },
  gemini: { available: appGeminiConfig(env).available, learning: [defaults.gemini, "gemini-backup"], review: "gemini-backup" },
  code: { available: true, model: defaults.chat },
  transcriptionModel: "whisper",
});
const goodResponse = () => Response.json({ data: [
  { id: "text-model" }, { id: "text-model" }, { id: "vision-model" }, { id: defaults.chat },
  { id: "inactive", active: false }, { id: "whisper" }, { id: apiKey },
] });

async function setup(t, { env = { AI_KEY_ENCRYPTION_SECRET: secret }, fetchImpl = goodResponse } = {}) {
  const user = { _id: "user-1", age: 21 };
  const calls = [];
  let checks = 0;
  const db = {
    collection: name => name === "aiKeyChecks" ? {
      findOneAndUpdate: async () => ({ count: ++checks }),
    } : {
      updateOne: async (filter, update) => {
        assert.equal(filter._id, user._id);
        const expected = user.aiSettings?.revision ?? { $exists: false };
        assert.deepEqual(filter["aiSettings.revision"], expected);
        user.aiSettings = update.$set.aiSettings;
        return { matchedCount: 1 };
      },
    },
  };
  const settings = createAiSettings({
    getDb: async () => db, models: catalog(env), env, visionModel: defaults.vision,
    fetchImpl: (...args) => { calls.push(args); return fetchImpl(...args); },
  });
  const app = express();
  app.use(express.json());
  settings.register(app, handler => (req, res) => {
    req.user = structuredClone(user);
    return handler(req, res);
  }, (_req, _res, next) => next());
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  async function request(method = "GET", body, status = 200) {
    const path = method === "POST" ? "/api/ai/settings/verify" : "/api/ai/settings";
    const response = await fetch("http://127.0.0.1:" + server.address().port + path, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(response.status, status);
    const payload = await response.text();
    assert.ok(!payload.includes(apiKey) && !payload.includes("encrypted") && !payload.includes(secret));
    return JSON.parse(payload);
  }
  return { request, user, settings, calls };
}

function run(settings, user, source, handler = () => assert.fail("unexpected AI call")) {
  const res = { set() {}, status(status) { this.statusCode = status; return this; }, json(data) { return data; } };
  return settings.run({ user, headers: { "x-ai-source": source } }, res, handler);
}

test("paused Gemini stays visible, rejects selection and skips stale app preferences even when the server has a key", async t => {
  const env = { AI_KEY_ENCRYPTION_SECRET: secret, GEMINI_API_KEY: "app-gemini" };
  const gemini = appGeminiConfig(env);
  assert.equal(gemini.available, false);
  assert.equal(gemini.apiKey, null);
  assert.equal(appGeminiConfig({ ...env, AI_APP_GEMINI_ENABLED: "false" }).available, false);
  assert.equal(appGeminiConfig({ AI_APP_GEMINI_ENABLED: "true" }).available, false);
  const { request, calls, settings, user } = await setup(t, { env });
  const preferred = { source: "app", provider: "gemini", model: "gemini-backup" };
  user.aiSettings = { ...preferred, revision: "before-pause" };
  const info = await request();
  assert.equal(info.provider, "");
  assert.equal(info.model, "");
  assert.equal(info.geminiPersonalAllowed, false);
  assert.deepEqual(info.models.filter(m => m.provider === "gemini").map(m => [m.id, m.available]), [
    ["gemini-main", false], ["gemini-backup", false],
  ]);
  const groq = info.models.find(m => m.id === "big");
  assert.ok(groq.available && groq.roles.includes("Learning default"));
  for (const model of ["gemini-main", "gemini-backup"]) {
    assert.equal((await request("PUT", { ...preferred, model }, 400)).code, "AI_SETTINGS_MODEL");
  }
  const config = run(settings, user, "app", req =>
    completionConfig(req.aiPreferences, { available: true, apiKey: "app-groq" }, gemini, defaults));
  assert.equal(config.provider, "groq");
  assert.equal(config.apiKey, "app-groq");
  assert.equal(user.aiSettings.model, preferred.model);
  assert.equal(calls.length, 0);
});

test("enabling app Gemini restores its model and fallback list independently of personal keys", async t => {
  const env = { AI_KEY_ENCRYPTION_SECRET: secret, AI_APP_GEMINI_ENABLED: "true", GEMINI_API_KEY: "app-gemini" };
  const { request, calls } = await setup(t, { env });
  const info = await request();
  assert.equal(info.source, "app");
  assert.equal(info.model, "");
  assert.equal(info.key, null);
  assert.equal(info.geminiPersonalAllowed, false);
  assert.deepEqual(info.models.find(m => m.id === defaults.chat).roles,
    ["Chat default", "Exam fallback", "Learning fallback", "Code review"]);
  assert.deepEqual(info.models.find(m => m.id === "gemini-backup").roles, ["Learning fallback", "Review"]);
  const app = { source: "app", provider: "gemini", model: "gemini-backup" };
  const selected = await request("PUT", app);
  assert.equal(selected.model, app.model);
  assert.equal(completionConfig(selected, {}, appGeminiConfig(env), defaults).apiKey, "app-gemini");
  await request("PUT", { source: "app", provider: "groq", model: "whisper" }, 400);
  await request("PUT", { ...app, model: "untrusted" }, 400);
  assert.equal((await request()).model, app.model);
  assert.equal(calls.length, 0);
});

test("verification is temporary, save verifies again, switching back retains a masked key, removal deletes it", async t => {
  const { request, user, calls } = await setup(t);
  const verified = await request("POST", personal);
  assert.deepEqual(verified.models.map(m => m.id), ["text-model", "vision-model", defaults.chat]);
  assert.equal(user.aiSettings, undefined);
  const saved = await request("PUT", personal);
  assert.equal(saved.key.last4, "1234");
  assert.ok(user.aiSettings.credential.encrypted);
  assert.equal(JSON.stringify(user).includes(apiKey), false);
  assert.equal(calls.length, 2);
  for (const [url, options] of calls) {
    assert.equal(url, "https://api.groq.com/openai/v1/models");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer " + apiKey);
  }
  const switched = await request("PUT", { source: "app" });
  assert.deepEqual(switched.key, saved.key);
  const resumed = await request("PUT", { source: "personal", provider: "groq" });
  assert.equal(resumed.model, "");
  const replacement = await request("PUT", { ...personal, apiKey: apiKey + "5678", revision: resumed.revision });
  assert.equal(replacement.key.last4, "5678");
  assert.equal((await request("DELETE", { revision: resumed.revision }, 409)).code, "AI_SETTINGS_CHANGED");
  await request("PUT", { source: "app", revision: "" }, 409);
  assert.deepEqual(await request(), replacement);
  assert.equal((await request("DELETE", { revision: replacement.revision })).source, "app");
  assert.equal(user.aiSettings.credential, undefined);
  await request("PUT", { source: "personal", provider: "groq" }, 400);
});

test("personal billing is bound to the decrypted account and isolated across concurrent requests", async t => {
  const { settings, user, request } = await setup(t);
  await request("PUT", personal);
  const other = { _id: "user-2" };
  await Promise.all([
    run(settings, user, "personal", async req => {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(isPersonalAiRequest(user._id), true);
      assert.equal(isPersonalAiRequest(other._id), false);
      assert.ok(!JSON.stringify(req.aiPreferences).includes(apiKey));
      const config = completionConfig(req.aiPreferences, { apiKey: "app" }, {}, defaults);
      assert.equal(config.apiKey, apiKey);
      assert.equal(config.model, personal.model);
      assert.equal(completionModel(config, "app-vision", true), defaults.vision);
      assert.deepEqual(visionOptions(config, 100), { max_tokens: 100 });
    }),
    run(settings, other, "app", async () => {
      await Promise.resolve();
      assert.equal(isPersonalAiRequest(user._id), false);
    }),
  ]);
  assert.equal(isPersonalAiRequest(user._id), false);
  assert.equal(run(settings, user, "app").code, "AI_SOURCE_CHANGED");
  assert.equal(run(settings, other, "personal").code, "AI_SOURCE_CHANGED");
  assert.equal(run(settings, { ...user, _id: other._id }, "personal").code, "AI_PERSONAL_KEY_UNAVAILABLE");
  user.aiSettings.credential.encrypted = "damaged";
  assert.equal(run(settings, user, "personal").code, "AI_PERSONAL_KEY_UNAVAILABLE");
  user.aiSettings.source = "invalid";
  assert.equal(run(settings, user).code, "AI_SETTINGS_INVALID");
});

test("unverified models, ineligible profiles, wrong provider keys and invalid storage fail closed", async t => {
  const { request, user, calls } = await setup(t);
  await request("PUT", { ...personal, model: "unverified" }, 400);
  await request("POST", { ...personal, provider: "gemini" }, 403);
  await request("POST", { ...personal, apiKey: "AIza_test_google_key" }, 400);
  user.age = null;
  assert.equal((await request()).needsProfileAge, true);
  await request("PUT", personal, 403);
  user.age = 17;
  await request("POST", personal, 403);
  Object.assign(user, { age: 18, academicLevel: "Primary School", grade: "Class 2" });
  assert.equal((await request()).personalAllowed, false);
  await request("PUT", personal, 403);
  assert.equal(calls.length, 1);
  assert.equal(user.aiSettings, undefined);
  const disabled = await setup(t, { env: { AI_KEY_ENCRYPTION_SECRET: "bad-secret" } });
  assert.equal((await disabled.request()).keyStorageAvailable, false);
  await disabled.request("PUT", personal, 503);
  assert.equal(disabled.calls.length, 0);
});

test("a rejected replacement never leaks the submitted key or changes existing preferences", async t => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { request, calls } = await setup(t, {
    fetchImpl: (_url, options) => options.headers.Authorization.endsWith("1234")
      ? goodResponse() : Response.json({ error: { message: apiKey } }, { status: 401 }),
  });
  const original = await request("PUT", personal);
  await request("PUT", { ...personal, apiKey: apiKey + "wrong" }, 400);
  assert.deepEqual(await request(), original);
  for (let i = 0; i < 10; i++) await request("POST", personal);
  assert.equal((await request("POST", personal, 429)).code, "AI_KEY_RATE_LIMITED");
  assert.equal(calls.length, 12);
});

test("Gemini checks deployment and age, verifies paginated generation models and keeps completions on Google", async t => {
  const env = { AI_KEY_ENCRYPTION_SECRET: secret, AI_PERSONAL_GEMINI_ENABLED: "true" };
  const googleKey = "AIza_synthetic_test_5678";
  const { request, user, settings, calls } = await setup(t, { env, fetchImpl: url => {
    const page = new URL(url).searchParams.has("pageToken");
    return Response.json({
      models: [
        { name: "models/gemini-embedding", supportedGenerationMethods: ["embedContent"] },
        { name: "models/" + (page ? "gemini-backup" : "gemini-main"), supportedGenerationMethods: ["generateContent"] },
      ],
      ...(!page && { nextPageToken: "more" }),
    });
  } });
  const body = { ...personal, provider: "gemini", model: "gemini-backup", apiKey: googleKey };
  user.age = 17;
  await request("PUT", body, 403);
  user.age = 18;
  const saved = await request("PUT", body);
  assert.equal(calls.length, 2);
  assert.deepEqual(saved.key.models.map(m => m.id), ["gemini-main", "gemini-backup"]);
  for (const [url, options] of calls) {
    assert.equal(new URL(url).origin, "https://generativelanguage.googleapis.com");
    assert.equal(options.headers["x-goog-api-key"], googleKey);
    assert.equal(url.includes(googleKey), false);
  }
  const config = run(settings, user, "personal", req => completionConfig(req.aiPreferences, {}, {}, defaults));
  assert.equal(completionUrl(config), "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(config.apiKey, googleKey);
  assert.equal(config.fallbackModel, "gemini-backup");

  env.AI_PERSONAL_GEMINI_ENABLED = "false";
  const paused = await request();
  assert.equal(paused.source, "personal");
  assert.equal(paused.geminiPersonalAllowed, false);
  assert.deepEqual(paused.key.models.map(m => [m.id, m.available]), [["gemini-main", false], ["gemini-backup", false]]);
  await request("POST", body, 403);
  await request("PUT", { source: "personal", provider: "gemini" }, 403);
  assert.equal(run(settings, user, "personal").code, "AI_PERSONAL_NOT_ALLOWED");
  assert.equal(calls.length, 2);
  assert.equal((await request("DELETE")).source, "app");
});

test("unsupported personal capabilities and provider failures never retry with an app key", async t => {
  const preferences = { ...personal, models: [personal.model], visionModels: [] };
  const config = completionConfig(preferences, { apiKey: "app" }, {}, defaults);
  assert.throws(() => completionModel(config, defaults.vision, true), { code: "AI_PERSONAL_MODEL_UNAVAILABLE" });
  const env = { CODEMATRIX_AI_API_KEY: "app-key" };
  assert.equal(createCodeReviewProvider({ preferences, env }).configured, false);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url, options]);
    return Response.json({ error: { code: "AI_" + apiKey, message: apiKey } }, { status: 401 });
  });
  await assert.rejects(requestGroqJson(config, config.model, { system: "JSON", prompt: "quiz" }),
    err => err.code === "AI_PROVIDER_UNAVAILABLE" && !err.message.includes(apiKey));
  const provider = createCodeReviewProvider({ preferences: { ...preferences, models: [defaults.chat] }, env });
  await assert.rejects(provider.review({}), { code: "CODE_REVIEW_PROVIDER_UNAVAILABLE" });
  assert.equal(calls.length, 2);
  for (const [url, options] of calls) {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer " + apiKey);
    assert.equal(options.redirect, "error");
  }
  assert.equal(JSON.parse(calls[1][1].body).model, defaults.chat);
  await assert.rejects(listPersonalModels("groq", apiKey, () => { throw new Error(apiKey); }),
    err => err.code === "AI_KEY_VERIFY_FAILED" && !err.message.includes(apiKey));
});
