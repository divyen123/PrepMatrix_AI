import assert from "node:assert/strict";
import test from "node:test";
import { buildTrace, LABS } from "./placementLab.js";

const last = (...args) => buildTrace(...args).frames.at(-1);

test("every operation replays from the unchanged input with valid code lines and scene indices", () => {
  for (const [id, lab] of Object.entries(LABS)) {
    for (const { id: operation } of lab.operations) {
      for (const values of [[], [5], lab.initial, Array(lab.capacity).fill(9)]) {
        const input = Object.freeze([...values]);
        const { code, frames } = buildTrace(id, input, operation);
        assert.ok(frames.length >= 2);
        assert.deepEqual(frames[0].values, values);
        assert.deepEqual(buildTrace(id, input, operation), { code, frames });
        for (const frame of frames) {
          assert.ok(frame.title && frame.description);
          assert.ok(code[frame.line - 1]?.trim());
          assert.equal(frame.ids.length, frame.values.length);
          assert.equal(new Set(frame.ids).size, frame.values.length);
          for (const key of ["active", "comparing", "sorted", "links"]) {
            for (const index of frame[key] ?? []) {
              assert.ok(Number.isInteger(index) && index >= 0 && index < frame.values.length);
            }
          }
        }
      }
    }
  }
});

test("a stack removes the newest item, a queue removes the oldest, and inspection leaves both intact", () => {
  const data = [17, 5, 17];
  for (const [lab, add, read, take] of [["stack", "push", "peek", "pop"], ["queue", "enqueue", "front", "dequeue"]]) {
    const after = last(lab, data, add, { value: 23 }).values;
    assert.deepEqual(after, [...data, 23]);
    const inspected = last(lab, after, read);
    const removed = last(lab, after, take);
    assert.deepEqual(inspected.values, after);
    assert.equal(inspected.result, lab === "stack" ? "23" : "17");
    assert.equal(removed.result, inspected.result);
    assert.deepEqual(removed.values, lab === "stack" ? data : [5, 17, 23]);
    assert.deepEqual(removed.ids, lab === "stack" ? ["0", "1", "2"] : ["1", "2", "3"]);
    assert.deepEqual(last(lab, [7], take).values, []);
  }
});

test("full and empty structures stop on the matching Python exception before mutation", () => {
  for (const id of ["stack", "queue", "linked"]) {
    const { capacity, operations } = LABS[id];
    for (const { id: op, usesValue } of operations) {
      if (op === "traverse") continue;
      const values = usesValue ? Array(capacity).fill(6) : [];
      const { code, frames } = buildTrace(id, values, op);
      const final = frames.at(-1);
      assert.match(code[final.line - 1], usesValue ? /raise OverflowError/u : /raise IndexError/u);
      assert.ok(frames.every(frame => frame.values.length === values.length));
      assert.deepEqual(final.values, values);
    }
  }
});

test("list edits preserve node identities and the successor at the head, middle and tail", () => {
  const data = [5, 7, 5];
  for (let index = 0; index <= data.length; index++) {
    const inserted = last("linked", data, "insert", { index, value: 9 });
    assert.deepEqual(inserted.values, data.toSpliced(index, 0, 9));
    assert.deepEqual(inserted.ids, ["0", "1", "2"].toSpliced(index, 0, "3"));
    const restored = last("linked", inserted.values, "remove", { index });
    assert.equal(restored.result, "9");
    assert.deepEqual(restored.values, data);
  }
  assert.deepEqual(last("linked", [], "insert", { index: 0, value: 9 }).values, [9]);
  assert.deepEqual(last("linked", [9], "remove", { index: 0 }).values, []);
  assert.equal(last("linked", data, "insert", { index: -1 }).result, "Invalid index");
  assert.equal(last("linked", data, "remove", { index: data.length }).result, "Invalid index");
});

