import { AsyncLocalStorage } from "node:async_hooks";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { getYoungKidsAccessProfile } from "./kidsParentAccess.js";
import { aiSettingsError, listPersonalModels, personalCatalog } from "./aiProviders.js";

// The quota service and all provider calls share one immutable billing choice,
// even when another tab changes the account while a request is in flight.
const personalBilling = new AsyncLocalStorage();
export function isPersonalAiRequest(userId) {
  return userId != null && personalBilling.getStore() === String(userId);
}

function encryptKey(secret, userId, provider, apiKey) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(Buffer.from(`prepmatrix:ai:v1:${userId}:${provider}`));
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}

function decryptKey(secret, userId, credential) {
  try {
    const bytes = Buffer.from(credential.encrypted, "base64");
    const decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(`prepmatrix:ai:v1:${userId}:${credential.provider}`));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    throw aiSettingsError(503, "AI_PERSONAL_KEY_UNAVAILABLE", "Your API key could not be opened. Reconnect it or select PrepMatrix AI in Settings.");
  }
}

function fail(res, error) {
  const known = /^AI_(KEY_|PERSONAL_|SETTINGS_|SOURCE_)/u.test(error?.code);
  return res.status(known ? error.status : 503).json({
    code: known ? error.code : "AI_SETTINGS_UNAVAILABLE",
    error: known ? error.message : "Could not access AI settings. Please try again.",
  });
}

