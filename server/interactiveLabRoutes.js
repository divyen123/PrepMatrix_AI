import { academicProfileFilter, AcademicProfileScopeError, withAcademicProfileWriteFence } from "./profileDataScope.js";
import { mergeLabProgress } from "../src/utils/labProgress.js";

export const LAB_PROGRESS = "interactiveLabProgress";
const RATE_LIMITS = "interactiveLabLimits";

class LabError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function ensureLabIndexes(db) {
  await Promise.all([
    db.collection(LAB_PROGRESS).createIndex({ userId: 1, academicProfileId: 1 }, { unique: true }),
    db.collection(RATE_LIMITS).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

export async function cleanupLabData(db, { userId, academicProfileId }) {
  const filter = academicProfileId ? { userId, academicProfileId } : { userId };
  await Promise.all([
    // Include any unexpired rooms from earlier versions in account deletion.
    db.collection("interactiveLabDuels").deleteMany({ players: { $elemMatch: filter } }),
    db.collection(LAB_PROGRESS).deleteMany(filter),
    db.collection(RATE_LIMITS).deleteMany(filter),
  ]);
}

function validBody(body, limit) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > limit) {
    throw new LabError(400, "LAB_INPUT", "Invalid lab request or request too large.");
  }
}

async function limitProgressWrites(db, scope, now) {
  const bucket = Math.floor(now / 60000);
  const _id = String(scope.userId) + ":" + scope.academicProfileId + ":/progress:" + bucket;
  const counter = await db.collection(RATE_LIMITS).findOneAndUpdate({ _id }, {
    $inc: { count: 1 }, $setOnInsert: { ...scope, expiresAt: new Date(now + 120000) },
  }, { upsert: true, returnDocument: "after", includeResultMetadata: false });
  if (counter.count > 150) throw new LabError(429, "LAB_SLOW_DOWN", "Too many requests. Wait a minute before trying again.");
}

// The profile write fence serializes updates across servers. Store dotted
// client keys as values so they never become MongoDB paths.
export async function syncLabProgress(db, scope, now, incoming) {
  const day = Math.floor(now / 86400000);
  const collection = db.collection(LAB_PROGRESS);
  const saved = await collection.findOne(scope);
  const current = saved ? { ...saved, records: Object.fromEntries(saved.ratings) } : null;
  if (incoming !== undefined) {
    validBody(incoming, 10000);
    if (!incoming.records || typeof incoming.records !== "object" || Array.isArray(incoming.records) ||
        !Array.isArray(incoming.days) || incoming.days.length > 366 || !incoming.weekly ||
        typeof incoming.weekly !== "object" || Array.isArray(incoming.weekly)) {
      throw new LabError(400, "LAB_PROGRESS_FORMAT", "Invalid lab progress.");
    }
  }
  const progress = mergeLabProgress(current, incoming, day);
  if (incoming) {
    await collection.updateOne(scope, {
      $set: { ratings: Object.entries(progress.records), days: progress.days, weekly: progress.weekly, updatedAt: new Date(now) },
      $setOnInsert: { ...scope, createdAt: new Date(now) },
    }, { upsert: true });
  }
  return { academicProfileId: scope.academicProfileId, progress, day };
}

export function registerInteractiveLabRoutes(app, {
  getDb, requireAuth, mutationSecurity, now = Date.now, withProfileWriteFence = withAcademicProfileWriteFence,
}) {
  const path = "/api/labs/progress";
  function progressHandler(write) {
    return requireAuth(async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const scope = academicProfileFilter(req);
        if (write) validBody(req.body, 12000);
        const db = await getDb();
        const run = async () => {
          const time = now();
          if (write) await limitProgressWrites(db, scope, time);
          const data = await syncLabProgress(db, scope, time, write ? req.body.progress ?? null : undefined);
          return { ...data, serverTime: now() };
        };
        return res.json(await (write ? withProfileWriteFence(db, req, run) : run()));
      } catch (error) {
        if (error instanceof LabError || error instanceof AcademicProfileScopeError) {
          if (error.status === 429) res.set("Retry-After", "60");
          return res.status(error.status).json({ error: error.message, code: error.code });
        }
        return res.status(503).json({ code: "LAB_UNAVAILABLE", error: "The labs server is unavailable. Please retry." });
      }
    });
  }

  app.get(path, progressHandler(false));
  app.put(path, ...(mutationSecurity ? [mutationSecurity] : []), progressHandler(true));
}
