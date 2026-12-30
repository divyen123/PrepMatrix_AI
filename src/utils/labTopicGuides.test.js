import assert from "node:assert/strict";
import test from "node:test";
import { SUBJECTS } from "./labMissions.js";
import { algorithms, searchSteps } from "./labAlgorithms.js";
import { topicGuides } from "./labTopicGuides.js";

test("each lab topic and selectable method has a worked overview and a quick check", () => {
  assert.deepEqual(Object.keys(topicGuides).sort(), Object.keys(SUBJECTS).sort());
  for (const [id, topic] of Object.entries(topicGuides)) {
    if (algorithms[id]) {
      assert.ok(topic.intro && topic.methods[topic.classic]);
      assert.deepEqual(Object.keys(topic.methods).sort(), Object.keys(algorithms[id]).sort());
    }
    for (const guide of topic.methods ? Object.values(topic.methods) : [topic]) {
      assert.ok(guide.heading && guide.concept && guide.example && guide.title);
      assert.equal(guide.steps.length, 4);
      assert.ok(guide.steps.every(Boolean));
      const [question, choices, correct, why] = guide.quiz;
      assert.ok(question && choices[correct] && why);
      assert.equal(new Set(choices).size, 2);
    }
  }
});

test("CPU examples show the same execution order and timing as the walkthrough", () => {
  for (const [key, guide] of Object.entries(topicGuides.cpu.methods)) {
    const jobs = guide.jobs.map((job, i) => ({ ...job, id: i + 1 }));
    const { timeline } = algorithms.cpu[key].build(jobs).at(-1);
    assert.equal(guide.steps.length, timeline.length + 1);
    assert.deepEqual(guide.slices, timeline.map(({ start, end, id }) => [start, end - start, id]), key);
  }
});

test("sorting and search diagrams follow their algorithm traces", () => {
  for (const id of ["sorting", "search"]) {
    for (const [key, { frames, steps, target }] of Object.entries(topicGuides[id].methods)) {
      const input = frames[0].values;
      const trace = id === "sorting" ? algorithms.sorting[key].build(input) : searchSteps(input, target, key === "binary");
      assert.equal(frames.length, steps.length);
      let cursor = 0;
      for (const { values, active, accent = [], dim = [] } of frames) {
        const indices = [...active, ...accent, ...dim];
        assert.ok(indices.every(i => i >= 0 && i < values.length));
        assert.equal(new Set(indices).size, indices.length);
        const offset = trace.slice(cursor).findIndex(frame => frame.values.every((value, i) => values[i] === value));
        assert.ok(offset >= 0, key + " must show a reachable state");
        cursor += offset + 1;
      }
      if (id === "search") {
        const probes = trace.filter(frame => frame.probe != null).map(frame => frame.probe);
        assert.deepEqual([...new Set(frames.flatMap(frame => frame.active))], probes);
        assert.equal(input[frames.at(-1).active[0]], target);
      }
    }
  }
});