export function createAiSettings({ getDb, models, visionModel, env = process.env, fetchImpl = fetch }) {
  const encoded = env.AI_KEY_ENCRYPTION_SECRET?.trim() || "";
  const secret = /^[A-Za-z0-9+/]{43}=$/u.test(encoded) ? Buffer.from(encoded, "base64") : null;

  function access(user) {
    const age = Number(user.age);
    const childProfile = getYoungKidsAccessProfile(user).eligible;
    const personalAllowed = !childProfile && Number.isInteger(age) && age >= 18;
    return {
      personalAllowed,
      needsProfileAge: !childProfile && !age,
      keyStorageAvailable: Boolean(secret),
      geminiPersonalAllowed: personalAllowed && env.AI_PERSONAL_GEMINI_ENABLED === "true",
    };
  }

  function canUsePersonalProvider(permissions, provider) {
    return permissions.keyStorageAvailable && permissions.personalAllowed
      && (provider === "groq" || (provider === "gemini" && permissions.geminiPersonalAllowed));
  }

  function checkAccess(user, provider) {
    const permissions = access(user);
    if (!secret) throw aiSettingsError(503, "AI_PERSONAL_STORAGE_DISABLED", "Secure key storage is unavailable.");
    if (!canUsePersonalProvider(permissions, provider)) {
      throw aiSettingsError(403, "AI_PERSONAL_NOT_ALLOWED", "This personal API provider is unavailable for this account.");
    }
  }

  const availableAppModel = (provider, model) =>
    models.some(item => item.available && item.provider === provider && item.id === model);

  function selection(user) {
    const { source = "app", provider = "", model = "" } = user?.aiSettings || {};
    // A paused app provider uses the app default. Personal requests must keep
    // their original billing source and fail before any provider is called.
    if (source === "app" && provider === "gemini" && !availableAppModel(provider, model)) {
      return { source, provider: "", model: "" };
    }
    return { source, provider, model };
  }

  function describe(user) {
    const { credential, revision = "" } = user.aiSettings || {};
    const permissions = access(user);
    return {
      ...permissions, ...selection(user), models, revision,
      key: credential ? {
        provider: credential.provider,
        last4: credential.last4,
        models: personalCatalog(credential.provider, credential.models, visionModel,
          canUsePersonalProvider(permissions, credential.provider)),
      } : null,
    };
  }

  async function verify(user, body) {
    const { provider, apiKey } = body;
    checkAccess(user, provider);
    const db = await getDb();
    const now = Date.now();
    // Both Verify and Save contact the provider. Limit both per account.
    const minute = Math.floor(now / 60000);
    const attempts = await db.collection("aiKeyChecks").findOneAndUpdate(
      { _id: String(user._id) + ":" + minute },
      { $inc: { count: 1 }, $setOnInsert: { userId: user._id, expiresAt: new Date(now + 120000) } },
      { upsert: true, returnDocument: "after" },
    );
    if (attempts.count > 12) throw aiSettingsError(429, "AI_KEY_RATE_LIMITED", "Wait a minute before verifying another key.");
    return listPersonalModels(provider, apiKey, fetchImpl);
  }

  async function save(user, body, remove = false) {
    const previous = user.aiSettings;
    // A stale tab must not remove or overwrite a key saved in another tab.
    if (body.revision !== undefined && body.revision !== (previous?.revision || "")) {
      throw aiSettingsError(409, "AI_SETTINGS_CHANGED", "Your AI settings changed. Reload before trying again.");
    }
    let credential = remove ? null : previous?.credential;
    const { source, provider = "", model = "" } = remove
      ? (previous?.source === "app" ? previous : { source: "app" }) : body;
    if (source === "personal") {
      checkAccess(user, provider);
      if (Object.hasOwn(body, "apiKey")) {
        const ids = await verify(user, body);
        credential = {
          provider, models: ids, last4: body.apiKey.slice(-4),
          encrypted: encryptKey(secret, user._id, provider, body.apiKey),
        };
      } else if (!credential || credential.provider !== provider) {
        throw aiSettingsError(400, "AI_KEY_REQUIRED", "Verify a key for this provider first.");
      } else {
        decryptKey(secret, user._id, credential);
      }
    }
    const valid = source === "personal"
      ? model === "" || credential.models.includes(model)
      : source === "app" && ((model === "" && provider === "") || availableAppModel(provider, model));
    if (!valid && !remove) throw aiSettingsError(400, "AI_SETTINGS_MODEL", "Select an available model or Automatic.");
    const next = {
      source, provider: valid ? provider : "", model: valid ? model : "", revision: randomUUID(),
      ...(credential && { credential }),
    };
    const db = await getDb();
    const result = await db.collection("users").updateOne(
      { _id: user._id, deletingAt: { $exists: false }, "aiSettings.revision": previous?.revision || { $exists: false } },
      { $set: { aiSettings: next } },
    );
    if (!result.matchedCount) throw aiSettingsError(409, "AI_SETTINGS_CHANGED", "Your AI settings changed. Reload before trying again.");
    return describe({ ...user, aiSettings: next });
  }

  function register(app, requireAuth, mutationSecurity) {
    const route = handler => requireAuth(async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      try {
        const data = await handler(req.user, req.body || {});
        return res.json(data);
      } catch (error) {
        return fail(res, error);
      }
    });
    app.get("/api/ai/settings", route(describe));
    app.post("/api/ai/settings/verify", mutationSecurity, route(async (user, body) => ({
      models: personalCatalog(body.provider, await verify(user, body), visionModel),
    })));
    app.put("/api/ai/settings", mutationSecurity, route(save));
    app.delete("/api/ai/settings", mutationSecurity, route((user, body) => save(user, body, true)));
  }

  function run(req, res, handler) {
    const { user } = req;
    const { source, provider, model } = selection(user);
    if (source !== "app" && source !== "personal") {
      return fail(res, aiSettingsError(409, "AI_SETTINGS_INVALID", "Select an AI source in Settings before trying again."));
    }
    res.set("X-AI-Source", source);
    const expected = req.headers?.["x-ai-source"];
    if (expected && expected !== source) {
      return fail(res, aiSettingsError(409, "AI_SOURCE_CHANGED", "Your AI source changed. Check Settings and try again."));
    }
    if (source === "app") {
      req.aiPreferences = { source, provider, model };
      return handler(req, res);
    }
    try {
      checkAccess(user, provider);
      const credential = user.aiSettings.credential;
      if (!credential?.models?.length || credential.provider !== provider || (model && !credential.models.includes(model))) {
        throw aiSettingsError(422, "AI_PERSONAL_MODEL_UNAVAILABLE", "Verify your API key and choose an available model.");
      }
      const entries = personalCatalog(provider, credential.models, visionModel);
      const preferences = {
        source, provider, model, models: credential.models,
        visionModels: entries.filter(entry => entry.roles.includes("Vision")).map(entry => entry.id),
      };
      // Do not include the decrypted credential when serializing a request or its preferences.
      Object.defineProperty(preferences, "apiKey", { value: decryptKey(secret, user._id, credential) });
      Object.defineProperty(req, "aiPreferences", { value: preferences });
    } catch (error) {
      return fail(res, error);
    }
    return personalBilling.run(String(user._id), () => handler(req, res));
  }
  return { register, run, describe };
}
