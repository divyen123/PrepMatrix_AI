/*
 * Questions about a visual, made from its own words. Nothing is asked that the student has not just seen, and a
 * question with more than one right answer is left out.
 *
 * Each question is { ask, clue, answer, why }, where `answer` is the place of the right item, or the id of a box.
 */
const BLANK = "_____";

const same = (first, second) => first.trim().toLowerCase() === second.trim().toLowerCase();
const alone = (values) => values.filter((value) => values.filter((other) => same(value, other)).length === 1);
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** A description that does not give its own name away. */
function hide(text, name) {
  const words = new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?:e?s|ed|ing)?(?![\\p{L}\\p{N}])`, "giu");
  return text.replace(words, BLANK);
}

/** "Which one is this?" for every item whose description fits no other. */
function describedItems(items, ask, answerOf) {
  const details = alone(items.map((item) => item.detail || "").filter(Boolean));
  const labels = alone(items.map((item) => item.label));
  return items.flatMap((item, index) => (details.includes(item.detail) && labels.includes(item.label)
    ? [{ ask, clue: hide(item.detail, item.label), answer: answerOf(item, index), why: `${item.label}. ${item.detail}` }]
    : []));
}

const QUESTIONS = {
  steps: ({ items }) => describedItems(items, "Which step is this?", (_, index) => index),

  cycle({ items }) {
    const labels = alone(items.map((item) => item.label));
    const following = items.flatMap((item, index) => {
      const next = (index + 1) % items.length;
      return labels.length === items.length
        ? [{ ask: "What comes right after this stage?", clue: item.label, answer: next, why: `${item.label} leads to ${items[next].label}.` }]
        : [];
    });
    return [...following, ...describedItems(items, "Which stage is this?", (_, index) => index)];
  },

  timeline({ items }) {
    const markers = alone(items.map((item) => item.marker));
    const labels = alone(items.map((item) => item.label));
    return items.flatMap((item, index) => (markers.includes(item.marker) && labels.includes(item.label)
      ? [{ ask: "When did this happen?", clue: item.label, answer: index, why: `${item.label}: ${item.marker}.` }]
      : []));
  },

  comparison({ columns, rows }) {
    return rows.flatMap((row) => row.cells.flatMap((cell, column) => (alone(row.cells).includes(cell)
      ? [{ ask: row.aspect, clue: columns.reduce(hide, cell), answer: column, fact: cell, why: `${columns[column]}: ${cell}` }]
      : [])));
  },

  diagram: ({ nodes }) => describedItems(nodes, "Which box is this?", (node) => node.id),
};

/** All the fair questions about a visual, in the order of its items. Fewer than two are not a test. */
export function visualQuestions(visual) {
  const questions = QUESTIONS[visual?.kind]?.(visual) || [];
  return questions.length > 1 ? questions : [];
}
