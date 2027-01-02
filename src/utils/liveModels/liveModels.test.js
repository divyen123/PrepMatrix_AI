import assert from "node:assert/strict";
import { test } from "node:test";
import { LIVE_MODELS } from "./index.js";
import { liveModelsFor } from "./match.js";

const { stack, queue, "linked-list": linkedList, array, searching, sorting, "search-tree": searchTree, heap, "hash-table": hashTable, graph } = LIVE_MODELS;

/** Random numbers that are the same on every run. */
function seeded(seed) {
  let state = seed * 7919;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
const seeds = (count, check) => { for (let seed = 1; seed <= count; seed += 1) check(seeded(seed), seed); };
const act = (model, state, id, random, rest = {}) => {
  const frames = model.run(state, { id, ...rest }, random);
  return { frames, state: frames.at(-1).state, note: frames.at(-1).note };
};
const choices = (model, random) => (model.options?.(model.start(random)) || []).reduce(
  (sets, option) => sets.flatMap((set) => option.values.map((value) => ({ ...set, [option.id]: value.id }))), [{}],
);
const idsOn = (model, state) => { const view = model.draw(state); return [...view.tiles, ...(view.slots || [])].map((item) => item.id); };

test("every frame of every model can be drawn, and every sentence is complete", () => {
  for (const model of Object.values(LIVE_MODELS)) {
    const check = ({ state, looks = {}, note }) => {
      const view = model.draw(state);
      const ids = idsOn(model, state);
      assert.equal(new Set(ids).size, ids.length, `${model.id} repeats an id`);
      for (const tile of view.tiles) assert.ok(tile.x > 0 && tile.x < view.columns && tile.y > 0 && tile.y < view.rows, `${model.id} draws ${tile.value} outside`);
      for (const id of [...Object.keys(looks), ...(view.links || []).flatMap((link) => [link.from, link.to])]) assert.ok(ids.includes(id), `${model.id} points at ${id}: ${note}`);
      for (const text of [note, model.describe(state)]) assert.doesNotMatch(text, /undefined|NaN|\[object/u);
    };
    for (const options of choices(model, seeded(1))) {
      seeds(6, (random) => {
        let state = model.start(random, options);
        for (let turn = 0; turn < 25; turn += 1) {
          const taps = model.draw(state).tiles.map((tile) => model.tap?.(state, tile.id)).filter(Boolean);
          const open = [...model.actions(state).filter((action) => !action.disabled), ...taps, ...(model.auto ? [{ id: model.auto }] : [])];
          const frames = model.run(state, open[Math.floor(random() * open.length)], random);
          frames.forEach(check);
          state = frames.at(-1).state;
        }
      });
    }
  }
});

test("every question can be answered on the model, and the model then shows why", () => {
  for (const model of Object.values(LIVE_MODELS)) {
    for (const options of choices(model, seeded(1))) {
      seeds(25, (random) => {
        const { state, ask, answers, then = [], frames = [], why } = model.ask(random, options);
        const ids = idsOn(model, state);
        assert.ok(answers.length && answers.every((id) => ids.includes(id)), `${model.id}: ${ask}`);
        assert.match(ask, /Tap .+\.$/u);
        assert.doesNotMatch(`${ask} ${why}`, /undefined|NaN/u);
        let now = state;
        for (const action of then) now = act(model, now, action.id, random).state;
        frames.forEach((frame) => model.draw(frame.state));
      });
    }
  }
});

test("a stack gives back the newest value first and refuses to overflow or underflow", () => {
  seeds(20, (random) => {
    let state = stack.start(random);
    const expected = state.items.map((item) => item.value);
    for (let turn = 0; turn < 40; turn += 1) {
      const id = random() < 0.5 ? "push" : "pop";
      const { value } = state.next;
      const result = act(stack, state, id, random);
      if (id === "push" && expected.length === 5) assert.match(result.note, /full.*overflow/u);
      else if (id === "push") { expected.push(value); assert.match(result.note, new RegExp(`^${value} went on top`, "u")); }
      else if (!expected.length) assert.match(result.note, /empty.*underflow/u);
      else assert.match(result.note, new RegExp(`^${expected.pop()} came off the top`, "u"));
      state = result.state;
      assert.deepEqual(state.items.map((item) => item.value), expected);
    }
  });
  const state = stack.start(seeded(1));
  const [bottom] = state.items;
  const buried = act(stack, state, "peek", seeded(2), { tile: bottom.id });
  assert.match(buried.note, new RegExp(`^${bottom.value} is under 2 other blocks`, "u"));
  assert.equal(buried.frames[0].stop, true);
});

test("a queue serves in arrival order and wraps round its slots", () => {
  let wraps = 0;
  seeds(20, (random) => {
    let state = queue.start(random);
    const line = [2, 3, 4].map((slot) => state.slots[slot].value);
    for (let turn = 0; turn < 40; turn += 1) {
      const id = random() < 0.55 ? "enqueue" : "dequeue";
      const { value } = state.next;
      const result = act(queue, state, id, random);
      if (id === "enqueue" && line.length === 6) assert.match(result.note, /overflow/u);
      else if (id === "enqueue") { line.push(value); wraps += /wrapped round/u.test(result.note); }
      else if (!line.length) assert.match(result.note, /underflow/u);
      else assert.match(result.note, new RegExp(`^${line.shift()} left from the front`, "u"));
      state = result.state;
      assert.equal(state.size, line.length);
      assert.deepEqual(Array.from({ length: state.size }, (_, place) => state.slots[(state.front + place) % 6].value), line);
    }
  });
  assert.ok(wraps > 5);
});

test("a linked list stays linked from head to null through every change", () => {
  const follow = (state) => { const values = []; for (let id = state.head; id; id = state.links[id]) values.push(state.nodes.find((node) => node.id === id).value); return values; };
  seeds(20, (random) => {
    let state = linkedList.start(random);
    const expected = follow(state);
    for (let turn = 0; turn < 30; turn += 1) {
      const open = linkedList.actions(state).filter((action) => !action.disabled);
      const { id } = open[Math.floor(random() * open.length)];
      const chosen = state.nodes.find((node) => node.id === state.chosen)?.value;
      const { value } = state.next;
      const result = act(linkedList, state, id, random);
      if (id === "front") expected.unshift(value);
      if (id === "end") expected.push(value);
      if (id === "find") assert.match(result.note, new RegExp(`^Found ${chosen} after ${expected.indexOf(chosen) + 1} node`, "u"));
      if (id === "delete") expected.splice(expected.indexOf(chosen), 1);
      state = result.state;
      assert.deepEqual(follow(state), expected);
      assert.deepEqual(state.nodes.map((node) => node.value), expected);
      assert.equal(state.lifted, null);
    }
  });
});

test("an array shifts exactly the elements after the change", () => {
  seeds(20, (random) => {
    let state = array.start(random);
    const expected = state.items.map((item) => item.value);
    for (let turn = 0; turn < 30; turn += 1) {
      state = act(array, state, "choose", random, { place: Math.floor(random() * 7) }).state;
      const at = state.chosen;
      const id = at < expected.length && random() < 0.5 ? "delete" : "insert";
      const { value } = state.next;
      const before = expected.length;
      const result = act(array, state, id, random);
      if (id === "delete") { expected.splice(at, 1); assert.equal(result.frames.length, 1 + (before - 1 - at)); }
      else if (before === 7) assert.match(result.note, /no room/u);
      else { expected.splice(at, 0, value); assert.equal(result.frames.length, 1 + (before - at)); }
      state = result.state;
      assert.deepEqual(state.items.map((item) => item.value), expected);
      const places = array.draw(state).tiles.map((tile) => tile.x - 0.5);
      assert.deepEqual(places, expected.map((_, index) => index));
    }
  });
});

test("binary search finds every target in four looks at most and never rules the target out", () => {
  seeds(200, (random) => {
    let state = searching.start(random, { method: "binary" });
    let looks = 0;
    while (state.found === null) {
      const where = state.boxes.findIndex((box) => box.value === state.target);
      assert.ok(where >= state.low && where <= state.high);
      state = act(searching, state, "next", random).state;
      looks += 1;
    }
    assert.ok(looks >= 2 && looks <= 4, `${looks} looks`);
    assert.equal(state.boxes[state.found].value, state.target);
  });
  const state = searching.start(seeded(3), { method: "binary" });
  const edge = act(searching, state, "open", seeded(1), { place: state.boxes[0].value === state.target ? 1 : 0 });
  assert.match(edge.note, /11 boxes became 10\. The middle box would have left 5 at most\./u);
  const outside = act(searching, act(searching, state, "next", seeded(1)).state, "open", seeded(1), { place: state.target > state.boxes[5].value ? 0 : 10 });
  assert.match(outside.note, /already ruled out/u);

  let linear = searching.start(seeded(4), { method: "linear" });
  const where = linear.boxes.findIndex((box) => box.value === linear.target);
  let frames = 0;
  while (linear.found === null) { linear = act(searching, linear, "next", seeded(1)).state; frames += 1; }
  assert.equal(frames, where + 1);
});

test("every sort ends in order, and counts its comparisons and swaps truthfully", () => {
  // The same sorts written plainly, to check the counts the student sees.
  const count = (method, input) => {
    const list = [...input];
    let compared = 0;
    let moved = 0;
    const more = (first, second) => { compared += 1; return first > second; };
    const swap = (first, second) => { moved += 1; [list[first], list[second]] = [list[second], list[first]]; };
    if (method === "bubble") {
      for (let end = list.length - 1, again = true; end > 0 && again; end -= 1) {
        again = false;
        for (let index = 0; index < end; index += 1) if (more(list[index], list[index + 1])) { swap(index, index + 1); again = true; }
      }
    } else if (method === "selection") {
      for (let start = 0; start < list.length - 1; start += 1) {
        let least = start;
        for (let index = start + 1; index < list.length; index += 1) if (more(list[least], list[index])) least = index;
        if (least !== start) swap(start, least);
      }
    } else if (method === "insertion") {
      for (let place = 1; place < list.length; place += 1) for (let index = place; index > 0 && more(list[index - 1], list[index]); index -= 1) swap(index - 1, index);
    } else if (method === "merge") {
      const sort = (part) => {
        if (part.length < 2) return part;
        const middle = Math.ceil(part.length / 2);
        const [left, right] = [sort(part.slice(0, middle)), sort(part.slice(middle))];
        const merged = [];
        while (left.length && right.length) merged.push(more(left[0], right[0]) ? right.shift() : left.shift());
        moved += part.length;
        return [...merged, ...left, ...right];
      };
      list.splice(0, list.length, ...sort(list));
    } else {
      const sort = (low, high) => {
        if (low >= high) return;
        let border = low;
        for (let index = low; index < high; index += 1) if (more(list[high], list[index])) { if (border !== index) swap(border, index); border += 1; }
        if (border !== high) swap(border, high);
        sort(low, border - 1);
        sort(border + 1, high);
      };
      sort(0, list.length - 1);
    }
    return { list, compared, moved };
  };
  for (const { method, order } of choices(sorting, seeded(1))) {
    seeds(15, (random) => {
      const state = sorting.start(random, { method, order });
      const input = state.bars.map((bar) => bar.value);
      const { frames, note, state: after } = act(sorting, state, "sort", random);
      const expected = count(method, input);
      assert.deepEqual(after.bars.map((bar) => bar.value), [...input].sort((first, second) => first - second), method);
      assert.deepEqual(after.bars.map((bar) => bar.value), expected.list);
      assert.ok(note.startsWith(`Sorted with ${expected.compared} comparison${expected.compared === 1 ? "" : "s"} and ${expected.moved} ${method === "merge" ? "move" : "swap"}${expected.moved === 1 ? "" : "s"}.`), `${method} ${order}: ${note}, expected ${JSON.stringify(expected)}`);
      assert.equal(after.done.length, 8);
      for (const frame of frames) assert.equal(new Set(sorting.draw(frame.state).tiles.map((tile) => `${tile.x}/${tile.y > 2.5}`)).size >= 7, true);
    });
  }
});

test("bars marked as in their final place never move again", () => {
  for (const method of ["bubble", "selection", "quick"]) {
    seeds(15, (random) => {
      const { frames } = act(sorting, sorting.start(random, { method }), "sort", random);
      const sorted = frames.at(-1).state.bars.map((bar) => bar.id);
      for (const { state } of frames) for (const id of state.done) assert.equal(state.bars.findIndex((bar) => bar.id === id), sorted.indexOf(id), method);
    });
  }
});

test("a search tree keeps its order through inserts and deletes, and visits in the order it names", () => {
  const values = (node) => (node ? [...values(node.left), node.value, ...values(node.right)] : []);
  const visits = {
    in: values,
    pre: (node) => (node ? [node.value, ...visits.pre(node.left), ...visits.pre(node.right)] : []),
    post: (node) => (node ? [...visits.post(node.left), ...visits.post(node.right), node.value] : []),
  };
  seeds(25, (random) => {
    let state = searchTree.start(random);
    const expected = new Set(values(state.root));
    for (let turn = 0; turn < 30; turn += 1) {
      const taps = searchTree.draw(state).tiles;
      if (taps.length) state = act(searchTree, state, "choose", random, { tile: taps[Math.floor(random() * taps.length)].id }).state;
      const open = searchTree.actions(state).filter((action) => !action.disabled && action.id !== "visit");
      const { id } = open[Math.floor(random() * open.length)];
      const chosen = taps.find((tile) => tile.id === state.chosen)?.value;
      const { value } = state.next;
      state = act(searchTree, state, id, random).state;
      if (id === "insert") expected.add(value);
      if (id === "delete") expected.delete(chosen);
      assert.deepEqual(values(state.root), [...expected].sort((first, second) => first - second));
      for (const order of ["in", "pre", "post"]) {
        if (!state.root) continue;
        assert.deepEqual(act(searchTree, { ...state, order }, "visit", random).state.output, visits[order](state.root), order);
      }
    }
  });
  const level = act(searchTree, { ...searchTree.start(seeded(5)), order: "level" }, "visit", seeded(1)).state;
  const rows = new Map(searchTree.draw(level).tiles.map((tile) => [tile.value, tile.y]));
  assert.deepEqual(level.output.map((value) => rows.get(value)), level.output.map((value) => rows.get(value)).sort((first, second) => first - second));
});

test("a heap keeps the best value on top and its parents ahead of their children", () => {
  for (const kind of ["max", "min"]) {
    const ahead = (first, second) => (kind === "max" ? first > second : first < second);
    seeds(20, (random) => {
      let state = heap.start(random, { kind });
      const held = state.items.map((item) => item.value);
      for (let turn = 0; turn < 30; turn += 1) {
        const open = heap.actions(state).filter((action) => !action.disabled);
        const { id } = open[Math.floor(random() * open.length)];
        const top = state.items[0]?.value;
        const { value } = state.next;
        state = act(heap, state, id, random).state;
        if (id === "insert") held.push(value);
        else { assert.equal(top, kind === "max" ? Math.max(...held) : Math.min(...held)); held.splice(held.indexOf(top), 1); }
        assert.deepEqual(state.items.map((item) => item.value).sort(), [...held].sort());
        state.items.forEach((item, index) => { if (index) assert.ok(ahead(state.items[Math.floor((index - 1) / 2)].value, item.value)); });
      }
    });
  }
});

test("a hash table puts every key in the bucket of its remainder", () => {
  seeds(20, (random) => {
    let state = hashTable.start(random);
    assert.ok(state.buckets.some((chain) => chain.length > 1), "starts with a collision to look at");
    for (let turn = 0; turn < 15; turn += 1) {
      const { value } = state.next;
      const result = act(hashTable, state, "insert", random);
      assert.ok(result.state.buckets[value % 7].some((key) => key.value === value));
      state = result.state;
      assert.match(act(hashTable, state, "find", random).note, new RegExp(`^Found ${value} after`, "u"));
      state.buckets.forEach((chain, bucket) => chain.forEach((key) => assert.equal(key.value % 7, bucket)));
    }
  });
});

test("graph searches visit every place once, in the order their names promise", () => {
  const near = { A: "BC", B: "ADE", C: "AEF", D: "BG", E: "BCH", F: "CH", G: "D", H: "EF" };
  for (const start of Object.keys(near)) {
    const line = [start];
    const wide = [];
    while (line.length) { const name = line.shift(); if (wide.includes(name)) continue; wide.push(name); line.push(...near[name]); }
    const deep = [];
    const go = (name) => { if (deep.includes(name)) return; deep.push(name); [...near[name]].forEach(go); };
    go(start);
    for (const [method, expected] of [["bfs", wide], ["dfs", deep]]) {
      const { frames, state } = act(graph, graph.start(seeded(1), { method, start }), "search", seeded(1));
      assert.deepEqual(state.visited, expected, `${method} from ${start}`);
      assert.equal(state.roads.length, 7);
      assert.equal(frames[0].state.visited.length, 0);
    }
  }
});

test("topics get the models their titles name", () => {
  const ids = (title, text) => liveModelsFor({ title, text }).map(({ id, options }) => [id, ...Object.values(options)].join(":")).join(" ");
  const cases = [
    ["Stack", "A stack is a LIFO structure. Push adds and pop removes.", "stack"],
    ["Stacks and Queues", "Push and pop work on the top. Enqueue adds at the rear.", "stack queue"],
    ["Circular queue using arrays", "FIFO order. The rear index wraps round to the first element.", "queue array"],
    ["Singly linked lists", "", "linked-list"],
    ["Binary search", "", "searching:binary"],
    ["Linear search and binary search", "", "searching:linear"],
    ["Binary Search Trees", "", "search-tree"],
    ["Inorder traversal", "", "search-tree:in"],
    ["Bubble sort", "", "sorting:bubble"],
    ["Quick Sort algorithm", "", "sorting:quick"],
    ["Sorting algorithms", "Compare bubble sort with merge sort.", "sorting"],
    ["Sorting an array with quick sort", "Each element moves past the pivot.", "sorting:quick array"],
    ["Priority queue", "Usually a max-heap, where each parent beats its children.", "heap"],
    ["Hashing", "Keys go to buckets, and a collision starts a chain.", "hash-table"],
    ["BFS and DFS", "", "graph:bfs"],
    ["Graphs", "A graph has vertices joined by edges.", "graph"],
  ];
  for (const [title, text, expected] of cases) assert.equal(ids(title, text), expected, title);
});

test("words with other meanings get no model", () => {
  const cases = [
    ["Stack", "Geologists call these tall rock pillars in the sea a stack."],
    ["TCP/IP protocol stack", "Each layer can push data to the one below and pop headers."],
    ["Heap memory", "The heap holds objects. The root set keeps them alive."],
    ["Cryptographic hash functions", "A collision is hard to find."],
    ["Graphs of linear functions", "The slope shows how steep a line is."],
    ["Message queues", "Consumers read in FIFO order."],
    ["Queueing theory", "Arrivals are served first in, first out."],
    ["Antenna arrays", "Each element adds to the beam."],
    ["Two-dimensional arrays", "Each element has a row index and a column index."],
    ["Binary numbers", "Each digit is 0 or 1."],
    ["Photosynthesis", "Light reactions push electrons along."],
    ["", ""],
  ];
  for (const [title, text] of cases) assert.deepEqual(liveModelsFor({ title, text }), [], title);
  assert.deepEqual(liveModelsFor(), []);
});
