import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { normalizeStudyVisual } from "../src/utils/studyVisual.js";
import { chatSubjectOutlineSystemRule } from "./chatSubjectOutline.js";
import { askChatModel, CHAT_VISUAL_RULE, chatHistoryText, parseChatResponse, refusedChatAnswer } from "./chatVisuals.js";
import { SAMPLE_VISUALS, visualItem } from "./test-fixtures/sampleVisuals.js";

const chart = {
  kind: "chart", chartType: "line", title: "Distance over time", tip: "It curves upwards.",
  labels: ["0", "1", "2"], series: [{ name: "Distance", values: [0, 5, 20] }], unit: "m", xLabel: "Time (s)", yLabel: "Distance",
};
const diagram = {
  kind: "diagram", title: "Fetch and execute", tip: "",
  nodes: [{ id: "cpu", label: "CPU", detail: "" }, { id: "ram", label: "RAM", detail: "" }],
  edges: [{ from: "cpu", to: "ram", label: "reads" }],
};
const answer = (visual, reply = "Distance grows with time.") => JSON.stringify({ reply, subjectOutline: null, visual });
const read = (content, options) => parseChatResponse(content, { structured: true, visuals: true, ...options });
// What a model sends when it writes LaTeX into JSON without doubling the backslashes.
const careless = (reply) => `{"reply":"${reply}","subjectOutline":null,"visual":null}`;

test("returns the reply with one visual that can be drawn", () => {
  const result = read(answer(chart));
  assert.equal(result.reply, "Distance grows with time.");
  assert.equal(result.subjectOutline, null);
  assert.deepEqual(result.visual, normalizeStudyVisual(chart));
  assert.deepEqual(read(`\`\`\`json\n${answer(diagram)}\n\`\`\``).visual, normalizeStudyVisual(diagram));
  for (const visual of Object.values(SAMPLE_VISUALS)) assert.ok(read(answer(visual)).visual, visual.kind);
});

test("keeps the reply when the visual is missing, broken or not allowed", () => {
  for (const visual of [
    null, "a chart", { kind: "chart" }, { kind: "mermaid", code: "graph TD" }, { ...chart, series: [{ name: "Distance", values: [1] }] },
    { ...diagram, edges: [{ from: "cpu", to: "gpu", label: "" }] }, visualItem("steps", { items: [] }),
  ]) {
    assert.deepEqual(read(answer(visual)), { reply: "Distance grows with time.", subjectOutline: null, visual: null });
  }
  assert.equal(read(answer(chart), { visuals: false }).visual, null);
  assert.equal(read(answer(chart), { finishReason: "content_filter" }).visual, null);
  assert.equal(read("Plain text from an older model.").visual, null);
  assert.deepEqual(parseChatResponse("A plain $x$ answer with \\frac", {}), {
    reply: "A plain $x$ answer with \\frac", subjectOutline: null, visual: null,
  });
  assert.throws(() => read(answer(chart), { finishReason: "length" }), { code: "AI_OUTPUT_INVALID" });
  assert.throws(() => read('{"reply":"Cut off'), { code: "AI_OUTPUT_INVALID" });
});

test("repairs maths whose backslashes were not written twice", () => {
  for (const [written, expected] of [
    ["$\\frac{a}{b}$", "$\\frac{a}{b}$"],
    ["$\\beta + \\bar{x}$", "$\\beta + \\bar{x}$"],
    ["\\(x^2\\) and \\[y\\]", "\\(x^2\\) and \\[y\\]"],
    ["$a \\neq b$, $\\nabla f$ and $E = h\\nu$", "$a \\neq b$, $\\nabla f$ and $E = h\\nu$"],
    ["$2 \\times \\theta$ and $\\text{area}$", "$2 \\times \\theta$ and $\\text{area}$"],
    ["$\\left(\\rho\\right)$", "$\\left(\\rho\\right)$"],
    ["$\\underline{u}$ and $\\sqrt{2}$", "$\\underline{u}$ and $\\sqrt{2}$"],
    ["$$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$$", "$$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$$"],
  ]) {
    assert.equal(read(careless(written)).reply, expected, written);
    assert.equal(read(answer(null, expected)).reply, expected, `${written}, written correctly`);
  }
});

test("reads an answer that arrived escaped twice", () => {
  const twice = (text) => JSON.stringify(text).slice(1, -1);
  const reply = "To differentiate $\\frac{d}{dx}(x^2 \\sin x)$, use the product rule:\n1. Let $u = x^2$.\n2. Say \"done\" in `print(1)\\n`.";
  assert.equal(read(answer(null, twice(reply))).reply, reply);
  const matrix = "$$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$$";
  assert.equal(read(answer(null, `So:\n${twice(matrix)}`)).reply, `So:\n${matrix}`, "only the maths");
  assert.equal(read(answer(null, "Up by $50\\\\%$.")).reply, "Up by $50\\%$.");
  const correct = "A new line is written `\\n`, as in C:\\new and $a \\\\ b$.";
  assert.equal(read(answer(null, correct)).reply, correct);
});

