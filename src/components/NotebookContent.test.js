import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { SAMPLE_VISUALS } from "../../server/test-fixtures/sampleVisuals.js";

test("legacy revised-note teaching remains readable in notebook content without the old outline page", async () => {
  const vite = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } });
  try {
    const { default: NotebookContent } = await vite.ssrLoadModule("/src/components/NotebookContent.jsx");
    const notebook = {
      subjectName: "Operating Systems",
      chapters: [{ id: "memory", title: "Memory", topics: [{ id: "memory-management", title: "Memory management", summary: "How memory is allocated.", keyPoints: ["Paging"] }] }],
      revisedNotes: [
        { id: "legacy-note", title: "Memory management", content: "Paging divides memory into fixed-size units.", keyPoints: ["Pages map to frames."], revisionTips: ["Draw the address translation path."] },
        { id: "standalone", title: "Additional observations", content: "A page fault can require a disk read." },
      ],
    };
    const render = (value) => renderToStaticMarkup(React.createElement(NotebookContent, { notebook: value, completionByTopic: { "memory-management": true }, isSaving: () => false }));
    const legacy = render(notebook);
    assert.match(legacy, /aria-label="YouTube lectures for Memory management"/u);
    assert.match(legacy, /aria-label="Lecture language for Memory management"/u);
    assert.match(legacy, />English<\/option>.*>Tamil<\/option>.*>Hindi<\/option>/u);
    assert.ok(legacy.indexOf("Revision cues") < legacy.indexOf("YouTube lectures"));
    assert.ok(legacy.indexOf("YouTube lectures") < legacy.indexOf("Add to planner"));
    assert.match(legacy, /Paging divides memory into fixed-size units\./u);
    assert.match(legacy, /Pages map to frames\./u);
    assert.match(legacy, /Draw the address translation path\./u);
    assert.match(legacy, /A page fault can require a disk read\./u);
    assert.match(legacy, /aria-pressed="true"/u);
    assert.doesNotMatch(legacy, /Topic outline/u);

    const modern = structuredClone(notebook);
    modern.chapters[0].topics[0].explanation = "The complete modern explanation covers paging and protection.";
    modern.revisedNotes = [modern.revisedNotes[0]];
    const detailed = render(modern);
    assert.match(detailed, /The complete modern explanation covers paging and protection\./u);
    assert.doesNotMatch(detailed, /Paging divides memory into fixed-size units\./u);
    assert.doesNotMatch(detailed, /Saved notes/u);

    const notesOnly = render({ ...notebook, chapters: [] });
    assert.doesNotMatch(notesOnly, /YouTube lectures/u);
    assert.match(notesOnly, /Paging divides memory into fixed-size units\./u);
    assert.match(notesOnly, /A page fault can require a disk read\./u);
  } finally {
    await vite.close();
  }
});

test("topics show their visuals, what is being drawn, and what drawing more would cost", async () => {
  const vite = await createServer({ appType: "custom", logLevel: "silent", server: { middlewareMode: true } });
  try {
    const { default: NotebookContent } = await vite.ssrLoadModule("/src/components/NotebookContent.jsx");
    const { AiQuotaContext, getAiCreditPolicy } = await vite.ssrLoadModule("/src/utils/aiQuota.js");
    const notebook = {
      id: "n1", subjectName: "Operating Systems",
      chapters: [{ id: "c1", title: "Processes", topics: ["Process states", "Context switching"].map((title, index) => ({ id: `t${index + 1}`, title, explanation: `${title}, explained.`, keyPoints: ["Point"] })) }],
    };
    const render = (visuals, quota = {}) => renderToStaticMarkup(React.createElement(
      AiQuotaContext.Provider, { value: getAiCreditPolicy(quota) },
      React.createElement(NotebookContent, {
        notebook, isSaving: () => false,
        visuals: visuals && { byTopic: {}, draw() {}, drawing: [], error: "", included: false, missing: ["t1", "t2"], working: false, ...visuals },
      }),
    ));

    const older = render({});
    assert.match(older, /See these topics as visuals.*Draw visuals.*1 AI credit</u);
    assert.doesNotMatch(render({ included: true }), /AI credit/u);
    assert.doesNotMatch(render(null), /visuals/u);

    const drawing = render({ byTopic: { t1: SAMPLE_VISUALS.cycle }, drawing: ["t2"], included: true, missing: ["t2"], working: true });
    assert.match(drawing, /role="status".*Drawing visuals for your topics.*1 of 2 ready/u);
    assert.doesNotMatch(drawing, /Draw visuals</u);
    assert.match(drawing, /Process states, explained\..*aria-label="Cycle: Process states".*Context switching, explained\..*notebook-visual-waiting/u);

    const complete = { byTopic: { t1: SAMPLE_VISUALS.cycle, t2: SAMPLE_VISUALS.steps }, missing: [] };
    assert.match(render(complete), /Redraw \(1 credit\)/u);
    assert.doesNotMatch(render(complete), /notebook-visuals-banner/u);
    assert.match(render(complete, { source: "personal" }), /Redraw</u);

    const updating = render({ unavailable: true, byTopic: { t1: SAMPLE_VISUALS.cycle }, missing: ["t2"] });
    assert.match(updating, /Visuals are on their way.*still updating/u);
    assert.match(updating, /aria-label="Cycle: Process states"/u);
    assert.doesNotMatch(updating, /Draw visuals|Redraw|AI credit|Try again/u);

    const failed = render({ error: "The AI is busy right now.", included: true, byTopic: { t1: SAMPLE_VISUALS.cycle }, missing: ["t2"] });
    assert.match(failed, /1 topic has no visual yet.*The AI is busy right now\..*Try again/u);
  } finally {
    await vite.close();
  }
});
