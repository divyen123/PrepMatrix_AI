import { randomBytes } from "node:crypto";
import { trimNoteRichText } from "../src/utils/noteRichText.js";
import { sharedGuideDetail, sharedTopic } from "../src/utils/studyContent.js";
import {
  isEditorNote, noteParticipant, pollSharedNotes, savedNoteId, saveSharedNote, sharedNoteContent, updateSavedCopies,
} from "./sharedNote.js";
import { savedNotebookId, saveSharedNotebook } from "./sharedNotebook.js";
import { savedPreparation, saveSharedPreparation } from "./sharedPreparation.js";
import { saveSharedSchedule, sharedScheduleKey } from "./sharedSchedule.js";
import { getRequestAcademicProfileId, withAcademicProfileWriteFence } from "./profileDataScope.js";

const base = "/api/study-shares";
const token = () => randomBytes(18).toString("base64url");
const types = ["notebook", "placement", "medical", "schedule", "chat", "materials", "note", "map", "paper"];
const preparationTypes = ["placement", "medical"];
// Existing packs can still be read from a direct link.
const readableTypes = [...types, "pack"];
const text = (s, max = 180) => typeof s === "string" ? s.trim().slice(0, max) : "";
const failure = (res, message, code = 400) => res.status(code).json({ error: message });
const missing = res => failure(res, "This link is unavailable, expired or restricted to another account.", 404);
const active = () => ({ revoked: false, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
const isOwner = (doc, owner) => String(doc.userId) === String(owner.userId) && doc.academicProfileId === owner.academicProfileId;
const summary = ({ _id, title, type, subject, ownerName, createdAt, expiresAt, revoked, audience, allowCopy, revision, collaborative }) =>
  ({ id: _id, title, type, subject, ownerName, createdAt, expiresAt, revoked, audience, allowCopy, revision, collaborative });

export function studyRole(doc, owner) {
  if (!readableTypes.includes(doc.type)) return null;
  if (isEditorNote(doc)) return noteParticipant(doc, owner);
  if (isOwner(doc, owner)) return "owner";
  if (doc.revoked || (doc.expiresAt && doc.expiresAt <= new Date())) return null;
  if (doc.audience === "invite") {
    // Invitations issued with earlier permission levels are read-only too.
    return doc.invites.some(item => String(item.id) === String(owner.userId)) ? "viewer" : null;
  }
  return ["link", "public"].includes(doc.audience) ? "viewer" : null;
}

// Store an explicit text snapshot. Do not copy arbitrary source records or profile data.
export function studySections(sections, type) {
  if (!Array.isArray(sections) || !sections.length || sections.length > 300) return null;
  let length = 0;
  const result = [];
  for (const part of sections) {
    const title = text(part?.title, type === "notebook" && part?.kind === "question" ? 600 : 300);
    const body = text(part?.text, 30000);
    if (!title || !body || part.text.trim().length > 30000 || (length += title.length + body.length) > 450000) return null;
    const section = { title, text: body };
    if (type === "notebook") {
      if (["topic", "question", "note"].includes(part.kind)) section.kind = part.kind;
      if (part.kind === "topic" && part.topic) {
        const detail = sharedTopic(part.topic);
        if (detail.text === body) section.topic = detail.topic;
      }
    } else if (preparationTypes.includes(type)) {
      const lesson = type === "medical" ? "module" : "topic";
      if (["overview", "phase", lesson].includes(part.kind)) section.kind = part.kind;
      if (part.detail && (section.kind === lesson || section.kind === "phase")) {
        const content = sharedGuideDetail(section.kind, part.detail);
        if (content.text === body) section.detail = content.detail;
      }
    }
    if (part.href) {
      try {
        const url = new URL(part.href);
        if (url.protocol !== "https:" || url.username || url.password || url.href.length > 2048) return null;
        section.href = url.href;
      } catch { return null; }
    }
    if (["user", "assistant"].includes(part.role)) section.role = part.role;
    if (part.answer === true) section.answer = true;
    if (part.group) section.group = text(part.group);
    result.push(section);
  }
  return result;
}

async function findAccount(db, owner, value) {
  const account = text(value, 160).toLowerCase();
  if (!account) return null;
  // Current accounts store the email as usernameKey. Display names may be
  // shared by different accounts, so never choose the first ambiguous match.
  const lookup = account.includes("@")
    ? [{ emailKey: account }, { usernameKey: account }]
    : [{ usernameKey: account }, { username: account }];
  const matches = await db.collection("users").find({
    $or: lookup, deletingAt: { $exists: false },
  }, { projection: { username: 1 }, ...(!account.includes("@") && { collation: { locale: "en", strength: 2 } }) })
    .limit(2).toArray();
  const user = matches.length === 1 && matches[0];
  return user && String(owner.userId) !== String(user._id) ? { id: user._id, name: user.username } : null;
}

export function registerStudyShareRoutes(app, { getDb, requireAuth, mutationSecurity }) {
  const route = handler => requireAuth(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const db = await getDb();
    const owner = { userId: req.user._id, academicProfileId: getRequestAcademicProfileId(req) };
    const shares = db.collection("studyShares");
    const id = req.params.id;
    if (id && !/^[\w-]{24}$/.test(id)) return missing(res);
    const body = req.body || {};
    // Only transfer the snapshot when it is first opened or access changes.
    const unchanged = id && req.path.endsWith("/session") && Number.isSafeInteger(body.revision);
    let doc = unchanged ? await shares.findOne({ _id: id, revision: body.revision },
      { projection: { sections: 0, messages: 0, history: 0 } }) : null;
    if (id && (!doc || studyRole(doc, owner) !== body.role)) doc = await shares.findOne({ _id: id });
    const role = doc && studyRole(doc, owner);
    if (id && !role) return missing(res);
    const name = req.user.username;
    return handler({ req, res, db, owner, shares, name, id, doc, role, body });
  });

  app.get(base + "/:id/public", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const db = await getDb();
    const doc = await db.collection("studyShares").findOne({ _id: req.params.id, type: { $in: readableTypes }, audience: "public", ...active() });
    if (!doc) return missing(res);
    res.json({ ...summary(doc), sections: doc.sections, role: "guest" });
  });

  app.post(base, mutationSecurity, route(async ({ db, req, owner, name, shares, body, res }) => {
    const title = text(body.title);
    const type = body.type;
    const sections = studySections(body.sections, type);
    if (!types.includes(type) || !title || !sections) return failure(res, "Select up to 300 nonempty sections, with at most 30,000 characters each and 450,000 in total. Use HTTPS links.");
    if (type === "medical" && body.fictional !== true) return failure(res, "Only fictional training cases can be shared.");
    const audience = body.audience;
    if (!["invite", "link", "public"].includes(audience)) return failure(res, "Choose who can view this link.");
    const collaborative = body.permission === "editor";
    if (collaborative && (type !== "note" || audience !== "invite" || sections.length !== 1)) {
      return failure(res, "Invite one account to edit a copy of a single note.");
    }
    if (collaborative) sections[0] = { title, text: sections[0].text };
    const invites = [];
    if (audience === "invite") {
      const account = await findAccount(db, owner, body.account);
      if (!account) return failure(res, "Enter a unique PrepMatrix username or your friend's account email.");
      invites.push({ ...account, role: collaborative ? "editor" : "viewer" });
    }
    const days = [0, 1, 7, 30].includes(body.days) ? body.days : 7;
    const doc = {
      _id: token(), ...owner, ownerName: name, title, type, sections, createdAt: new Date(),
      ...(type === "notebook" && { subject: text(body.subject, 140) }),
      expiresAt: days ? new Date(Date.now() + days * 86400000) : null, audience, invites,
      ...(collaborative && { collaborative: true }),
      allowCopy: !collaborative && body.allowCopy === true, revoked: false, revision: 1,
    };
    const copy = await withAcademicProfileWriteFence(db, req, async () => {
      await shares.insertOne(doc);
      if (!collaborative) return;
      try {
        return (await saveSharedNote(db, owner, doc, "owner")).body.note;
      } catch (error) {
        await shares.deleteOne({ _id: doc._id, ...owner });
        throw error;
      }
    });
    res.status(201).json({ ...summary(doc), ...(copy && { note: copy }) });
  }));

  app.post(base + "/note-updates", mutationSecurity, route(async ({ db, owner, body, res }) => {
    const versions = body.versions;
    if (!versions || typeof versions !== "object" || Array.isArray(versions)) return failure(res, "Missing note revisions.");
    res.json({ updates: await pollSharedNotes(db, owner, versions) });
  }));

  app.post(base + "/:id/edit-note", mutationSecurity, route(async ({ db, req, shares, owner, id, doc, role, body, res }) => {
    if (!isEditorNote(doc) || (role === "editor" && !doc.editorProfileId)) return missing(res);
    const title = text(body.title);
    const details = text(body.details, 30000);
    if (!title || !details || body.title.trim().length > 180 || body.details.trim().length > 30000
      || !Number.isSafeInteger(body.revision)) {
      return failure(res, "Enter a title of up to 180 characters and details of up to 30,000 characters.");
    }
    // Older clients send only plain text. Preserve formatting on a title-only
    // edit, but never attach segments from a different version of the text.
    const segments = trimNoteRichText(body.detailsRich ?? doc.sections[0].detailsRich);
    const detailsRich = segments.map(part => part.text).join("") === details ? segments : [];
    if (detailsRich.some(part => part.href.length > 2048)
      || detailsRich.reduce((size, part) => size + part.href.length, title.length + details.length) > 450000) {
      return failure(res, "Shorten the links in this shared note. Each URL can have up to 2,048 characters.");
    }
    const result = await withAcademicProfileWriteFence(db, req, async () => {
      if (!await savedNoteId(db, owner, id)) return null;
      const participant = role === "owner" ? owner : { "invites.id": owner.userId, editorProfileId: owner.academicProfileId };
      const updated = await shares.findOneAndUpdate({
        _id: id, type: "note", collaborative: true, audience: "invite", "invites.0.role": "editor",
        ...participant, ...active(), revision: body.revision,
      }, {
        $set: { title, sections: [{ title, text: details, detailsRich }], updatedAt: new Date() }, $inc: { revision: 1 },
      }, { returnDocument: "after" });
      if (!updated) {
        const current = await shares.findOne({ _id: id });
        if (!current || studyRole(current, owner) !== role) return null;
        return { conflict: true, content: sharedNoteContent(current, role) };
      }
      await updateSavedCopies(db, updated);
      return { content: sharedNoteContent(updated, role) };
    });
    if (!result) return missing(res);
    if (result.conflict) return res.status(409).json({
      error: "The shared copy has changed. Review the latest version before saving.", latest: result.content,
    });
    res.json(result);
  }));

  app.post(base + "/:id/manage", mutationSecurity, route(async ({ doc, shares, id, role, db, owner, body, res }) => {
    if (role !== "owner") return missing(res);
    const filter = { _id: id, ...owner };
    if (body.action === "revoke") {
      await shares.deleteOne(filter);
      return res.json({ ok: true });
    }
    if (doc.audience === "private") return missing(res);
    if (isEditorNote(doc) && body.action !== "expiry") {
      return failure(res, "This edited copy is restricted to the original invitation.", 403);
    }
    let update;
    const copyPermission = (body.action === "notebookCopying" && doc.type === "notebook")
      || (body.action === "noteCopying" && doc.type === "note")
      || (body.action === "scheduleCopying" && doc.type === "schedule")
      || (body.action === "preparationCopying" && preparationTypes.includes(doc.type));
    if (copyPermission && typeof body.allowCopy === "boolean") {
      update = { allowCopy: body.allowCopy };
    } else if (body.action === "access" && ["invite", "link"].includes(body.audience)) {
      update = { audience: body.audience };
    } else if (body.action === "expiry" && [0, 1, 7, 30].includes(body.days)) {
      update = { expiresAt: body.days ? new Date(Date.now() + body.days * 86400000) : null };
    } else if (body.action === "remove") {
      update = { invites: doc.invites.filter(item => item.name !== body.name) };
    } else if (body.action === "invite") {
      const account = await findAccount(db, owner, body.account);
      if (!account) return failure(res, "Choose another existing PrepMatrix account.");
      const invites = doc.invites.filter(item => String(item.id) !== String(account.id));
      if (invites.length >= 30) return failure(res, "This invitation list is full.");
      update = { invites: [...invites, { ...account, role: "viewer" }] };
    } else return failure(res, "Unknown permission change.");
    const result = await shares.updateOne({ ...filter, revision: doc.revision }, { $set: update, $inc: { revision: 1 } });
    if (!result.matchedCount) return failure(res, "The link changed. Refresh and try again.", 409);
    res.json({ ok: true });
  }));

  const saveCopy = allowedTypes => route(async ({ db, req, shares, owner, res, id, doc, body }) => {
    if (!allowedTypes.includes(doc.type)) return missing(res);
    const result = await withAcademicProfileWriteFence(db, req, async () => {
      // Recheck access after acquiring the recipient’s write lock.
      let share = await shares.findOne({ _id: id, type: doc.type, ...active() });
      const role = share && studyRole(share, owner);
      if (!role) return null;
      if (isEditorNote(share)) {
        // Accept into the selected academic profile exactly once.
        if (role === "editor" && !share.editorProfileId) {
          share = await shares.findOneAndUpdate({
            _id: id, "invites.id": owner.userId, editorProfileId: null, ...active(),
          }, { $set: { editorProfileId: owner.academicProfileId } }, { returnDocument: "after" });
          if (!share) return null;
          try {
            return await saveSharedNote(db, owner, share, role);
          } catch (error) {
            await shares.updateOne({ _id: id, "invites.id": owner.userId, editorProfileId: owner.academicProfileId },
              { $unset: { editorProfileId: "" } });
            throw error;
          }
        }
        return saveSharedNote(db, owner, share, role);
      }
      if (!share.allowCopy && role !== "owner") return {
        status: 403, body: { error: "The owner has disabled independent copies of this item." },
      };
      if (share.type === "note") return saveSharedNote(db, owner, share);
      if (share.type === "schedule") return saveSharedSchedule(db, owner, share, body);
      return share.type === "notebook" ? saveSharedNotebook(db, req, owner, share) : saveSharedPreparation(db, req, share);
    });
    if (!result) return missing(res);
    res.status(result.status).json(result.body);
  });
  app.post(base + "/:id/note", mutationSecurity, saveCopy(["note"]));
  app.post(base + "/:id/notebook", mutationSecurity, saveCopy(["notebook"]));
  app.post(base + "/:id/preparation", mutationSecurity, saveCopy(preparationTypes));
  app.post(base + "/:id/schedule", mutationSecurity, saveCopy(["schedule"]));

  app.post(base + "/:id/session", mutationSecurity, route(async ({ db, req, doc, role, owner, body, res, id }) => {
    if (body.action) return failure(res, "Shared content is read-only.", 403);
    const result = { ...summary(doc), role };
    if (doc.sections) {
      result.sections = doc.sections;
      if (doc.type === "note") result.noteId = await savedNoteId(db, owner, id);
      if (doc.type === "notebook") result.notebookId = await savedNotebookId(db, owner, id);
      if (doc.type === "schedule") result.scheduleKey = sharedScheduleKey(id);
      if (preparationTypes.includes(doc.type)) Object.assign(result, await savedPreparation(db, req, doc));
      if (role === "owner") result.invites = doc.invites.map(({ name }) => ({ name, role: isEditorNote(doc) ? "editor" : "viewer" }));
    }
    res.json(result);
  }));
}
