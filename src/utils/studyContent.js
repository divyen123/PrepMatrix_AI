import { getRevisedNoteTopicIds } from "./learningRevisedNoteActions.js";
import { getScheduleDateKey } from "./scheduleDates.js";
import { scheduleSectionTime } from "./sharedSchedule.js";
import { studyVisualLines } from "./studyVisual.js";

export const studyHistories = {
  note: { name: "Notes", endpoint: "note", save: "Save to my notes", open: "Open my note", item: "note", action: "noteCopying" },
  notebook: { name: "Notebook Preparation", endpoint: "notebook", save: "Save to my notebooks", view: "notebook", open: "Open my notebook", item: "notebook", action: "notebookCopying" },
  placement: { name: "Placement Preparation", endpoint: "preparation", view: "career", open: "Open my placement guide", item: "guide", action: "preparationCopying" },
  medical: { name: "Medical Training", endpoint: "preparation", view: "medical", open: "Open my medical training", item: "guide", action: "preparationCopying" },
  schedule: { name: "Planner", item: "schedule", action: "scheduleCopying" },
};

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
export const scheduleItem = (days, startDate) => ({
  type: "schedule", title: "Study schedule",
  sections: days.flatMap((day, i) => {
    const date = getScheduleDateKey(day, i, startDate);
    const group = "Day " + (day.day || i + 1) + (date ? " · " + date : "");
    return list(day.tasks).filter(task => task.task && !task.examId && !task.secureExamId)
      .map(task => ({ group, title: scheduleSectionTime(task), text: task.task }));
  }),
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
const checks = items => list(items).map(q => ({
  question: string(q) || string(q?.question),
  guidance: string(q?.answer) || string(q?.guidance),
})).filter(q => q.question);
const checkLines = items => items.map(q => [q.question, q.guidance]);

// A share carries just the exercises rendered in the preview. The recipient
// gets fresh IDs for practice, planner items and chat sessions.
export function sharedGuideDetail(kind, value) {
  if (kind === "phase") {
    const detail = { description: string(value.description), actions: strings(value.actions) };
    return { detail, text: lines(detail.description, detail.actions) };
  }
  const whyItMatters = string(value.whyItMatters);
  const practiceSteps = list(value.practiceSteps).map(s => string(s) ||
    lines(string(s?.title), string(s?.text), string(s?.step), string(s?.description), string(s?.explanation))).filter(Boolean);
  if (kind === "topic") {
    const detail = {
      explanation: lines(string(value.summary), string(value.explanation)),
      whyItMatters, interviewQuestions: checks(value.interviewQuestions), practiceSteps,
    };
    return { detail, text: lines(detail.explanation, whyItMatters, checkLines(detail.interviewQuestions), practiceSteps) };
  }
  const detail = {
    conceptOverview: string(value.conceptOverview), whyItMatters,
    fictionalCase: {
      summary: string(value.fictionalCase?.summary),
      learningObjective: string(value.fictionalCase?.learningObjective),
    },
    reasoningSteps: list(value.reasoningSteps).map(s => ({
      prompt: string(s?.prompt), explanation: string(s?.explanation),
    })).filter(s => s.prompt || s.explanation),
    differentials: list(value.differentials).map(s => ({
      name: string(s?.name), rationale: string(s?.rationale), distinguishingClues: strings(s?.distinguishingClues),
    })).filter(s => s.name),
    investigations: list(value.investigations).map(s => ({
      name: string(s?.name), rationale: string(s?.rationale), expectedPattern: string(s?.expectedPattern),
    })).filter(s => s.name),
    vivaChecks: checks(value.vivaChecks), practiceSteps,
    managementPrinciples: strings(value.managementPrinciples), redFlags: strings(value.redFlags),
  };
  const text = lines(detail.conceptOverview, whyItMatters, detail.fictionalCase.summary, detail.fictionalCase.learningObjective,
    detail.reasoningSteps.map(s => [s.prompt, s.explanation]),
    detail.differentials.map(s => [s.name, s.rationale, s.distinguishingClues]),
    detail.investigations.map(s => [s.name, s.rationale, s.expectedPattern]),
    checkLines(detail.vivaChecks), practiceSteps, detail.managementPrinciples, detail.redFlags);
  return { detail, text };
}
const plan = items => list(items).map(p => ({
  title: p.title, group: "Study plan", kind: "phase", ...sharedGuideDetail("phase", p),
}));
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
    { kind: "overview", title: "Overview", text: guide.overview },
    ...list(guide.topics).map(t => ({ title: t.title, kind: "topic", ...sharedGuideDetail("topic", t) })),
    ...plan(guide.preparationPlan),
  ].filter(p => p.text),
});
export const medicalItem = guide => ({
  type: "medical", title: guide.trainingTitle || "Medical training",
  sections: [
    { kind: "overview", title: "Overview", text: guide.overview },
    ...list(guide.modules).map(m => ({
      title: m.title, group: "Fictional training case", kind: "module", ...sharedGuideDetail("module", m),
    })), ...plan(guide.trainingPlan),
  ].filter(p => p.text),
});
export const chatItem = (title, messages) => ({
  type: "chat", title: title || "AI conversation",
  sections: messages.filter(m => ["user", "assistant"].includes(m.role) && m.text?.trim()).map(m => ({
    title: m.role === "user" ? "Student" : "Study assistant", role: m.role,
    text: [m.text, studyVisualLines(m.visual).join("\n")].filter(Boolean).join("\n\n"),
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
