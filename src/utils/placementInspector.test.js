import assert from "node:assert/strict";
import test from "node:test";
import { buildTrace, LABS } from "./placementLab.js";
import { dataIssue, inspectPart, trackPart } from "./placementInspector.js";

test("stack and queue inspections read the current ends, including empty containers", () => {
  const { frames } = buildTrace("stack", [3], "push", { value: 4 });
  assert.match(inspectPart("stack", frames[0], "slot:1").description, /fill index 1/u);
  assert.equal(trackPart("slot:1", frames[0], frames.at(-1)), "item:1");
  assert.equal(inspectPart("stack", frames.at(-1), "top").code, "stack[-1]  # 4");
  const queue = buildTrace("queue", [9, 1, 5], "dequeue").frames;
  assert.equal(inspectPart("queue", queue.at(-1), "front").code, "queue[0]  # 1");
  assert.equal(inspectPart("queue", queue.at(-1), "rear").code, "queue[-1]  # 5");
  assert.equal(trackPart("item:0", queue[0], queue.at(-1)), null);
  assert.equal(trackPart("item:2", queue[0], queue.at(-1)), "item:1");
  for (const [id, part] of [["stack", "top"], ["queue", "front"], ["queue", "rear"]]) {
    assert.match(inspectPart(id, { values: [] }, part).code, /if not/u);
  }
});

test("list pointers and Python expressions reflect insertions, the tail and None", () => {
  const { frames } = buildTrace("linked", [5, 9], "insert", { value: 13, index: 0 });
  const end = frames.at(-1);
  assert.equal(inspectPart("linked", end, "head").code, "head.value  # 13");
  assert.equal(trackPart("link:0", frames[0], end), "link:1");
  assert.equal(inspectPart("linked", end, "link:1").code, "head.next.next.value  # 9");
  assert.equal(inspectPart("linked", end, "link:2").code, "head.next.next.next is None");
  assert.equal(inspectPart("linked", { values: [] }, "null").code, "head is None");
});

test("the cursor explains the active node and the stop condition independently of head", () => {
  const { frames } = buildTrace("linked", [5, 7], "traverse");
  const second = frames.find(frame => frame.cursor === 1);
  assert.equal(inspectPart("linked", second, "current").code, "current.value  # 7");
  assert.equal(inspectPart("linked", second, "head").code, "head.value  # 5");
  assert.equal(inspectPart("linked", frames.at(-1), "current").code, "current is None");
});

test("the selected bar follows its original identity across comparisons, swaps and rewinding", () => {
  const { frames } = buildTrace("sorting", [7, 7, 1], "bubble");
  const comparison = frames.find(frame => frame.comparing);
  assert.match(inspectPart("sorting", comparison, "item:0").description, /index 1/u);
  const end = frames.at(-1);
  assert.equal(trackPart("item:1", frames[0], end), "item:2");
  assert.equal(trackPart("item:2", end, frames[0]), "item:1");
  assert.equal(inspectPart("sorting", end, "item:2").code, "a[2]  # 7");
  assert.match(inspectPart("sorting", end, "item:2").description, /sorted/u);
});

test("input errors block malformed values while out-of-bounds list indices can be demonstrated", () => {
  const [insert, remove] = LABS.linked.operations;
  assert.equal(dataIssue("linked", insert, { value: "1", index: "0" }), "");
  assert.equal(dataIssue("linked", remove, { index: "99" }), "");
  assert.ok(dataIssue("linked", insert, { value: "", index: "0" }));
  assert.ok(dataIssue("linked", remove, { index: "-1" }));
  const [sort] = LABS.sorting.operations;
  assert.equal(dataIssue("sorting", sort, { array: "2, 1, 99" }), "");
  for (const array of ["", "2", "1,", "3, 5.4", "2,0", "1,100", "1,2,3,4,5,6,7,8,9"]) {
    assert.ok(dataIssue("sorting", sort, { array }));
  }
});
