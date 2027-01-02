import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { SAMPLE_VISUALS } from "../../../server/test-fixtures/sampleVisuals.js";

let vite;
let StudyVisual;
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
    comparison: [/role="table"/u, /role="columnheader">Process</u, /role="cell">Shared</u, /Test yourself/u],
    formula: [/aria-label="Mass"/u, /max="20" min="0"/u, /<strong>50<small> J<\/small><\/strong>/u, /Graph of Energy as Mass changes\. At 4 kg it is 50 J\./u],
    diagram: [/aria-pressed="false"[^>]*>Browser</u, /study-diagram-label[^>]*>asks</u, /Tap a box/u],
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

test("charts give every series its own colour, and a single series the theme colour", async () => {
  const { default: ChartVisual } = await vite.ssrLoadModule("/src/components/visuals/ChartVisual.jsx");
  const chart = (visual) => renderToStaticMarkup(React.createElement(ChartVisual, { visual }));
  assert.match(chart(SAMPLE_VISUALS.chart), /^<div class="study-chart is-single">/u);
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
