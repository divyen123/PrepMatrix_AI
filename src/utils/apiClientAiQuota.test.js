import assert from "node:assert/strict";
import test from "node:test";
import api, {
  AI_PERSONAL_REQUEST_FAILED_EVENT,
  AI_QUOTA_UPDATED_EVENT,
  AI_SETTINGS_CHANGED_EVENT,
  extractAiQuotaUpdate,
  setApiAiSource,
} from "./apiClient.js";
import { getAiRequestErrorMessage } from "./aiQuota.js";

function response(headers = {}, payload = {}) {
  const normalized = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), String(value)]),
  );
  return {
    headers: {
      get(name) {
        return normalized.get(String(name).toLowerCase()) ?? null;
      },
    },
    json: async () => payload,
    ok: true,
    status: 200,
  };
}

test("ignores unrelated feature-specific quota payloads", () => {
  assert.equal(
    extractAiQuotaUpdate(
      response(),
      "/api/resume-builder/status",
    ),
    null,
  );
});

test("leaves authoritative account reads to the request-sequenced provider", () => {
  assert.equal(
    extractAiQuotaUpdate(
      response({
        "X-AI-Credit-Limit": 100,
        "X-AI-Credit-Remaining": 86,
      }),
      "/api/ai/quota",
    ),
    null,
  );
});

test("uses AI credit headers instead of an unrelated nested quota", () => {
  assert.deepEqual(
    extractAiQuotaUpdate(
      response({
        "X-AI-Credit-Limit": 100,
        "X-AI-Credit-Remaining": 85,
        "X-AI-Credit-Reset-At": "2026-10-01T00:00:00.000Z",
        "X-AI-Credit-Cost": 1,
      }),
      "/api/chat",
    ),
    {
      partial: true,
      limit: 100,
      remaining: 85,
      resetAt: "2026-10-01T00:00:00.000Z",
      requestCost: 1,
    },
  );
});

test("overlapping authoritative reads cannot publish an out-of-order balance", async (t) => {
  const previousFetch = globalThis.fetch;
  const previousLocalStorage = globalThis.localStorage;
  const previousWindow = globalThis.window;
  const published = [];
  const pending = [];

  globalThis.localStorage = {
    getItem: () => "token",
    removeItem: () => {},
    setItem: () => {},
  };
  globalThis.window = {
    dispatchEvent(event) {
      if (event.type === AI_QUOTA_UPDATED_EVENT) published.push(event.detail);
    },
  };
  globalThis.fetch = () => new Promise((resolve) => pending.push(resolve));

  t.after(() => {
    globalThis.fetch = previousFetch;
    globalThis.localStorage = previousLocalStorage;
    globalThis.window = previousWindow;
  });

  const olderRead = api.getAiQuota();
  const newerRead = api.getAiQuota();
  pending[1](response({ "X-AI-Credit-Remaining": 85 }));
  pending[0](response({ "X-AI-Credit-Remaining": 86 }));
  await Promise.all([olderRead, newerRead]);

  assert.deepEqual(published, []);
});

function mockAiAccount(t, respond) {
  const original = { fetch, window: globalThis.window, localStorage: globalThis.localStorage };
  const calls = [];
  const events = [];
  const writes = [];
  const account = { token: "test-session" };
  globalThis.localStorage = {
    getItem: key => key === "prepmatrix_auth_token" ? account.token : null,
    setItem: (...args) => writes.push(args),
  };
  globalThis.window = { dispatchEvent: event => events.push(event) };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    return respond(calls.length - 1);
  };
  t.after(() => {
    setApiAiSource("");
    Object.assign(globalThis, original);
  });
  return { account, calls, events, writes };
}

