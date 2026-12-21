import assert from "node:assert/strict";
import test from "node:test";
import { listAt, listEdits, listEnterEdits, offsetAfterEdits } from "./noteLists.js";

function apply(text, edits) {
  return edits.reduceRight((current, { offset, length, value }) =>
    current.slice(0, offset) + value + current.slice(offset + length), text);
}

test("toggle the lines touched by a selection without affecting the next line", () => {
  const text = "Intro\nAlpha\nBeta\nNext";
  const start = text.indexOf("pha");
  const end = text.indexOf("Next");
  const edits = listEdits(text, start, end, "bullets");
  const bulleted = apply(text, edits);
  assert.equal(bulleted, "Intro\n• Alpha\n• Beta\nNext");
  const nextStart = offsetAfterEdits(start, edits);
  const nextEnd = offsetAfterEdits(end, edits);
  assert.equal(bulleted.slice(nextStart, nextEnd), "pha\n• Beta\n");
  assert.equal(listAt(bulleted, nextStart), "bullets");
  assert.equal(apply(bulleted, listEdits(bulleted, nextStart, nextEnd, "bullets")), text);
  assert.equal(apply(bulleted, listEdits(bulleted, nextStart, nextEnd, "numbers")), "Intro\n1. Alpha\n2. Beta\nNext");
});

test("list markers work at an empty caret and Enter leaves an empty item", () => {
  for (const [kind, prefix, next] of [["numbers", "1. ", "2. "], ["bullets", "• ", "• "]]) {
    const edits = listEdits("", 0, 0, kind);
    assert.equal(apply("", edits), prefix);
    assert.equal(offsetAfterEdits(0, edits), prefix.length);
    const item = prefix + "Learn";
    const more = apply(item, listEnterEdits(item, item.length, item.length));
    assert.equal(more, item + "\n" + next);
    const exit = listEnterEdits(more, more.length, more.length);
    assert.equal(apply(more, exit), item + "\n");
    assert.equal(offsetAfterEdits(more.length, exit), item.length + 1);
  }
  assert.equal(listEnterEdits("3.14", 4, 4), null);
});

test("a new numbered item renumbers following siblings but stops at a paragraph", () => {
  const text = "9. Read\n10. Write\n\n1. Other";
  const edits = listEnterEdits(text, 7, 7);
  assert.equal(apply(text, edits), "9. Read\n10. \n11. Write\n\n1. Other");
  assert.equal(offsetAfterEdits(7, edits), 12);
  assert.equal(listAt(text, 10), "numbers");
  assert.equal(listAt(text, 0), "numbers");
  assert.equal(apply("1. Read\nWrite", listEdits("1. Read\nWrite", 8, 8, "numbers")), "1. Read\n2. Write");
});
