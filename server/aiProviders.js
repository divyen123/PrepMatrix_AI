// Only these fixed provider origins can receive a credential. Model IDs are
// taken from the server configuration or a verified provider model listing.
const GROQ = "https://api.groq.com/openai/v1";
const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
export const EXAM_FALLBACK_MODEL = "openai/gpt-oss-20b";

export function configuredApiKey(value) {
  const key = value?.trim() || "";
  return /^(?:your_.*key_here|placeholder)$/i.test(key) ? "" : key;
}

// A previously configured server key must not re-enable Gemini for automatic
// generation, fallback, or manual model selection while the integration is paused.
export function appGeminiConfig(env) {
  const enabled = env.AI_APP_GEMINI_ENABLED === "true";
  const apiKey = enabled ? configuredApiKey(env.GEMINI_API_KEY) : "";
  return {
    available: Boolean(apiKey),
    apiKey: apiKey || null,
    keySource: apiKey ? "GEMINI_API_KEY" : null,
    message: !enabled ? "Google Gemini is temporarily disabled."
      : apiKey ? "Gemini API key configured." : "GEMINI_API_KEY is not configured on the server.",
  };
}

export function completionUrl(config) {
  return config.provider === "gemini" ? GEMINI + "/openai/chat/completions" : GROQ + "/chat/completions";
}

export function supportsCodeReview(provider, id) {
  return provider === "gemini" || [
    "openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b", "meta-models/muse-spark-open",
  ].includes(id);
}

function supportsVision(provider, id, visionModel) {
  return provider === "gemini" || id === visionModel || /llama-4-|qwen3\.8-27b|muse-spark-open|vision/i.test(id);
}

export function buildAiCatalog({ groq, gemini, code, transcriptionModel }) {
  const models = new Map();
  function add(provider, id, role, available) {
    if (!id) return;
    const key = provider + ":" + id;
    const entry = models.get(key) || { id, provider, roles: [], available: false };
    if (!entry.roles.includes(role)) entry.roles.push(role);
    entry.available ||= Boolean(available);
    models.set(key, entry);
  }
  add("groq", groq.chat, "Chat default", groq.available);
  add("groq", EXAM_FALLBACK_MODEL, "Exam fallback", groq.available);
  add("groq", groq.vision, "Vision", groq.available);
  for (const [provider, settings] of [["gemini", gemini], ["groq", groq]]) {
    settings.learning.forEach((id, index) => {
      const primary = index === 0 && (provider === "gemini" || !gemini.available);
      add(provider, id, primary ? "Learning default" : "Learning fallback", settings.available);
    });
    add(provider, settings.review, "Review", settings.available);
  }
  add("groq", code.model, "Code review", code.available);
  // Speech recognition is not a chat/completion model.
  add("groq", transcriptionModel, "Transcription only", false);
  return [...models.values()];
}

export function personalCatalog(provider, ids, visionModel, available = true) {
  return ids.map(id => ({
    provider, id, available,
    roles: [
      "Chat", "Learning",
      ...(supportsVision(provider, id, visionModel) ? ["Vision"] : []),
      ...(supportsCodeReview(provider, id) ? ["Code review"] : []),
    ],
  }));
}

function textModel(id) {
  return typeof id === "string" && /^[\w.-]+(?:\/[\w.-]+)?$/u.test(id) && id.length <= 128
    && !/^(?:gsk_|AIza|AQ\.|sk-)/u.test(id)
    && !/(?:whisper|embedding|speech|tts|orpheus|safeguard|guard-|image|audio|robotics|computer-use|deep-research|veo-|imagen-|lyria|moderation|transcri|compound|realtime)/i.test(id);
}

export function aiSettingsError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

