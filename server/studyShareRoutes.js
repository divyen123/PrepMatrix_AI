import { randomBytes } from "node:crypto";
import { sharedGuideDetail, sharedTopic } from "../src/utils/studyContent.js";
import { savedNotebookId, saveSharedNotebook } from "./sharedNotebook.js";
import { savedPreparation, saveSharedPreparation } from "./sharedPreparation.js";
import { saveSharedSchedule, sharedScheduleKey } from "./sharedSchedule.js";
import { getRequestAcademicProfileId, withAcademicProfileWriteFence } from "./profileDataScope.js";

const base = "/api/study-shares";
const token = () => randomBytes(18).toString("base64url");
const types = ["notebook", "placement", "medical", "schedule", "chat", "materials", "note", "map", "paper", "pack", "room"];
const preparationTypes = ["placement", "medical"];
const roles = ["viewer", "contributor", "editor"];
const text = (s, max = 180) => typeof s === "string" ? s.trim().slice(0, max) : "";
const failure = (res, message, code = 400) => res.status(code).json({ error: message });
const missing = res => failure(res, "This link is unavailable, expired or restricted to another account.", 404);
const active = () => ({ revoked: false, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
const isOwner = (doc, owner) => String(doc.userId) === String(owner.userId) && doc.academicProfileId === owner.academicProfileId;
const summary = ({ _id, title, type, subject, ownerName, createdAt, expiresAt, revoked, audience, allowCopy, revision }) =>
  ({ id: _id, title, type, subject, ownerName, createdAt, expiresAt, revoked, audience, allowCopy, revision });

export function studyRole(doc, owner) {
  if (isOwner(doc, owner)) return "owner";
  if (doc.audience === "private" || doc.revoked || (doc.expiresAt && doc.expiresAt <= new Date())) return null;
  const invite = doc.invites.find(item => String(item.id) === String(owner.userId));
  if (invite) return invite.role;
  if (doc.audience === "invite") return null;
  return doc.type === "room" ? "contributor" : "viewer";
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
    const section = { title, text: body, version: 1 };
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
  const user = await db.collection("users").findOne({
    $or: [{ emailKey: account }, { usernameKey: account }], deletingAt: { $exists: false },
  }, { projection: { username: 1 } });
  return user && String(owner.userId) !== String(user._id) ? { id: user._id, name: user.username } : null;
}

export function registerStudyShareRoutes(app, { getDb, requireAuth, mutationSecurity }) {
  const route = handler => requireAuth(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const db = await getDb();
    const owner = { userId: req.user._id, academicProfileId: getRequestAcademicProfileId(req) };
    const shares = db.collection("studyShares");
    const visits = db.collection("studyVisits");
    const buddies = db.collection("studyBuddies");
    const id = req.params.id;
    if (id && !/^[\w-]{24}$/.test(id)) return missing(res);
    const body = req.body || {};
    // Idle clients only need access changes, the room clock and active participants.
    // Read the latest content if the stored revision or the account's role changed.
    const poll = id && req.path.endsWith("/session") && !body.action && Number.isSafeInteger(body.revision);
    let doc = poll ? await shares.findOne({ _id: id, revision: body.revision },
      { projection: { sections: 0, messages: 0, history: 0 } }) : null;
    if (id && (!doc || studyRole(doc, owner) !== body.role)) doc = await shares.findOne({ _id: id });
    const role = doc && studyRole(doc, owner);
    if (id && !role) return missing(res);
    const name = req.user.username;
    return handler({ req, res, db, owner, shares, visits, buddies, name, id, doc, role, body });
  });

  app.get(base + "/:id/public", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const db = await getDb();
    const doc = await db.collection("studyShares").findOne({ _id: req.params.id, audience: "public", ...active() });
    if (!doc) return missing(res);
    res.json({ ...summary(doc), sections: doc.sections, role: "guest" });
  });

  app.get(base, route(async ({ owner, shares, visits, res }) => {
    const recent = await visits.find(owner).sort({ opened: -1 }).limit(250).toArray();
    const projection = { sections: 0, messages: 0, history: 0, participants: 0 };
    const docs = await shares.find({
      $or: [owner, { "invites.id": owner.userId }, { _id: { $in: recent.map(v => v.share) } }],
    }, { projection }).sort({ createdAt: -1 }).limit(500).toArray();
    const items = docs.flatMap(doc => {
      const role = studyRole(doc, owner);
      if (!role || (role === "owner" && (doc.revoked || (doc.expiresAt && doc.expiresAt <= new Date())))) return [];
      const visit = recent.find(v => v.share === doc._id);
      return [{ ...summary(doc), role, opened: visit?.opened, favorite: !!visit?.favorite }];
    });
    res.json({ items });
  }));

  app.post(base, mutationSecurity, route(async ({ db, req, owner, name, shares, body, res }) => {
    const title = text(body.title);
    const type = body.type;
    const sections = studySections(body.sections, type);
    if (!types.includes(type) || !title || !sections) return failure(res, "Select up to 300 nonempty sections, with at most 30,000 characters each and 450,000 in total. Use HTTPS links.");
    if (type === "medical" && body.fictional !== true) return failure(res, "Only fictional training cases can be shared.");
    const audience = ["private", "invite", "link", "public"].includes(body.audience) ? body.audience : "private";
    if (type === "room" && !["invite", "link"].includes(audience)) return failure(res, "Rooms require signed-in members.");
    const invites = [];
    if (audience === "invite") {
      const account = await findAccount(db, owner, body.account);
      if (!account) return failure(res, "Choose another existing PrepMatrix account.");
      invites.push({ ...account, role: roles.includes(body.role) ? body.role : "viewer" });
    }
    const days = audience === "private" ? 0 : [0, 1, 7, 30].includes(body.days) ? body.days : 7;
    const doc = {
      _id: token(), ...owner, ownerName: name, title, type, sections, createdAt: new Date(),
      ...(type === "notebook" && { subject: text(body.subject, 140) }),
      expiresAt: days ? new Date(Date.now() + days * 86400000) : null, audience, invites,
      allowCopy: body.allowCopy === true && type !== "room", revoked: false, revision: 1, messages: [], history: [],
      clock: null,
    };
    await withAcademicProfileWriteFence(db, req, () => shares.insertOne(doc));
    res.status(201).json(summary(doc));
  }));

  app.post(base + "/:id/manage", mutationSecurity, route(async ({ doc, shares, id, role, db, owner, body, res }) => {
    if (role !== "owner") return missing(res);
    const filter = { _id: id, ...owner };
    if (body.action === "revoke") {
      await shares.deleteOne(filter);
      await db.collection("studyVisits").deleteMany({ share: id });
      return res.json({ ok: true });
    }
    if (doc.audience === "private") return missing(res);
    let update;
    const copyPermission = (body.action === "notebookCopying" && doc.type === "notebook")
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
    } else if (body.action === "invite" && roles.includes(body.role)) {
      const account = await findAccount(db, owner, body.account);
      if (!account) return failure(res, "Choose another existing PrepMatrix account.");
      const invites = doc.invites.filter(item => String(item.id) !== String(account.id));
      if (invites.length >= 30) return failure(res, "This invitation list is full.");
      update = { invites: [...invites, { ...account, role: body.role }] };
    } else return failure(res, "Unknown permission change.");
    const result = await shares.updateOne({ ...filter, revision: doc.revision }, { $set: update, $inc: { revision: 1 } });
    if (!result.matchedCount) return failure(res, "The link changed. Refresh and try again.", 409);
    if (body.action === "expiry") await db.collection("studyVisits").updateMany({ share: id }, { $set: { expiresAt: update.expiresAt } });
    res.json({ ok: true });
  }));

  const saveCopy = allowedTypes => route(async ({ db, req, shares, owner, res, id, doc, body }) => {
    if (!allowedTypes.includes(doc.type)) return missing(res);
    const result = await withAcademicProfileWriteFence(db, req, async () => {
      // Permissions or the shared text may have changed while waiting for the lock.
      const share = await shares.findOne({ _id: id, type: doc.type, ...active() });
      const role = share && studyRole(share, owner);
      if (!role) return null;
      if (!share.allowCopy && role !== "owner") return {
        status: 403, body: { error: "The owner has disabled independent copies of this item." },
      };
      if (share.type === "schedule") return saveSharedSchedule(db, owner, share, body);
      return share.type === "notebook" ? saveSharedNotebook(db, req, owner, share) : saveSharedPreparation(db, req, share);
    });
    if (!result) return missing(res);
    res.status(result.status).json(result.body);
  });
  app.post(base + "/:id/notebook", mutationSecurity, saveCopy(["notebook"]));
  app.post(base + "/:id/preparation", mutationSecurity, saveCopy(preparationTypes));
  app.post(base + "/:id/schedule", mutationSecurity, saveCopy(["schedule"]));

  app.post(base + "/:id/session", mutationSecurity, route(async ({ db, req, doc, role, name, owner, visits, shares, body, res, id }) => {
    const mine = { ...owner, share: id };
    const personal = { opened: new Date(), expiresAt: doc.expiresAt };
    if (typeof body.favorite === "boolean") personal.favorite = body.favorite;
    if (doc.type === "room" || ["editor", "contributor", "owner"].includes(role)) {
      personal.name = name;
      personal.active = new Date();
      personal.section = text(body.section, 80);
      if (doc.type === "room" && typeof body.progress === "string") personal.progress = text(body.progress, 100);
    }
    if (body.action === "copy") {
      if ((!doc.allowCopy && role !== "owner") || doc.type === "room") return missing(res);
      const copy = {
        _id: token(), ...owner, ownerName: name, title: text(doc.title + " (copy)"), type: doc.type,
        ...(doc.type === "notebook" && { subject: doc.subject }),
        sections: doc.sections, createdAt: new Date(), expiresAt: null, audience: "private",
        invites: [], allowCopy: true, revoked: false, revision: 1, messages: [], history: [], clock: null,
      };
      await withAcademicProfileWriteFence(db, req, () => shares.insertOne(copy));
      return res.json(summary(copy));
    }
    if (body.action) {
      if (role === "viewer") return missing(res);
      const filter = { _id: id, ...active(), revision: doc.revision };
      const change = { $inc: { revision: 1 } };
      if (body.action === "comment" && text(body.message)) {
        change.$push = { messages: { $each: [{ name, at: new Date(), message: text(body.message, 1200), section: personal.section }], $slice: -100 } };
      } else if (body.action === "edit" && ["owner", "editor"].includes(role) && Number.isInteger(body.index)) {
        const section = doc.sections[body.index];
        const next = text(body.text, 30000);
        if (!section || !next || body.text.trim().length > 30000) return failure(res, "Enter up to 30,000 characters.");
        if (section.version !== body.version) return failure(res, "This section changed. Compare your draft with the latest text and reopen it to edit.", 409);
        const currentSize = doc.sections.reduce((sum, part) => sum + part.title.length + part.text.length, 0);
        if (currentSize - section.text.length + next.length > 450000) return failure(res, "The full shared document is limited to 450,000 characters.");
        const field = "sections." + body.index;
        change.$set = { [field + ".text"]: next };
        if (section.topic && next !== section.text) change.$unset = { [field + ".topic"]: "" };
        if (section.detail && next !== section.text) change.$unset = { [field + ".detail"]: "" };
        change.$inc[field + ".version"] = 1;
        change.$push = { history: { $each: [{ name, at: new Date(), index: body.index, previous: section.text }], $slice: -20 } };
      } else if (role === "owner" && doc.type === "room" && body.action === "clock") {
        change.$set = { clock: [15, 25, 50, 90].includes(body.minutes) ? new Date(Date.now() + body.minutes * 60000) : null };
      } else return failure(res, "This action is unavailable.", 403);
      const result = await shares.findOneAndUpdate(filter, change, { returnDocument: "after" });
      if (!result) return failure(res, "The session changed. Try again.", 409);
      doc = result;
    }
    const visit = await visits.findOneAndUpdate(mine, { $set: personal }, { upsert: true, returnDocument: "after" });
    const participants = await visits.find({ share: id, active: { $gt: new Date(Date.now() - 15000) } },
      { projection: { _id: 0, name: 1, section: 1, progress: 1 } }).limit(40).toArray();
    const result = { ...summary(doc), role, favorite: !!visit.favorite, participants, clock: doc.clock, now: Date.now() };
    if (body.revision !== doc.revision || body.role !== role) {
      if (doc.type === "notebook") result.notebookId = await savedNotebookId(db, owner, id);
      if (doc.type === "schedule") result.scheduleKey = sharedScheduleKey(id);
      if (preparationTypes.includes(doc.type)) Object.assign(result, await savedPreparation(db, req, doc));
      result.sections = doc.sections;
      result.messages = doc.messages;
      if (["owner", "editor"].includes(role)) result.history = doc.history;
      if (role === "owner") result.invites = doc.invites.map(({ name, role }) => ({ name, role }));
    }
    res.json(result);
  }));

  const access = owner => ({ $or: [owner, { "friend.id": owner.userId }] });
  app.get("/api/study-buddies", route(async ({ buddies, owner, res }) => {
    const list = await buddies.find(access(owner)).limit(100).toArray();
    res.json({ items: list.map(item => {
      const sender = isOwner(item, owner);
      return { id: item._id, sender, name: sender ? item.friend.name : item.name, accepted: item.accepted,
        mine: item[sender ? "first" : "second"], theirs: item[sender ? "second" : "first"] };
    }) });
  }));
  app.post("/api/study-buddies", mutationSecurity, route(async ({ buddies, owner, body, name, db, req, res }) => {
    if (body.action === "request") {
      const friend = await findAccount(db, owner, body.account);
      if (!friend) return failure(res, "Choose another existing PrepMatrix account.");
      const pair = [String(owner.userId), String(friend.id)].sort().join("-");
      const result = await withAcademicProfileWriteFence(db, req, () => buddies.updateOne({ pair }, {
        $setOnInsert: { _id: token(), ...owner, friend, name, accepted: false, first: {}, second: {} },
      }, { upsert: true }));
      if (!result.upsertedCount) return failure(res, "A connection or invitation already exists.");
    } else {
      const filter = { _id: text(body.id), ...access(owner) };
      const item = await buddies.findOne(filter);
      if (!item) return missing(res);
      const sender = isOwner(item, owner);
      if (body.action === "remove") await buddies.deleteOne(filter);
      else if (!sender && body.action === "accept") await buddies.updateOne(filter, { $set: { accepted: true } });
      else if (item.accepted && body.action === "update") {
        const key = sender ? "first" : "second";
        const update = typeof body.reaction === "string" ? { [key + ".reaction"]: text(body.reaction, 24) }
          : { [key + ".goal"]: text(body.goal), [key + ".stats"]: text(body.stats, 80) };
        await buddies.updateOne(filter, { $set: update });
      } else return missing(res);
    }
    res.json({ ok: true });
  }));
}
