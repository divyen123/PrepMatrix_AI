import { EXAM_FALLBACK_MODEL, listPersonalModels } from "./aiProviders.js";

// Groq retires models at a few weeks' notice, and its only model that reads photos
// is a preview. A setting that still names a retired one must not stop a feature, so
// the request moves on: first to the app's own defaults, then to what Groq lists today.
export const PHOTO_FALLBACK_MODEL = "qwen/qwen3.8-27b";

const DEFAULTS = {
  text: [EXAM_FALLBACK_MODEL, "openai/gpt-oss-120b"],
  photo: [PHOTO_FALLBACK_MODEL],
};
const SETTINGS = { text: "GROQ_CHAT_MODEL", photo: "GROQ_VISION_MODEL" };
const REMEMBERED_FOR_MS = 60 * 60 * 1000;
const MAX_LISTED_TRIES = 3;

// The model that stood in for a retired one, so later requests go straight to it.
const standIns = new Map();

export function forgetStandIns() {
  standIns.clear();
}

/** The provider no longer offers this model, or this account may not use it. */
export function isModelGone({ response, payload }) {
  const code = String(payload?.error?.code || "");
  return !response.ok && (["model_not_found", "model_decommissioned"].includes(code) || code.startsWith("model_permission_"));
}

/** What the provider offers now: the same family first, and newer versions before older ones. */
async function listedModels(config, model, fetchImpl) {
  const family = `${model.split("/")[0]}/`;
  const listed = await listPersonalModels("groq", config.apiKey, fetchImpl).catch(() => []);
  return listed.sort((first, second) => (
    Number(second.startsWith(family)) - Number(first.startsWith(family))
    || second.localeCompare(first, "en", { numeric: true })
  ));
}

/**
 * Sends a request and, when its model has been retired, sends it again with one that works.
 * `send(model)` returns { response, payload }. The result also names the model that answered.
 */
export async function withWorkingModel({ config, model, photo = false, send, fetchImpl = fetch, now = Date.now, logger = console }) {
  const use = photo ? "photo" : "text";
  const key = `${use}:${model}`;
  const standIn = standIns.get(key);
  const first = standIn?.until > now() ? standIn.model : model;
  const answer = { ...await send(first), model: first };
  if (!isModelGone(answer) || config.provider === "gemini") return answer;

  const tried = new Set([model, first]);
  const settle = (next) => {
    // A student's own key keeps to the models they connected, and its details stay out of the log.
    if (!config.personal) {
      const current = standIns.get(key);
      const alreadyKnown = current?.model === next.model && current.until > now();
      standIns.set(key, { model: next.model, until: now() + REMEMBERED_FOR_MS });
      if (!alreadyKnown) logger?.warn?.(`[ai] Groq no longer offers ${model}. Using ${next.model} instead. Update ${config.modelSetting || SETTINGS[use]}.`);
    }
    return next;
  };

  const known = config.personal ? [photo ? "" : config.fallbackModel] : DEFAULTS[use];
  for (const name of known) {
    if (!name || tried.has(name)) continue;
    tried.add(name);
    const next = { ...await send(name), model: name };
    if (!isModelGone(next)) return settle(next);
  }
  if (config.personal) return answer;

  const listed = (await listedModels(config, model, fetchImpl)).filter((name) => !tried.has(name));
  for (const name of listed.slice(0, MAX_LISTED_TRIES)) {
    const next = { ...await send(name), model: name };
    if (next.response.ok) return settle(next);
    // A listed model may not read photos or write JSON, and says so with a 4xx. Being busy is a real answer.
    if (next.response.status === 429 || next.response.status >= 500) return next;
  }
  return answer;
}
