import test from "node:test";
import assert from "node:assert/strict";
import { practiceSeconds, previewKey, previewPages, restorePreview } from "./examPaperPreview.js";
import { paperQuestions } from "./examPaperPdf.js";

test("reading pages retain the PDF question order, numbering and section metadata", () => {
  const questions = paperQuestions({ sections: [
    { title: "A", marks: 2, questions: Array.from({ length: 6 }, (_, i) => ({ question: String(i) })) },
    { title: "B", marksPerQuestion: 5, questions: [{ question: "Last" }] },
  ] });
  const pages = previewPages(questions);
  assert.deepEqual(pages.map((page) => page.length), [5, 2]);
  assert.deepEqual(pages[1][1], { number: 7, question: { question: "Last", marks: 5, sectionTitle: "B" } });
  assert.deepEqual(previewPages([]), []);
});

test("preview annotations are scoped to a paper and profile, and cannot leak to an anonymous key", () => {
  assert.notEqual(previewKey("profile1", "a"), previewKey("profile2", "a"));
  assert.notEqual(previewKey("profile1", "a"), previewKey("profile1", "b"));
  assert.equal(previewKey("", "a"), "");
  assert.equal(previewKey("profile1", ""), "");
  const preview = restorePreview({
    page: -1,
    entries: { 1: { note: "Revisit", highlight: true, answer: "Draft" }, 2: { note: "Invalid" } },
    timer: { remaining: -10 },
  }, 1, 1, 3600);
  assert.equal(preview.page, 0);
  assert.deepEqual(preview.entries, { 1: { note: "Revisit", highlight: true, answer: "Draft" } });
  assert.equal(preview.timer.remaining, 3600);
});

test("practice uses an absolute deadline so it keeps time across closes, and pauses independently", () => {
  const running = restorePreview({ timer: { endsAt: 10000 } }, 5, 1, 60);
  assert.equal(practiceSeconds(running.timer, 6800), 4);
  assert.equal(practiceSeconds(running.timer, 12000), 0);
  const paused = restorePreview({ timer: { remaining: 12 } }, 5, 1, 60);
  assert.equal(practiceSeconds(paused.timer, 19000), 12);
});
