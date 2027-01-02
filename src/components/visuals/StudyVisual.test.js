import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { SAMPLE_VISUALS } from "../../../server/test-fixtures/sampleVisuals.js";

let vite;
let StudyVisual;
const STACK = { id: "stack", name: "Stack", options: {}, title: "Push and pop your own stack" };
const QUEUE = { id: "queue", name: "Queue", options: {}, title: "Run your own queue" };
const draw = (visual, props = {}) => renderToStaticMarkup(React.createElement(StudyVisual, { visual, ...props }));

before(async () => {
  vite = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } });
  ({ default: StudyVisual } = await vite.ssrLoadModule("/src/components/visuals/StudyVisual.jsx"));
});
after(() => vite?.close());

test("draws every teaching visual with its title, content and controls", () => {
  const expected = {
    steps: [/<ol class="study-stages has-rail">/u, /aria-current="step"[^>]*>.*?Check full/u, /Step 1 of 3/u, /aria-label="Previous Step" disabled=""/u],
    cycle: [/study-cycle-marker/u, /Stage 1 of 3/u, /aria-label="Previous Stage" type="button"/u],
    timeline: [/type="range"[^>]*value="0"/u, /aria-valuetext="1946: Valves"/u, /1964/u],
    comparison: [/role="table"/u, /role="columnheader"[^>]*><button aria-pressed="false"[^>]*><b class="study-tile">Process</u, /role="cell"[^>]*>Shared</u, /Test yourself/u],
    formula: [/aria-label="Mass"/u, /max="20" min="0"/u, /<strong>50<small> J<\/small><\/strong>/u, /Hit a target/u, /Graph of Energy as Mass changes\. At 4 kg it is 50 J\./u],
    diagram: [/aria-pressed="false"[^>]*><b class="study-tile">Browser</u, /study-diagram-label[^>]*>asks</u, /Tap a box/u, /aria-label="Previous Box" disabled=""/u, />\d boxes</u],
  };
  for (const [kind, patterns] of Object.entries(expected)) {
    const markup = draw(SAMPLE_VISUALS[kind]);
    assert.match(markup, new RegExp(`class="study-visual is-${kind}"`, "u"));
    assert.ok(markup.includes(SAMPLE_VISUALS[kind].title), kind);
    for (const pattern of patterns) assert.match(markup, pattern, `${kind} ${pattern}`);
  }
  assert.match(draw(SAMPLE_VISUALS.steps), /Watch the rear move\./u);
  assert.match(draw(SAMPLE_VISUALS.steps, { actions: React.createElement("button", null, "Redraw") }), /<button>Redraw<\/button><\/figcaption>/u);
});

test("live models and the AI's own visual share one card, in tabs", () => {
  const redraw = React.createElement("button", null, "Redraw");
  const tabs = (markup) => [...markup.matchAll(/<button aria-pressed="(true|false)" class="study-tone"[^>]*><i>.*?<\/i>([^<]+)<\/button>/gu)].map(([, on, name]) => `${name}${on === "true" ? "*" : ""}`);
  const modelFirst = draw(SAMPLE_VISUALS.steps, { actions: redraw, models: [STACK], modelsFirst: true });
  assert.deepEqual(tabs(modelFirst), ["Stack*", "Steps"]);
  assert.match(modelFirst, /class="study-visual is-live"/u);
  assert.match(modelFirst, /<strong>Push and pop your own stack<\/strong>/u);
  assert.doesNotMatch(modelFirst, /Redraw|Watch the rear move/u, "the AI's button and tip stay with its own visual");

  const ownFirst = draw(SAMPLE_VISUALS.comparison, { actions: redraw, models: [STACK, QUEUE] });
  assert.deepEqual(tabs(ownFirst), ["Compare*", "Stack", "Queue"]);
  assert.match(ownFirst, /class="study-visual is-comparison"/u);
  assert.match(ownFirst, /Redraw/u);

  const alone = draw(null, { actions: redraw, models: [STACK] });
  assert.match(alone, /class="study-visual is-live"/u);
  assert.deepEqual(tabs(alone), [], "one view needs no tabs");
});

