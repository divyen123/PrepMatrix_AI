import { normalizeStudyVisual } from "../src/utils/studyVisual.js";
import { chatSubjectOutlineHistoryText, parseChatSubjectOutlineResponse } from "./chatSubjectOutline.js";

export const CHAT_MATH_RULE = "Write mathematics in LaTeX between dollar signs: $...$ inside a sentence, and $$...$$ on its own line for an important equation. Never put mathematics in backticks or a code block.";

// Kept short: the free Groq tier counts these rules, the history and the answer together.
export const CHAT_VISUAL_RULE = [
  "visual is one picture shown under your reply, or null. Use one when the student asks for a chart, graph, diagram, flowchart, timeline or comparison, wants to try different values, or when drawing a process, structure, trend or formula makes your answer clearly easier to understand. Otherwise, such as for short facts, code, planner status or a subject outline, use null.",
  "A visual has kind, title (under 70 characters), tip (one short thing to notice) and the fields of its kind:",
  "- chart: {\"chartType\":\"line\",\"labels\":[\"0\",\"1\",\"2\"],\"series\":[{\"name\":\"Distance\",\"values\":[0,5,20]}],\"unit\":\"m\",\"xLabel\":\"Time (s)\",\"yLabel\":\"Distance\"}. chartType is line, bar or pie. 2 to 24 labels (pie 6), 1 to 4 series (pie 1), one number for every label. Plot only numbers from the student, the planner context or your own exact calculation, such as 9 to 21 points of a function. Never make up statistics.",
  "- diagram: {\"nodes\":[{\"id\":\"cpu\",\"label\":\"CPU\",\"detail\":\"Runs instructions\"}],\"edges\":[{\"from\":\"cpu\",\"to\":\"ram\",\"label\":\"reads\"}]}, for flowcharts, trees, structures and cause and effect. 2 to 12 nodes, at most 24 edges.",
  "- steps or cycle: {\"items\":[{\"label\":\"Heat\",\"detail\":\"Water evaporates\"}]}, 3 to 8 items in order. A cycle returns to its first item.",
  "- timeline: {\"items\":[{\"marker\":\"1857\",\"label\":\"Revolt\",\"detail\":\"Why it mattered\"}]}, 3 to 10 items with stages, or dates you are sure of.",
  "- comparison: {\"columns\":[\"TCP\",\"UDP\"],\"rows\":[{\"aspect\":\"Speed\",\"cells\":[\"Slower\",\"Faster\"]}]}, 2 or 3 columns and 2 to 8 rows.",
  "- formula, a real numeric formula the student changes with sliders: {\"expression\":\"0.5 * m * v^2\",\"resultLabel\":\"Kinetic energy\",\"resultUnit\":\"J\",\"variables\":[{\"symbol\":\"m\",\"label\":\"Mass\",\"unit\":\"kg\",\"min\":1,\"max\":10,\"step\":1,\"value\":2}]}. 1 to 4 variables with the one to explore first, calculator syntax, every symbol listed.",
  "Inside visual write plain text without Markdown or LaTeX. reply must answer the question without the visual: never print its JSON, and do not repeat it as a table, ASCII art, Mermaid or an image link.",
  "JSON needs every LaTeX backslash in reply written twice, as in \"$\\\\frac{a}{b}$\".",
].join("\n");

/** Asks the model, and once more with less thinking if it thought until it had no room left to answer. */
export async function askChatModel(request, model) {
  const read = async (response) => ({ response, payload: await response.json().catch(() => ({})) });
  const answer = await read(await request());
  const { code, failed_generation: written } = answer.payload?.error ?? {};
  const ranOutOfRoom = answer.response.status === 400 && code === "json_validate_failed" && !written;
  return ranOutOfRoom && model.startsWith("openai/gpt-oss-")
    ? read(await request({ reasoning_effort: "low" }))
    : answer;
}

/** An answer Groq refused because its JSON was not valid, usually over one unescaped LaTeX backslash. */
export function refusedChatAnswer(status, payload) {
  const answer = status === 400 && payload?.error?.code === "json_validate_failed" ? payload.error.failed_generation : "";
  return typeof answer === "string" ? answer.trim() : "";
}

