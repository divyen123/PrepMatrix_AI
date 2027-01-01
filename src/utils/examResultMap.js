const plain = (value) => String(value ?? "").replace(/\s+/gu, " ").trim();
const MISTAKES_FIRST = { wrong: 0, blank: 1, right: 2 };

/** Topic names come from the AI, so the same topic can be written in slightly different ways. */
export function examTopicKey(topic) {
  return plain(topic).normalize("NFKC").toLowerCase()
    .replace(/&/gu, " and ")
    .replace(/[\s\-‐-―_/\\,.:;()[\]'"’]+/gu, " ")
    .trim() || "general";
}

/** Groups a released result's questions by topic, weakest topic first and mistakes first within each. */
export function buildExamResultMap(questions) {
  const topics = new Map();
  (Array.isArray(questions) ? questions : []).forEach((question, index) => {
    const key = examTopicKey(question.topic);
    if (!topics.has(key)) topics.set(key, { key, name: plain(question.topic) || "General", right: 0, questions: [] });
    const topic = topics.get(key);
    const status = question.isCorrect ? "right" : question.selectedAnswer ? "wrong" : "blank";
    topic.questions.push({ ...question, number: index + 1, status });
    if (status === "right") topic.right += 1;
  });

  const missed = (topic) => topic.questions.length - topic.right;
  for (const topic of topics.values()) {
    topic.questions.sort((left, right) => MISTAKES_FIRST[left.status] - MISTAKES_FIRST[right.status]);
  }
  return [...topics.values()].sort((left, right) => (
    left.right / left.questions.length - right.right / right.questions.length || missed(right) - missed(left)
  ));
}