test("line breaks, tabs, quotes and code stay as they were", () => {
  for (const reply of [
    "First line\nsecond line\n\n* one\n* two",
    "```python\nfor i in x:\n\tan = 1\n\tto = 2\ne = 3\nprint(\"\\n\")\n```",
    "Use `\\bword\\b` or C:\\new\\table \"quoted\" \u00e9",
    "$$\nu = 0\n$$",
    "$$\nx = 1 \\\\\nu = 2\n$$",
    "It costs $5\nor $6.",
  ]) {
    assert.equal(read(answer(null, reply)).reply, reply);
  }
});

test("recovers an answer the provider refused over its JSON, and nothing else", () => {
  const failed = (failed_generation, code = "json_validate_failed") => ({ error: { code, failed_generation } });
  const refused = refusedChatAnswer(400, failed(careless("Use $\\sin(x)$")));
  assert.equal(read(refused).reply, "Use $\\sin(x)$");
  assert.equal(refusedChatAnswer(400, failed("text", "invalid_request_error")), "");
  assert.equal(refusedChatAnswer(429, failed("text")), "");
  assert.equal(refusedChatAnswer(400, { error: { code: "json_validate_failed" } }), "");
  assert.equal(refusedChatAnswer(503, {}), "");
});

test("asks once more, with less thinking, when the model ran out of room", async () => {
  const empty = { status: 400, body: { error: { code: "json_validate_failed", failed_generation: "" } } };
  const good = { status: 200, body: { choices: [] } };
  const ask = async (model, ...answers) => {
    const sent = [];
    const { response, payload } = await askChatModel(async (options) => {
      sent.push(options);
      const { body, status } = answers[sent.length - 1];
      return { status, json: async () => body };
    }, model);
    return { sent, status: response.status, payload };
  };
  const model = "openai/gpt-oss-20b";
  assert.deepEqual(await ask(model, empty, good), { sent: [undefined, { reasoning_effort: "low" }], status: 200, payload: good.body });
  assert.equal((await ask(model, empty, empty)).sent.length, 2);
  for (const only of [
    good,
    { status: 429, body: { error: { code: "rate_limit_exceeded" } } },
    { status: 400, body: { error: { code: "json_validate_failed", failed_generation: "{" } } },
  ]) assert.equal((await ask(model, only)).sent.length, 1);
  assert.equal((await ask("gemini-3-flash", empty)).sent.length, 1);
});

test("the model sees its newest visual in full and older ones by title", () => {
  const message = { role: "assistant", text: "Here it is.", visual: chart };
  const newest = chatHistoryText(message, { newestVisual: true });
  assert.match(newest, /^Here it is\.\n\n\[Visual shown under this reply\]\n\{"kind":"chart"/u);
  assert.equal(chatHistoryText(message), "Here it is.\n\n[Visual shown under this reply]\nDistance over time");
  assert.equal(chatHistoryText({ ...message, visual: { kind: "chart" } }), "Here it is.");
  assert.equal(chatHistoryText({ role: "user", text: "Hi", visual: chart }), "Hi");
});

test("every example in the rules is a visual that can be drawn", () => {
  const examples = [...CHAT_VISUAL_RULE.matchAll(/^- (.+?)(?:,| or|:) ?.*?(\{".*\})/gmu)];
  assert.equal(examples.length, 6);
  for (const [, kind, json] of examples) {
    const example = JSON.parse(json);
    // The examples are cut short, so lists are repeated until they are long enough to draw.
    if (example.items) example.items = [1, 2, 3].map((number) => ({ ...example.items[0], label: `Item ${number}` }));
    if (example.rows) example.rows = [example.rows[0], { ...example.rows[0], aspect: "Order" }];
    if (example.edges) example.nodes.push({ id: "ram", label: "RAM" });
    if (example.expression) example.variables.push({ symbol: "v", label: "Speed", unit: "m/s", min: 0, max: 20, step: 1, value: 4 });
    assert.ok(normalizeStudyVisual({ kind, title: "Example", tip: "", ...example }), kind);
  }
  assert.match(chatSubjectOutlineSystemRule({ visuals: true }), /exactly these fields: reply, subjectOutline and visual\./u);
  assert.match(chatSubjectOutlineSystemRule(), /exactly these fields: reply and subjectOutline\./u);
});

test("chat sends and saves the visual only where it can be shown", () => {
  const source = readFileSync(new URL("./index.js", import.meta.url), "utf8");
  const route = source.slice(source.indexOf('app.post("/api/study-assistant/chat"'));
  assert.match(route, /const visualAnswersEnabled = supportsVisuals === true && !youngKidsChat && !assistantContext;/u);
  assert.equal(route.match(/\.\.\.\(visual \? \{ visual \} : \{\}\)/gu)?.length, 2, "saved with the chat and sent to the student");
});
