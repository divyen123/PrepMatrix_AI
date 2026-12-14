import { getRevisedNoteTopicIds } from "./learningRevisedNoteActions.js";

const list = items => Array.isArray(items) ? items : [];
export function worktreeItem(name, nodes) {
  const title = name.trim() || "Mind map";
  const labels = new Map(nodes.map(node => [node.id, node.label]));
  return {
    title, type: "map",
    sections: nodes.map(node => ({
      title: node.label, group: labels.get(node.parentId) || title,
      text: node.label,
    })),
  };
}
export const scheduleItem = days => ({
  type: "schedule", title: "Study schedule",
  sections: days.flatMap((day, i) => list(day.tasks).filter(task => task.task && !task.examId && !task.secureExamId).map(task => ({
    group: "Day " + (i + 1) + (day.date ? " · " + day.date : ""),
    title: task.time || "Morning", text: task.task,
  }))),
});
const lines = (...parts) => parts.flat(Infinity).filter(v => typeof v === "string" && v.trim()).join("\n");
const bullets = (heading, items) => list(items).length ? [heading, items.map(s => "• " + s)] : [];

// Use the same allowlist for the share preview and the server-side snapshot.
// Only teaching content that appears in the preview is portable.
const string = value => typeof value === "string" ? value.trim() : "";
const strings = values => list(values).map(string).filter(Boolean);
const teachingText = t => ({
  explanation: string(t.explanation) || string(t.summary),
  keyPoints: strings(t.keyPoints),
  examples: strings(t.examples),
});
export function sharedTopic(t) {
  const topic = {
    ...teachingText(t),
    learningObjectives: strings(t.learningObjectives),
    applications: strings(t.applications),
    commonMistakes: strings(t.commonMistakes),
    revisionTips: strings(t.revisionTips),
    subtopics: list(t.subtopics).filter(s => string(s?.title)).map(s => ({
      title: string(s.title), ...teachingText(s),
    })),
  };
  const text = lines(topic.explanation, bullets("Learning objectives", topic.learningObjectives),
    bullets("Key points", topic.keyPoints), topic.examples,
    topic.subtopics.map(s => [s.title, s.explanation, s.keyPoints, s.examples]),
    bullets("In practice", topic.applications), bullets("Common mistakes", topic.commonMistakes),
    bullets("Revision cues", topic.revisionTips));
  return { topic, text };
}
const plan = items => list(items).map(p => ({ title: p.title, text: lines(p.description, p.actions), group: "Study plan" }));
export function notebookItem(book, map = false) {
  const notes = list(book.revisedNotes).map(note => ({ note, ids: getRevisedNoteTopicIds(note, book) }));
  const sections = list(book.chapters).flatMap(c => list(c.topics).map(t => {
    const legacy = notes.filter(v => v.ids.length === 1 && v.ids[0] === t.id).map(v => v.note);
    const section = { title: t.title, group: c.title };
    if (map) return { ...section, text: lines(t.summary, t.keyPoints, list(t.subtopics).map(s => s.title)) || t.title };
    const { text, topic } = sharedTopic({
      ...t, explanation: t.explanation || lines(legacy.map(n => n.content)),
      keyPoints: [...new Set([...list(t.keyPoints), ...legacy.flatMap(n => list(n.keyPoints))])],
      revisionTips: [...new Set([...list(t.revisionTips), ...legacy.flatMap(n => list(n.revisionTips))])],
    });
    return { ...section, kind: "topic", topic, text: text || t.title };
  }));
  if (!map) {
    for (const { note, ids } of notes) {
      if (ids.length !== 1 && note.content) sections.push({
        kind: "note", group: "Saved notes", title: note.title || "Study notes", text: lines(note.content, note.keyPoints, note.revisionTips),
      });
    }
    for (const q of list(book.importantQuestions)) {
      if (q.question && q.answer) sections.push({ kind: "question", group: "Practice", title: q.question, text: q.answer });
    }
  }
  return { type: map ? "map" : "notebook", title: book.title, subject: book.subjectName, sections };
}
export const guideItem = guide => ({
  type: "placement", title: guide.targetRole || "Placement preparation",
  sections: [
    { title: "Overview", text: guide.overview },
    ...list(guide.topics).map(t => ({
      title: t.title, text: lines(t.summary, t.explanation, t.whyItMatters,
        list(t.interviewQuestions).map(q => typeof q === "string" ? q : [q.question, q.answer, q.guidance]),
        list(t.practiceSteps).map(s => typeof s === "string" ? s : [s.title, s.text, s.step, s.description, s.explanation])),
    })), ...plan(guide.preparationPlan),
  ].filter(p => p.text),
});
export const medicalItem = guide => ({
  type: "medical", title: guide.trainingTitle || "Medical training",
  sections: [
    { title: "Overview", text: guide.overview },
    ...list(guide.modules).map(m => ({
      title: m.title, group: "Fictional training case",
      text: lines(m.conceptOverview, m.whyItMatters, m.fictionalCase?.summary, m.fictionalCase?.learningObjective,
        list(m.reasoningSteps).map(s => [s.prompt, s.explanation]),
        list(m.differentials).map(s => [s.name, s.rationale, s.distinguishingClues]),
        list(m.investigations).map(s => [s.name, s.rationale, s.expectedPattern]),
        list(m.vivaChecks).map(q => [q.question, q.guidance]),
        m.practiceSteps, m.managementPrinciples, m.redFlags),
    })), ...plan(guide.trainingPlan),
  ].filter(p => p.text),
});
export const chatItem = (title, messages) => ({
  type: "chat", title: title || "AI conversation",
  sections: messages.filter(m => ["user", "assistant"].includes(m.role) && m.text?.trim()).map(m => ({
    title: m.role === "user" ? "Student" : "Study assistant", role: m.role, text: m.text,
  })),
});
export const noteItem = note => ({
  type: "note", title: note.topic, sections: [{ title: note.topic, text: lines(note.details, note.leftTopics) || note.topic }],
});
export const materialItem = items => ({
  type: "materials", title: items.length === 1 ? items[0].title : "Study materials",
  sections: items.map(m => ({ title: m.title, href: m.href || undefined, group: m.subject,
    text: lines(m.provider, m.author, m.description, m.isbn) || m.title })),
});
export const paperItem = paper => ({
  type: "paper", title: paper.paperTitle || paper.title || "Practice paper",
  sections: (paper.questions || list(paper.sections).flatMap(s => s.questions)).flatMap((q, i) => {
    const part = { title: "Question " + (i + 1), text: lines(q.question || q.text || q.prompt, q.options || q.choices) };
    const answer = q.modelAnswer ?? q.answer ?? q.correctAnswer ?? q.correctOption;
    if (paper.includeAnswerKey === false || answer == null) return [part];
    return [part, { title: "Answer " + (i + 1), answer: true, text: lines(String(answer), q.explanation) }];
  }),
});