test("personal keys travel only in authenticated verify and personal save bodies", async t => {
  const { calls, events, writes } = mockAiAccount(t, () => response({}, { source: "app", models: [] }));
  const key = { provider: "groq", apiKey: "test-only-key" };
  await api.getAiSettings();
  await api.verifyAiKey(key);
  await api.saveAiSettings({ ...key, source: "personal", model: "test-model", revision: "" });
  await api.saveAiSettings({ ...key, source: "app", model: "test-model" });
  await api.removeAiKey("last-saved");
  assert.equal(JSON.parse(calls[2].body).revision, "");
  assert.deepEqual(JSON.parse(calls[4].body), { revision: "last-saved" });

  assert.deepEqual(calls.map(call => [call.method || "GET", call.url]), [
    ["GET", "/api/ai/settings"],
    ["POST", "/api/ai/settings/verify"],
    ["PUT", "/api/ai/settings"],
    ["PUT", "/api/ai/settings"],
    ["DELETE", "/api/ai/settings"],
  ]);
  for (const [index, call] of calls.entries()) {
    assert.equal(call.headers.Authorization, "Bearer test-session");
    assert.equal(call.cache, "no-store");
    assert.equal(call.headers["X-AI-Source"], undefined);
    if (index === 1 || index === 2) {
      assert.equal(JSON.parse(call.body).apiKey, key.apiKey);
      assert.equal(call.redirect, "error");
      assert.doesNotMatch(JSON.stringify(call.headers), /test-only-key/u);
    } else {
      assert.doesNotMatch(JSON.stringify(call), /test-only-key/u);
    }
  }
  assert.deepEqual(events, []);
  assert.deepEqual(writes, []);
});

test("an account change or incomplete response cannot activate an unconfirmed source", async t => {
  const { account } = mockAiAccount(t, () => response());
  const read = api.getAiSettings();
  account.token = "another-account";
  await assert.rejects(read, { code: "STALE_AUTH_REQUEST" });
  await assert.rejects(api.saveAiSettings({ source: "app" }), { code: "AI_SETTINGS_RESPONSE_INVALID" });
});

test("source mismatch asks for a refresh, personal provider errors never trigger a paid retry", async t => {
  const { calls, events } = mockAiAccount(t, index => ({
    ...response({ "X-AI-Source": "personal" }, {
      code: index === 0 ? "AI_SOURCE_CHANGED" : "AI_PROVIDER_RATE_LIMITED",
      error: "Provider error",
    }),
    ok: false,
    status: index === 0 ? 409 : 429,
  }));
  const ask = () => api.post("/api/study-assistant/chat", { message: "Explain" }, {
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  await assert.rejects(ask(), error => {
    assert.match(getAiRequestErrorMessage(error), /source changed/u);
    return true;
  });
  setApiAiSource("personal");
  await assert.rejects(ask(), error => {
    assert.equal(error.aiSource, "personal");
    assert.match(getAiRequestErrorMessage(error), /provider limit/u);
    assert.doesNotMatch(getAiRequestErrorMessage(error), /refund/u);
    return true;
  });
  assert.deepEqual(calls.map(call => call.headers["X-AI-Source"]), ["app", "personal"]);
  assert.deepEqual(events.map(event => event.type), [AI_SETTINGS_CHANGED_EVENT, AI_PERSONAL_REQUEST_FAILED_EVENT]);
});

test("personal request headers distinguish the billing source from a zero app balance", () => {
  assert.deepEqual(extractAiQuotaUpdate(response({
    "X-AI-Source": "personal",
    "X-AI-Credit-Remaining": 0,
    "X-AI-Credit-Cost": 0,
  }), "/api/chat"), {
    partial: true, source: "personal", remaining: 0, requestCost: 0,
  });
});

test("a late personal failure cannot show a key warning after switching back to PrepMatrix", async t => {
  const { calls, events } = mockAiAccount(t, () => ({
    ...response({ "X-AI-Source": "personal" }, { code: "AI_PROVIDER_UNAVAILABLE" }),
    ok: false,
    status: 503,
  }));
  setApiAiSource("personal");
  const pending = api.post("/api/study-assistant/chat", { message: "Hello" }, {
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  setApiAiSource("app");
  await assert.rejects(pending, { aiSource: "personal" });
  assert.equal(calls[0].headers["X-AI-Source"], "personal");
  assert.deepEqual(events, []);
});