test("traversal follows each link to None, including duplicate values and empty lists", () => {
  const { code, frames } = buildTrace("linked", [9, 7, 9], "traverse");
  const moves = frames.filter(frame => code[frame.line - 1].includes("current = current.next"));
  assert.deepEqual(moves.map(frame => frame.links), [[0], [1], [2]]);
  assert.deepEqual(moves.map(frame => frame.active), [[1], [2], []]);
  assert.equal(frames.at(-1).result, "9 → 7 → 9");
  assert.equal(last("linked", [], "traverse").result, "Empty");
});

test("Peek and Front animate one read from the appropriate end without moving any item", () => {
  for (const [lab, op, expected] of [["stack", "peek", 2], ["queue", "front", 0]]) {
    const values = [5, 8, 11];
    const { frames, code } = buildTrace(lab, values, op);
    assert.ok(frames.every(frame => frame.operation === op));
    assert.deepEqual(frames.map(frame => frame.stage), ["init", "check", "change", "output"]);
    for (const frame of frames) {
      assert.deepEqual(frame.active, [expected]);
      assert.deepEqual(frame.values, values);
      assert.deepEqual(frame.ids, ["0", "1", "2"]);
    }
    const reads = frames.filter(frame => frame.readIndex != null);
    assert.equal(reads.length, 1);
    assert.equal(reads[0].readIndex, expected);
    assert.equal(code[reads[0].line - 1], op === "peek" ? "item = stack[-1]" : "item = queue[0]");
    assert.equal(frames.at(-1).result, String(values[expected]));
    assert.ok(buildTrace(lab, [], op).frames.every(frame => frame.readIndex == null));
  }
});

test("the traversal cursor distinguishes duplicate nodes, advances only on next and stops at None", () => {
  for (const values of [[], [5], [5, 5, 7, 8, 5, 8]]) {
    const { frames } = buildTrace("linked", values, "traverse");
    let cursor, visited = 0;
    for (const frame of frames) {
      if (frame.stage === "start") cursor = 0;
      if (frame.stage === "visit") {
        assert.equal(frame.readIndex, cursor);
        visited++;
      }
      if (frame.stage === "advance") cursor++;
      assert.equal(frame.cursor, cursor);
      assert.equal(frame.visited, visited);
    }
    assert.equal(cursor, values.length);
    assert.equal(visited, values.length);
  }
});

test("all three sorts preserve the elements and report actual comparisons and swaps on every frame", () => {
  for (const { id } of LABS.sorting.operations) {
    for (const data of [[], [4], [5, 5, 5], [5, 1, 4, 1, 3], [1, 2, 3], [4, 3, 2, 1], LABS.sorting.initial]) {
      const { code, frames } = buildTrace("sorting", data, id);
      let comparisons = 0;
      let swaps = 0;
      let previous = frames[0];
      for (const frame of frames) {
        if (frame.comparing?.length) comparisons++;
        const changed = frame.ids.filter((key, i) => key !== previous.ids[i]);
        if (changed.length) {
          assert.equal(changed.length, 2);
          assert.match(code[frame.line - 1], /\] = a\[/u);
          swaps++;
        }
        assert.deepEqual(frame.values, frame.ids.map(key => data[key]));
        assert.deepEqual(frame.stats, { comparisons, swaps });
        previous = frame;
      }
      assert.deepEqual(previous.values, [...data].sort((a, b) => a - b));
      assert.deepEqual(previous.sorted, data.map((_, i) => i));
      if (id !== "selection") {
        const stableIds = data.map((_, i) => String(i)).sort((a, b) => data[a] - data[b]);
        assert.deepEqual(previous.ids, stableIds);
      }
    }
  }
  assert.deepEqual(last("sorting", [3, 2, 1], "bubble").stats, { comparisons: 3, swaps: 3 });
  assert.deepEqual(last("sorting", [3, 2, 1], "selection").stats, { comparisons: 3, swaps: 1 });
  assert.deepEqual(last("sorting", [1, 2, 3], "insertion").stats, { comparisons: 2, swaps: 0 });
});
