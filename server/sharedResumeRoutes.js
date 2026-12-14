import { ObjectId } from "mongodb";
import * as Y from "yjs";
import { normalizeResumeBuilderState } from "../src/utils/resumeBuilder.js";
import { readSharedResume, writeSharedResume } from "../src/utils/sharedResume.js";
import { getRequestAcademicProfileId, withAcademicProfileWriteFence } from "./profileDataScope.js";
import { isResumeBuilderEnabled } from "./resumeBuilderRoutes.js";

const path = "/api/resume-builder/shared";
const limit = 2_000_000;
const encode = (bytes) => Buffer.from(bytes).toString("base64");
const bytes = (value) => Buffer.from(value, "base64");

export function registerSharedResumeRoutes(
  app,
  { getDb, requireAuth, withFence = withAcademicProfileWriteFence },
) {
  const route = (handler) =>
    requireAuth(async (req, res) => {
      res.set("Cache-Control", "no-store");
      if (!isResumeBuilderEnabled(req.user))
        return res.status(403).json({ error: "Resume Builder is unavailable for this profile." });
      const db = await getDb();
      const owner = { userId: req.user._id, academicProfileId: getRequestAcademicProfileId(req) };
      const access = { $or: [owner, { "editor.id": req.user._id }] };
      if (req.params.id && !/^[a-f\d]{24}$/i.test(req.params.id)) return res.sendStatus(404);
      const id = req.params.id ? new ObjectId(req.params.id) : null;
      return handler({ req, res, db, collection: db.collection("sharedResumes"), owner, access, id });
    });
  app.get(
    path,
    route(async ({ collection, access, owner, res }) => {
      const docs = await collection
        .find(access, { projection: { name: 1, userId: 1 } })
        .sort({ _id: -1 })
        .toArray();
      res.json({ documents: docs.map((doc) => ({ id: String(doc._id), name: doc.name, role: String(doc.userId) === String(owner.userId) ? "owner" : "editor" })) });
    }),
  );
  async function findEditor(db, req) {
    const account = String(req.body?.account || "")
      .trim()
      .toLowerCase();
    if (!account || account.length > 160) return null;
    const editor = await db
      .collection("users")
      .findOne(
        { $or: [{ emailKey: account }, { usernameKey: account }], deletingAt: { $exists: false } },
        { projection: { username: 1 } },
      );
    if (!editor || String(editor._id) === String(req.user._id)) return null;
    return { id: editor._id, name: editor.username };
  }
  app.post(
    path,
    route(async ({ req, res, db, owner, collection }) => {
      if (!req.body?.draft) return res.status(400).json({ error: "Choose a resume to share." });
      const editor = await findEditor(db, req);
      if (!editor) return res.status(400).json({ error: "Choose another existing PrepMatrix account." });
      const doc = new Y.Doc();
      const initial = normalizeResumeBuilderState(req.body, {}, { mode: "editing" });
      writeSharedResume(doc, initial);
      const result = await withFence(db, req, () =>
        collection.insertOne({
          ...owner,
          editor,
          ownerName: req.user.username,
          name: initial.draft.personal.fullName || "Untitled resume",
          state: encode(Y.encodeStateAsUpdate(doc)),
          version: 1,
        }),
      );
      res.status(201).json({ id: String(result.insertedId) });
    }),
  );
  app.put(
    path + "/:id/editor",
    route(async ({ collection, owner, id, db, req, res }) => {
      const editor = await findEditor(db, req);
      if (!editor) return res.status(400).json({ error: "Choose another existing PrepMatrix account." });
      const result = await collection.updateOne(
        { _id: id, ...owner, editor: { $exists: false } },
        { $set: { editor } },
      );
      if (!result.matchedCount)
        return res.status(409).json({ error: "This invitation is no longer available." });
      res.json({ editor: editor.name });
    }),
  );
  app.delete(
    path + "/:id/editor",
    route(async ({ collection, owner, id, res }) => {
      const result = await collection.updateOne(
        { _id: id, ...owner },
        { $unset: { editor: "", "seen.editor": "" } },
      );
      if (!result.matchedCount) return res.sendStatus(404);
      res.json({ ok: true });
    }),
  );
  app.post(
    path + "/:id/sync",
    route(async ({ collection, id, access, req, res }) => {
      const { version, update, vector } = req.body || {};
      if (
        [update, vector].some(
          (value) => value != null && (typeof value !== "string" || value.length > limit),
        )
      )
        return res.sendStatus(413);
      for (let attempt = 0; attempt < 5; attempt++) {
        const filter = { _id: id, ...access };
        // Idle editors only need presence and permission changes.
        const unchanged =
          !update && Number.isSafeInteger(version)
            ? await collection.findOne({ ...filter, version }, { projection: { state: 0 } })
            : null;
        const record = unchanged || (await collection.findOne(filter));
        if (!record)
          return res
            .status(404)
            .json({ error: "This resume is unavailable or your editing access has ended." });
        const isOwner = String(record.userId) === String(req.user._id);
        const role = isOwner ? "owner" : "editor";
        const now = Date.now();
        const changes = {};
        let delta;
        try {
          if (update || version !== record.version) {
            const doc = new Y.Doc();
            Y.applyUpdate(doc, bytes(record.state));
            if (update) {
              Y.applyUpdate(doc, bytes(update));
              const resume = readSharedResume(doc);
              changes.state = encode(Y.encodeStateAsUpdate(doc));
              if (changes.state.length > limit)
                return res.status(413).json({ error: "This shared resume is too large." });
              changes.name = String(resume.draft.personal.fullName || "Untitled resume").slice(0, 120);
              changes.version = record.version + 1;
            }
            delta = encode(Y.encodeStateAsUpdate(doc, vector ? bytes(vector) : undefined));
          }
        } catch {
          return res.status(400).json({ error: "Invalid resume edit." });
        }
        if (!record.seen?.[role] || now - record.seen[role] > 4000) changes["seen." + role] = now;
        if (Object.keys(changes).length) {
          const saved = await collection.updateOne(
            { _id: id, ...access, version: record.version },
            { $set: changes },
          );
          if (!saved.matchedCount) continue;
        }
        const peer = isOwner ? record.editor?.name : record.ownerName;
        return res.json({
          version: changes.version ?? record.version,
          delta,
          isOwner,
          editor: record.editor?.name,
          online: peer && now - (record.seen?.[isOwner ? "editor" : "owner"] || 0) < 15000 ? peer : null,
        });
      }
      res.status(409).json({ error: "Retry this edit." });
    }),
  );
}