test("every live model draws its board, its controls and a test", async () => {
  const { default: LiveModel } = await vite.ssrLoadModule("/src/components/visuals/models/LiveModel.jsx");
  const { LIVE_MODELS } = await vite.ssrLoadModule("/src/utils/liveModels/index.js");
  for (const modelId of Object.keys(LIVE_MODELS)) {
    const markup = renderToStaticMarkup(React.createElement(LiveModel, { modelId }));
    assert.match(markup, new RegExp(`class="live-model is-${modelId}`, "u"));
    assert.match(markup, /class="live-board-area" role="group"/u, modelId);
    assert.match(markup, /<div aria-label="[^"]{12,}" class="live-board-area"/u, `${modelId} is described in words`);
    assert.match(markup, /class="live-tile study-tone/u, modelId);
    assert.match(markup, /Test yourself/u, modelId);
    assert.doesNotMatch(markup, /undefined|NaN/u, modelId);
  }
});

test("a formula's graph follows the quantity its title names", () => {
  const graph = (title) => draw({ ...SAMPLE_VISUALS.formula, title }).match(/Graph of Energy as (\w+) changes/u)?.[1];
  assert.equal(graph("Energy vs speed"), "Speed");
  assert.equal(graph("Kinetic energy"), "Mass");
});

test("draws nothing for a broken description and never turns its text into markup", () => {
  for (const visual of [null, {}, { kind: "steps", title: "x", items: [] }, { ...SAMPLE_VISUALS.formula, expression: "fetch(1)" }]) {
    assert.equal(draw(visual), "");
  }
  const markup = draw({ ...SAMPLE_VISUALS.steps, title: "<img src=x onerror=alert(1)>" });
  assert.doesNotMatch(markup, /<img/u);
});

test("charts give every series its own colour, and a single series the first one", async () => {
  const { default: ChartVisual } = await vite.ssrLoadModule("/src/components/visuals/ChartVisual.jsx");
  const chart = (visual) => renderToStaticMarkup(React.createElement(ChartVisual, { visual }));
  assert.match(chart(SAMPLE_VISUALS.chart), /Tap two bars to compare them\./u);
  const markup = chart({ ...SAMPLE_VISUALS.chart, series: [{ name: "Mine", values: [14, 8] }, { name: "Class", values: [10, 9] }] });
  assert.match(markup, /^<div class="study-chart">/u);
  assert.match(markup, /aria-pressed="true"[^>]*><i style="background:var\(--series-1\)"><\/i>Mine/u);
  assert.match(markup, /aria-pressed="true"[^>]*><i style="background:var\(--series-2\)"><\/i>Class/u);
  assert.match(markup, /Average wait \(ms\) by policy/u);
  const shares = chart({ ...SAMPLE_VISUALS.chart, chartType: "pie", series: [{ name: "Share", values: [1, 3] }] });
  assert.match(shares, /FCFS<strong>25%<\/strong>/u);
});

test("maths stays readable while loading, and refuses links and raw markup", async () => {
  const { default: MathText } = await vite.ssrLoadModule("/src/components/visuals/MathText.jsx");
  assert.equal(renderToStaticMarkup(React.createElement(MathText, { tex: "a<b" })), '<span class="math-text is-plain">a&lt;b</span>');

  const { renderMath } = await vite.ssrLoadModule("/src/components/visuals/katexRenderer.js");
  assert.match(renderMath("\\frac{1}{2}", true), /katex-display.*<mfrac>/u);
  const unsafe = renderMath("\\href{javascript:alert(1)}{x} \\htmlData{a=b}{y} <script>", false);
  assert.doesNotMatch(unsafe, /<a\b|<script|href=|data-a/u);
  assert.doesNotThrow(() => renderMath("\\frac{1", false));
});