export async function listPersonalModels(provider, apiKey, fetchImpl = fetch) {
  if (!["groq", "gemini"].includes(provider) || typeof apiKey !== "string"
    || !/^[\x21-\x7e]{12,512}$/u.test(apiKey)
    || (provider === "groq" ? /^(?:AIza|AQ\.|sk-)/u : /^(?:gsk_|sk-)/u).test(apiKey)) {
    throw aiSettingsError(400, "AI_KEY_INVALID", "Enter an API key for the selected provider.");
  }
  const google = provider === "gemini";
  const url = new URL(google ? GEMINI + "/models?pageSize=1000" : GROQ + "/models");
  const headers = google ? { "x-goog-api-key": apiKey } : { Authorization: "Bearer " + apiKey };
  const models = new Set();
  const signal = AbortSignal.timeout(12000);
  for (let page = 0; page < 8; page += 1) {
    let data;
    try {
      const response = await fetchImpl(url.href, { headers, signal, redirect: "error" });
      if ([400, 401, 403].includes(response.status)) {
        throw aiSettingsError(400, "AI_KEY_INVALID", "The provider rejected this key. Check its permissions and try again.");
      }
      if (response.status === 429) {
        throw aiSettingsError(429, "AI_KEY_RATE_LIMITED", "The provider is busy. Try verifying again shortly.");
      }
      if (!response.ok) throw new Error();
      data = await response.json();
    } catch (error) {
      if (error?.code === "AI_KEY_INVALID" || error?.code === "AI_KEY_RATE_LIMITED") throw error;
      throw aiSettingsError(503, "AI_KEY_VERIFY_FAILED", "Could not reach the provider to verify this key. Try again shortly.");
    }
    const entries = google ? data?.models : data?.data;
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (entry?.active === false) continue;
      const id = google ? String(entry?.name || "").replace(/^models\//u, "") : entry?.id;
      if (google && (!id?.startsWith("gemini-") || !entry.supportedGenerationMethods?.includes("generateContent"))) continue;
      if (textModel(id) && !id.includes(apiKey)) models.add(id);
    }
    if (!google || !data?.nextPageToken) break;
    url.searchParams.set("pageToken", data.nextPageToken);
  }
  if (!models.size) throw aiSettingsError(400, "AI_KEY_NO_MODELS", "This key has no compatible text generation models.");
  return [...models];
}

// The default Groq integrations and Gemini's compatible chat endpoint share
// the same request format. Native notebook generation is handled separately.
export function completionConfig(preferences, groqConfig, geminiConfig, defaults) {
  const { source, provider, model, models, visionModels } = preferences || {};
  if (source === "personal") {
    const primary = model || (provider === "groq" ? defaults.chat : defaults.gemini);
    const text = models.includes(primary) ? primary : models[0];
    const vision = [model, defaults.vision, text].find(id => visionModels.includes(id)) || visionModels[0];
    return {
      provider, available: true, personal: true, keySource: "personal", message: "Personal API key connected.",
      apiKey: preferences.apiKey, model: text, visionModel: vision,
      fallbackModel: models.includes(EXAM_FALLBACK_MODEL) ? EXAM_FALLBACK_MODEL : text,
    };
  }
  if (model && provider === "gemini") {
    return { ...geminiConfig, provider, model, visionModel: model, fallbackModel: model };
  }
  const selected = provider === "groq" && model;
  return {
    ...groqConfig, provider: "groq", model: selected || defaults.chat,
    visionModel: selected && supportsVision(provider, model, defaults.vision) ? model : defaults.vision,
  };
}

export function completionModel(config, fallback, vision = false) {
  if (!vision) return config.model || fallback;
  if (config.personal && !config.visionModel) {
    throw aiSettingsError(422, "AI_PERSONAL_MODEL_UNAVAILABLE", "This API key has no compatible image model. Choose another key or use text.");
  }
  return config.visionModel || fallback;
}

export function visionOptions(config, maxTokens, model = config.visionModel) {
  return config.provider === "gemini" || (model && !model.includes("qwen"))
    ? { max_tokens: maxTokens }
    : { max_completion_tokens: maxTokens, reasoning_effort: "none" };
}