/** Doubles the backslashes JSON cannot read. Backspaces and form feeds are never meant, so "\beta" and "\frac" count too. */
const escapeLatex = (json) => json.replace(
  /\\(?:["\\/nrt]|u[0-9a-fA-F]{4}|[bf](?![A-Za-z])|)/gu,
  (escape) => (escape.length > 1 ? escape : "\\\\"),
);

// "\neq", "\theta" and "\rho" are valid JSON, but arrive as a line break, a tab or a return and the rest of the word.
const SWALLOWED = [
  [/(?<!\\)\n(?=(?:abla|eq|eg|e|u|ot|otin|leq|geq|mid)(?![A-Za-z]))/gu, "\\n"],
  [/\t(?=(?:heta|imes|an|anh|ext|extbf|extit|au|o|riangle|ilde|frac|herefore|op)(?![A-Za-z]))/gu, "\\t"],
  [/\r(?=(?:ho|ight|ightarrow|angle|m|ceil|floor|brace|brack)(?![A-Za-z]))/gu, "\\r"],
];
const CODE_OR_MATH = /```[\s\S]*?(?:```|$)|`[^`\n]*`|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$`]{1,400}?\$/gu;
const SPLIT_CODE_OR_MATH = new RegExp(`(${CODE_OR_MATH.source})`, "u");

/** Some answers arrive escaped twice, with every line break written out as "\n". */
function readLineBreaks(reply) {
  if (reply.includes("\n") || !/\\n(?![a-z])/u.test(reply.replace(CODE_OR_MATH, ""))) return reply;
  return reply.split(SPLIT_CODE_OR_MATH).map((part, index) => (
    index % 2 && !part.startsWith("`")
      ? part
      : part.replace(/\\([nt"\\])/gu, (_, letter) => ({ n: "\n", t: "\t" })[letter] ?? letter)
  )).join("");
}

/** "\\\\frac" means a new line and the word frac. Only an answer escaped twice has no command with a single backslash. */
function readCommands(math) {
  const doubled = /(?<!\\)(?:\\\\)+(?:[A-Za-z]{2}|[{}%,;!])/u.test(math);
  const single = /(?<!\\)(?:\\\\)*\\[A-Za-z{}%,;!]/u.test(math);
  return doubled && !single ? math.replaceAll("\\\\", "\\") : math;
}

function restoreMath(reply) {
  return readLineBreaks(reply).replace(CODE_OR_MATH, (source) => {
    if (source.startsWith("`")) return source;
    const part = readCommands(source);
    // In "$$⏎u = 0⏎$$" the first line break is only layout.
    const opening = part.match(/^(?:\$\$|\\\[)\s*\n(?=[\s\S]*\n\s*(?:\$\$|\\\])$)/u)?.[0] ?? "";
    let body = part.slice(opening.length);
    for (const [pattern, letters] of SWALLOWED) body = body.replace(pattern, letters);
    // The line breaks of a matrix lose one of their two backslashes.
    if (body.includes("\\begin{")) body = body.replace(/(?<!\\)\\(?=\s)/gu, "\\\\");
    return opening + body;
  });
}

// The reply answers on its own, so a visual that cannot be drawn is simply left out.
function readVisual(json) {
  try {
    return normalizeStudyVisual(JSON.parse(json.slice(json.indexOf("{"), json.lastIndexOf("}") + 1)).visual);
  } catch {
    return null;
  }
}

/** The reply, outline and visual in an AI answer. Throws when a structured answer is broken or cut off. */
export function parseChatResponse(content, { finishReason = "stop", structured = false, visuals = false } = {}) {
  const answer = structured && typeof content === "string" ? escapeLatex(content) : content;
  const { reply, subjectOutline } = parseChatSubjectOutlineResponse(answer, { enabled: structured, finishReason });
  return {
    reply: structured ? restoreMath(reply) : reply,
    subjectOutline,
    visual: structured && visuals && (!finishReason || finishReason === "stop") ? readVisual(answer) : null,
  };
}

/** An earlier message as the model sees it. Only the newest visual is spelled out, so "make it a bar chart" works. */
export function chatHistoryText(message, { newestVisual = false } = {}) {
  const text = chatSubjectOutlineHistoryText(message);
  const visual = message?.role === "assistant" ? normalizeStudyVisual(message.visual) : null;
  if (!visual) return text;
  return `${text}\n\n[Visual shown under this reply]\n${newestVisual ? JSON.stringify(visual) : visual.title}`;
}
