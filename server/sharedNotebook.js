import { createHash } from "node:crypto";
import { normalizeLearningNotebook } from "../src/utils/learningNotebook.js";
import { sharedTopic } from "../src/utils/studyContent.js";
import { LEARNING_NOTEBOOKS_COLLECTION, notebookLimitError, persistenceDocument } from "./learningNotebookStorage.js";

// A lookup key for repeat saves, never the bearer link itself. The notebook
// remains independent if the share changes, expires or is removed.
function importFilter(owner, shareId) {
  return { ...owner, importedShareHash: createHash("sha256").update(shareId).digest("hex") };
}

export async function savedNotebookId(db, owner, shareId) {
  const existing = await db.collection(LEARNING_NOTEBOOKS_COLLECTION).findOne(
    importFilter(owner, shareId), { projection: { _id: 1 } },
  );
  return existing ? String(existing._id) : null;
}

const headings = new Map([
  ["Key points", ["keyPoints", 12, 440]],
  ["In practice", ["applications", 8, 700]],
  ["Common mistakes", ["commonMistakes", 8, 700]],
  ["Revision cues", ["revisionTips", 8, 420]],
]);

// Older links and edited sections only have the displayed text. Recover their
// labeled lists and keep long passages in the notebook's normal subtopic fields.
function textTopic(text) {
  const lines = text.split("\n");
  const topic = {};
  const prose = [];
  for (let i = 0; i < lines.length; i++) {
    const heading = headings.get(lines[i]);
    if (heading && !topic[heading[0]]) {
      const [field, count, length] = heading;
      const rows = [];
      while (lines[i + rows.length + 1]?.startsWith("• ")) rows.push(lines[i + rows.length + 1].slice(2));
      if (rows.length && rows.length <= count && rows.every(row => row && row.length <= length)) {
        topic[field] = rows;
        i += rows.length;
        continue;
      }
    }
    prose.push(lines[i]);
  }
  const body = prose.join("\n").trim();
  const [explanation = "", ...rest] = body.length <= 7200 ? [body] : body.match(/[\s\S]{1,4400}/gu);
  return {
    ...topic, explanation,
    subtopics: rest.map((chunk, i) => ({ title: "Continued · " + (i + 2), explanation: chunk })),
  };
}

export function notebookFromShare(share, profile, now = new Date()) {
  const chapters = new Map();
  const importantQuestions = [];
  const revisedNotes = [];
  const subjectName = share.subject || share.title;
  let topicCount = 0;
  function addTopic(section) {
    const group = section.group || subjectName;
    if (!chapters.has(group)) chapters.set(group, { title: group, topics: [] });
    const detail = section.topic && sharedTopic(section.topic);
    const topic = detail?.text === section.text ? detail.topic : textTopic(section.text);
    chapters.get(group).topics.push({ title: section.title, ...topic });
    topicCount++;
  }
  for (const section of share.sections) {
    const kind = section.kind || (section.group === "Practice" ? "question" : section.group === "Saved notes" ? "note" : "topic");
    if (kind === "question" && section.text.length <= 2400) {
      importantQuestions.push({ question: section.title, answer: section.text });
    } else if (kind === "note" && section.text.length <= 3200) {
      revisedNotes.push({ title: section.title, content: section.text });
    } else {
      addTopic(section);
    }
  }
  // Even a selection consisting solely of practice questions or saved notes
  // needs topic nodes for the mastery map and recall sessions.
  if (!topicCount) share.sections.forEach(addTopic);
  const notebook = normalizeLearningNotebook({
    title: share.title, subjectName, chapters: [...chapters.values()], importantQuestions, revisedNotes,
  }, { profile, now });
  if (!topicCount || notebook.topics.length !== topicCount || notebook.chapters.length !== chapters.size
    || notebook.importantQuestions.length !== importantQuestions.length
    || (revisedNotes.length && notebook.revisedNotes.length !== revisedNotes.length)) return null;
  return notebook;
}

// The caller holds the recipient's academic-profile write fence.
export async function saveSharedNotebook(db, req, owner, share) {
  const collection = db.collection(LEARNING_NOTEBOOKS_COLLECTION);
  const existing = await savedNotebookId(db, owner, share._id);
  if (existing) return { status: 200, body: { notebookId: existing } };
  const limit = await notebookLimitError(collection, req);
  if (limit) return { status: 409, body: limit };
  const now = new Date();
  const notebook = notebookFromShare(share, req.user, now);
  if (!notebook) return { status: 422, body: {
    error: "This selection cannot fit in one notebook. Ask the owner to share fewer topics with distinct names.",
  } };
  const filter = importFilter(owner, share._id);
  const document = persistenceDocument(notebook, owner.userId, owner.academicProfileId, now);
  const saved = await collection.findOneAndUpdate(filter, { $setOnInsert: document }, {
    upsert: true, returnDocument: "after", projection: { _id: 1 },
  });
  return { status: 201, body: { notebookId: String(saved._id) } };
}
