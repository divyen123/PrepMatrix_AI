import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { forgetStandIns, isModelGone, PHOTO_FALLBACK_MODEL, withWorkingModel } from "./modelFallback.js";

const KEY = "gsk_test_key_for_checks";
const gone = (code = "model_not_found", status = 404) => ({ response: { ok: false, status }, payload: { error: { code } } });
const refused = (status) => ({ response: { ok: false, status }, payload: { error: { code: "other" } } });
const answered = (text = "ok") => ({ response: { ok: true, status: 200 }, payload: { text } });

/** A provider that offers only the given models. Keeps the order in which they were asked. */
function provider(offers, { listed = [] } = {}) {
  const asked = [];
  const lists = [];
  const warnings = [];
  return {
    asked, lists, warnings,
    options: {
      logger: { warn: (line) => warnings.push(line) },
      send: async (model) => {
        asked.push(model);
        return offers[model] ?? gone();
      },
      fetchImpl: async (url) => {
        lists.push(String(url));
        return { ok: true, status: 200, json: async () => ({ data: listed.map((id) => ({ id })) }) };
      },
    },
  };
}

beforeEach(forgetStandIns);

test("a model that works is asked once and nothing else happens", async () => {
  const groq = provider({ "chosen/model": answered() });
  const result = await withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "chosen/model" });
  assert.equal(result.model, "chosen/model");
  assert.deepEqual([groq.asked, groq.lists, groq.warnings], [["chosen/model"], [], []]);
});

test("a retired model is replaced, remembered for an hour and named in the log", async () => {
  let clock = 1_000;
  const groq = provider({ "openai/gpt-oss-20b": answered() });
  const ask = () => withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "llama-3.3-70b-versatile", now: () => clock });
  assert.equal((await ask()).model, "openai/gpt-oss-20b");
  assert.equal((await ask()).model, "openai/gpt-oss-20b");
  assert.deepEqual(groq.asked, ["llama-3.3-70b-versatile", "openai/gpt-oss-20b", "openai/gpt-oss-20b"]);
  assert.equal(groq.warnings.length, 1);
  assert.match(groq.warnings[0], /no longer offers llama-3\.3-70b-versatile.*openai\/gpt-oss-20b.*GROQ_CHAT_MODEL/u);
  assert.doesNotMatch(groq.warnings[0], new RegExp(KEY, "u"));
  // After an hour the setting gets another chance, in case the model is back.
  clock += 60 * 60 * 1000;
  await ask();
  assert.deepEqual(groq.asked.slice(3), ["llama-3.3-70b-versatile", "openai/gpt-oss-20b"]);
});

test("requests that find the retired model together share one reminder", async () => {
  const groq = provider({ "openai/gpt-oss-20b": answered() });
  const ask = () => withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "old/model" });
  const results = await Promise.all([ask(), ask(), ask()]);
  assert.deepEqual(results.map(({ model }) => model), Array(3).fill("openai/gpt-oss-20b"));
  assert.equal(groq.warnings.length, 1);
});

test("photos and text switch separately", async () => {
  const groq = provider({ [PHOTO_FALLBACK_MODEL]: answered("photo"), "openai/gpt-oss-20b": answered("text") });
  const ask = (photo) => withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "old/model", photo });
  assert.equal((await ask(true)).payload.text, "photo");
  assert.equal((await ask(false)).payload.text, "text");
  assert.match(groq.warnings[0], /GROQ_VISION_MODEL/u);
});

test("every way the provider says a model is gone counts, and nothing else does", async () => {
  for (const [code, status] of [["model_not_found", 404], ["model_decommissioned", 400], ["model_permission_blocked_org", 403]]) {
    assert.equal(isModelGone(gone(code, status)), true, code);
  }
  for (const status of [400, 401, 413, 429, 500, 503]) {
    const groq = provider({ "chosen/model": refused(status) });
    const result = await withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "chosen/model" });
    assert.equal(result.response.status, status);
    assert.deepEqual(groq.asked, ["chosen/model"], String(status));
  }
  assert.equal(isModelGone({ response: { ok: true }, payload: { error: { code: "model_not_found" } } }), false);
});

test("a busy replacement is an answer, not a reason to keep searching", async () => {
  const groq = provider({ "openai/gpt-oss-20b": refused(429) });
  const result = await withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "old/model" });
  assert.deepEqual([result.model, result.response.status], ["openai/gpt-oss-20b", 429]);
  assert.equal(groq.lists.length, 0);
});

test("when the app's own photo model is gone too, one the provider lists today takes over", async () => {
  const groq = provider(
    { "qwen/qwen5-30b": refused(400), "qwen/qwen4-27b": answered("read") },
    { listed: ["openai/gpt-oss-20b", "qwen/qwen4-27b", "whisper-large-v3", "qwen/qwen5-30b"] },
  );
  const ask = () => withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: PHOTO_FALLBACK_MODEL, photo: true });
  assert.equal((await ask()).model, "qwen/qwen4-27b");
  // Same family first and newest first. The one that cannot read photos says so and is passed over.
  assert.deepEqual(groq.asked, [PHOTO_FALLBACK_MODEL, "qwen/qwen5-30b", "qwen/qwen4-27b"]);
  await ask();
  assert.equal(groq.asked.at(-1), "qwen/qwen4-27b");
  assert.equal(groq.lists.length, 1);
});

test("gives back the first refusal when nothing works, after a few tries", async () => {
  const groq = provider({}, { listed: ["a/one", "b/two", "c/three", "d/four", "e/five"] });
  const result = await withWorkingModel({ ...groq.options, config: { apiKey: KEY }, model: "old/model" });
  assert.equal(result.model, "old/model");
  assert.equal(result.response.status, 404);
  assert.equal(groq.asked.length, 1 + 2 + 3);
  assert.equal(groq.warnings.length, 0);

  const offline = provider({});
  offline.options.fetchImpl = async () => { throw new Error("offline"); };
  assert.equal((await withWorkingModel({ ...offline.options, config: { apiKey: KEY }, model: "old/model" })).response.status, 404);
});

test("a student's own key stays with the models they connected", async () => {
  const personal = { apiKey: KEY, personal: true, provider: "groq", fallbackModel: "their/other-model" };
  const text = provider({ "their/other-model": answered() });
  assert.equal((await withWorkingModel({ ...text.options, config: personal, model: "their/model" })).model, "their/other-model");
  assert.equal(text.warnings.length, 0);

  const photo = provider({ [PHOTO_FALLBACK_MODEL]: answered() });
  assert.equal((await withWorkingModel({ ...photo.options, config: personal, model: "their/model", photo: true })).response.status, 404);
  assert.deepEqual([photo.asked, photo.lists], [["their/model"], []]);

  // Their choice is never remembered for anyone else.
  const shared = provider({ "their/model": answered() });
  assert.equal((await withWorkingModel({ ...shared.options, config: { apiKey: KEY }, model: "their/model" })).model, "their/model");
});

test("Gemini requests never move to a Groq model", async () => {
  const gemini = provider({ "openai/gpt-oss-20b": answered() });
  const result = await withWorkingModel({ ...gemini.options, config: { apiKey: KEY, provider: "gemini" }, model: "gemini-old" });
  assert.equal(result.response.status, 404);
  assert.deepEqual(gemini.asked, ["gemini-old"]);
});
