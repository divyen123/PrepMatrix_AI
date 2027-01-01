import { buildLearningNodeCatalog, getLearningNodeStatus, hasLearningNodeAchievement, normalizeLearningState } from "./learningMastery.js";
import { getLearningPlannerCompletionState } from "./learningPlanner.js";

const COLUMN = 216;
const CHAPTER_Y = 170;
const TOPIC_Y = 306;
const GAP = 28;
// A card is 180px wide and shows up to three lines of its title above its mastery.
const cardHeight = (title) => 42 + 20 * Math.min(3, Math.ceil(title.length / 16));

/** The notebook's chapters that have topics, each with its topics in order. */
function outline(notebook) {
  const catalog = buildLearningNodeCatalog(notebook);
  return catalog
    .filter((node) => node.nodeType === "chapter")
    .map((chapter) => ({ ...chapter, topics: catalog.filter((node) => node.nodeType === "topic" && node.parentId === chapter.nodeId) }))
    .filter((chapter) => chapter.topics.length > 0);
}

/** Chapters side by side, with their topics hanging below in columns of up to `rows` cards. */
function arrange(chapters, rows) {
  const placed = [];
  let column = 0;
  let bottom = 0;
  for (const chapter of chapters) {
    const columns = Math.ceil(chapter.topics.length / rows);
    placed.push({ node: chapter, row: 0, x: (column + (columns - 1) / 2) * COLUMN, y: CHAPTER_Y });
    chapter.topics.forEach((topic, index) => {
      const row = index % rows;
      const above = row ? placed.at(-1) : null;
      const y = above ? above.y + cardHeight(above.node.title) + GAP : TOPIC_Y;
      placed.push({ above: above?.node.nodeId, chapter: chapter.nodeId, node: topic, row: row + 1, x: (column + Math.floor(index / rows)) * COLUMN, y });
      bottom = Math.max(bottom, y + cardHeight(topic.title));
    });
    column += columns;
  }
  return { bottom, placed, right: column * COLUMN };
}

/** Turns a notebook into Worktree nodes, shaped to fill a canvas of the given size. */
export function growNotebookMap(notebook, { width = 1000, height = 440 } = {}) {
  const chapters = outline(notebook);
  const tallest = Math.max(0, ...chapters.map((chapter) => chapter.topics.length));
  const size = (layout) => Math.min(width / layout.right, height / layout.bottom);
  const { placed, right } = Array.from({ length: tallest }, (_, index) => arrange(chapters, index + 1))
    .reduce((best, layout) => (!best || size(layout) > size(best) ? layout : best), null) || { placed: [], right: COLUMN };
  const left = 40;
  return [
    {
      id: "root", label: notebook.title || notebook.subjectName || "Notebook", parentId: null, isRoot: true, completed: false,
      x: left + (right - COLUMN) / 2, y: 40, notebook: { id: notebook.id, nodeId: "", topicId: "" },
    },
    // Level by level, which is also the order they grow in.
    ...placed.sort((a, b) => a.row - b.row).map(({ above, chapter, node, x, y }) => ({
      id: `${node.nodeType}:${node.nodeId}`,
      label: node.title,
      parentId: chapter ? `chapter:${chapter}` : "root",
      ...(above && { stemId: `topic:${above}` }),
      completed: false,
      x: left + x,
      y,
      notebook: { id: notebook.id, nodeId: node.nodeId, topicId: chapter ? node.nodeId : node.topics[0].nodeId },
    })),
  ];
}

/** Mastery of every topic, chapter and the whole notebook (""), by the same rules as the notebook's mastery map. */
export function getNotebookMastery(notebook, { completed = [], now = new Date().toISOString(), schedule = [] } = {}) {
  const state = normalizeLearningState(notebook.learningState, { notebook, now });
  const mastery = {};
  const summarise = (topics) => {
    const all = topics.map((topic) => mastery[topic.nodeId]);
    const learned = all.filter((topic) => topic.learned).length;
    const status = all.every((topic) => topic.status === "mastered") ? "mastered"
      : learned === all.length ? "learned"
        : learned || all.some((topic) => topic.status === "learning") ? "learning" : "ready";
    return { count: learned, learned: learned === all.length, status, total: all.length };
  };
  const chapters = outline(notebook);
  for (const chapter of chapters) {
    for (const topic of chapter.topics) {
      const node = state.nodes[topic.nodeId] || {};
      const status = getLearningNodeStatus(node, { now });
      const learned = hasLearningNodeAchievement(node)
        || getLearningPlannerCompletionState(schedule, completed, notebook, { id: topic.nodeId, title: topic.title }).isCompleted;
      mastery[topic.nodeId] = {
        due: status === "review_due",
        learned,
        status: node.masteredAt || status === "mastered" ? "mastered" : learned ? "learned" : status,
      };
    }
    mastery[chapter.nodeId] = summarise(chapter.topics);
  }
  if (chapters.length) mastery[""] = summarise(chapters.flatMap((chapter) => chapter.topics));
  return mastery;
}

/**
 * Colours a map's notebook cards with the student's mastery as it is now.
 * A card whose notebook or topic is gone keeps what was last known, and other maps are returned untouched.
 */
export function withNotebookMastery(nodes, notebooks, options) {
  if (!nodes.some((node) => node.notebook)) return nodes;
  const known = new Map();
  const masteryOf = (id) => {
    if (!known.has(id)) {
      const notebook = notebooks.find((item) => item.id === id);
      known.set(id, notebook ? getNotebookMastery(notebook, options) : {});
    }
    return known.get(id);
  };
  return nodes.map((node) => {
    const mastery = node.notebook && masteryOf(node.notebook.id)[node.notebook.nodeId];
    return mastery ? { ...node, completed: mastery.learned, mastery } : node;
  });
}
