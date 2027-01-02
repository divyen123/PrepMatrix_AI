import { hasLearningNodeAchievement, normalizeLearningState } from "./learningMastery.js";
import { getSubjectStudyUnitRecords, normalizeSubjectTopics } from "./subjectPlanning.js";

const key = value => String(value || "").normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const list = value => Array.isArray(value) ? value : [];

// A subject's focus topics are a flat list. Only group them when there is a
// saved assignment, a matching notebook outline, or a single possible chapter.
export function subjectOutline(subject) {
  const units = getSubjectStudyUnitRecords(subject);
  return units.filter(unit => unit.unitType === "chapter").map(unit => ({
    id: unit.unitKey, title: unit.label, number: unit.unitIndex + 1,
  }));
}

export function notebookOutline(subject, notebooks) {
  return list(notebooks).filter(book => !book.artifactKind && key(book.subjectName) === key(subject.name))
    .map(book => {
      const { nodes } = normalizeLearningState(book.learningState, { notebook: book });
      return list(book.chapters).map(chapter => ({
        title: chapter.title,
        topics: list(chapter.topics).map(topic => {
          const node = nodes[topic.id];
          return {
            title: topic.title,
            notebookId: book.id || book._id,
            topicId: topic.id,
            learned: hasLearningNodeAchievement(node),
            score: node?.attempts?.some(attempt => attempt.score != null) ? Math.round(node.masteryScore) : null,
          };
        }),
      }));
    });
}

export function buildSubjectSyllabus(subject, outlines = []) {
  const chapters = subjectOutline(subject).map(group => ({ ...group, topics: [] }));
  const groups = [...chapters];
  const standalone = { id: "focus", title: "Focus topics", topics: [] };
  const checks = new Set(list(subject.syllabus?.checks));
  const assignments = new Map(list(subject.syllabus?.assignments).map(item => [key(item?.title), item?.chapter]));
  const byTitle = new Map();
  for (const outline of outlines) {
    outline.forEach((section, index) => {
      let group = groups.find(item => key(item.title) === key(section.title));
      if (!group && chapters.length === outline.length && !subject.chapterNames?.[index] && !chapters[index]?.topics.length) {
        group = chapters[index];
        group.title = section.title;
      }
      if (!group) {
        group = { id: "notebook:" + key(section.title), title: section.title, topics: [] };
        groups.push(group);
      }
      for (const topic of section.topics) {
        if (group.topics.some(item => key(item.title) === key(topic.title))) continue;
        const item = { ...topic, id: group.id + ":" + key(topic.title) };
        group.topics.push(item);
        if (!byTitle.has(key(topic.title))) byTitle.set(key(topic.title), item);
      }
    });
  }
  for (const title of normalizeSubjectTopics(subject.topics)) {
    const label = key(title);
    const assignment = assignments.get(label);
    const match = byTitle.get(label);
    const id = "topic:" + label;
    if (match && !assignment) {
      Object.assign(match, { id, configurable: true });
      continue;
    }
    const group = chapters.find(item => item.id === assignment)
      || (!assignment && chapters.length === 1 ? chapters[0] : standalone);
    if (match) {
      const parent = groups.find(item => item.topics.includes(match));
      parent.topics.splice(parent.topics.indexOf(match), 1);
    }
    group.topics.push({ ...match, id, title, configurable: true });
  }
  if (standalone.topics.length) groups.unshift(standalone);
  const sections = groups.filter(group => group.number || group.topics.length).map(group => {
    const rows = group.topics.length ? group.topics : [{ id: group.id, title: "Chapter review" }];
    const entries = rows.map(item => ({ ...item, checked: checks.has(item.id) || Boolean(item.learned) }));
    return { ...group, entries, done: entries.filter(item => item.checked).length };
  });
  const total = sections.reduce((count, group) => count + group.entries.length, 0);
  const done = sections.reduce((count, group) => count + group.done, 0);
  return { sections, done, total, percent: total ? Math.round(done / total * 100) : 0 };
}

export function toggleSyllabusCheck(subject, id) {
  const checks = new Set(list(subject.syllabus?.checks));
  if (checks.has(id)) checks.delete(id);
  else checks.add(id);
  return { ...subject, syllabus: { ...subject.syllabus, checks: [...checks] } };
}

export function assignSyllabusTopic(subject, title, chapter) {
  const assignments = list(subject.syllabus?.assignments).filter(item => key(item?.title) !== key(title));
  assignments.push({ title, chapter });
  return { ...subject, syllabus: { ...subject.syllabus, assignments } };
}

export function addSyllabusTopic(subject, input, chapter) {
  const title = input.trim().slice(0, 120);
  const topics = normalizeSubjectTopics(subject.topics);
  if (!title) return { error: "Enter a topic name." };
  if (topics.length >= 60) return { error: "This subject already has 60 focus topics." };
  if (getSubjectStudyUnitRecords(subject).some(unit => key(unit.label) === key(title))) {
    return { error: "This chapter or focus topic already exists." };
  }
  return { subject: assignSyllabusTopic({ ...subject, topics: [...topics, title] }, title, chapter) };
}
