import { test } from "node:test";
import assert from "node:assert/strict";
import { brainRegions, brainSource, slides, shuffled, studyPrompt } from "./medicalExplorers.js";
import { ANATOMY_ORGANS } from "./anatomyOrgans.js";

test("study sets have unique targets, explanations, and shuffled quizzes without repeats", () => {
  assert.equal(brainRegions.length, 6);
  assert.equal(slides.length, 3);
  for (const {parts, source} of [...slides, {parts:brainRegions, source:brainSource}]) {
    assert.match(source.url, /^https:\/\//);
    const ids = parts.map(part=>part.id);
    assert.equal(new Set(ids).size, ids.length);
    const randomized = shuffled(parts);
    assert.notEqual(randomized, parts);
    assert.deepEqual(randomized.map(part=>part.id).sort(), [...ids].sort());
    assert.deepEqual(parts.map(part=>part.id), ids);
    for (const part of parts) {
      assert.match(part.question, /\?$/);
      assert.ok(part.description && part.example && part.name && part.focus);
      assert.ok(!part.question.toLowerCase().includes(part.name.toLowerCase()));
    }
  }
});

test("study prompts contain the selected structure and simulator reading, without profile data", () => {
  for (const part of [...ANATOMY_ORGANS,...brainRegions,...slides.flatMap(slide=>slide.parts)]) {
    const prompt = studyPrompt({ ...part, userProfile:"private", simulator:"current lab reading" }, "demo");
    assert.ok(prompt.includes(part.name));
    assert.ok(prompt.includes(part.description));
    assert.match(prompt,/current lab reading/);
    assert.doesNotMatch(prompt,/private/);
    assert.match(prompt,/education only/);
  }
});
