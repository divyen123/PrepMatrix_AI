import test from "node:test";
import assert from "node:assert/strict";
import { graphGame } from "./arcadeGraphs.js";

const seeds = [0, 1, 2, 3, 42, 99, 337, 715, 2026, 8888, ...Array.from({ length: 40 }, (_, n) => n * 23871 + 10)];

// The independent solvers below use only the displayed problem. Check the
// hints against them and try every incorrect tap without changing the state.
function play(game, moves) {
  let state = game.initial;
  for (const id of moves) {
    const before = JSON.stringify(state);
    const v = game.view(state);
    assert.equal(v.complete, false);
    assert.equal(v.answer, id);
    assert.ok(v.prompt && v.hint && v.detail && v.tasks[v.index]);
    assert.doesNotMatch(v.hint + v.detail + v.prompt, /undefined|NaN/);
    for (const node of v.nodes) {
      if (node.id === id) continue;
      const result = game.move(state, node.id);
      assert.ok(result.error && !result.state);
    }
    const result = game.move(state, id);
    assert.ok(result.message && !result.error);
    assert.equal(JSON.stringify(state), before);
    state = JSON.parse(JSON.stringify(result.state));
  }
  const end = game.view(state);
  assert.equal(end.complete, true);
  assert.equal(end.index, end.tasks.length);
  assert.equal(end.answer, "");
  assert.ok(end.summary && game.move(state, moves.at(-1)).error);
  return end;
}

test("seeded graph boards stay reproducible, distinct and tappable at narrow widths", () => {
  for (const id of ["hash", "bfs", "union"]) for (const hard of [false, true]) {
    const boards = new Set();
    for (const seed of seeds) {
      const game = graphGame(id, seed, hard);
      const v = game.view(game.initial);
      const copy = graphGame(id, seed, hard);
      assert.deepEqual(v, copy.view(copy.initial));
      boards.add(JSON.stringify(v));
      assert.equal(new Set(v.nodes.map(n => n.id)).size, v.nodes.length);
      for (const node of v.nodes) {
        assert.ok(node.label.length <= 3 && node.aria);
        assert.ok(0 <= node.x && node.x <= 100 && 0 <= node.y && node.y <= 100);
        for (const other of v.nodes) {
          if (node === other) continue;
          assert.ok(Math.abs(node.x - other.x) * 2.45 >= 42 || Math.abs(node.y - other.y) * 2.25 >= 60);
        }
      }
    }
    assert.ok(boards.size > seeds.length / 2);
  }
});

test("linear probing visits every collision, including a wrap to slot zero, without overwriting keys", () => {
  for (const seed of seeds) for (const hard of [false, true]) {
    const game = graphGame("hash", seed, hard);
    const { nodes, tasks } = game.view(game.initial);
    const slots = nodes.map(() => "+");
    const moves = [];
    let wrapped = false;
    for (const key of tasks) {
      let i = Number(key) % slots.length;
      while (slots[i] !== "+") {
        moves.push(String(i));
        i = (i + 1) % slots.length;
        if (i === 0) wrapped = true;
      }
      slots[i] = key;
      moves.push(String(i));
    }
    assert.equal(wrapped, true);
    assert.ok(moves.length >= tasks.length + (hard ? 5 : 2));
    assert.deepEqual(play(game, moves).nodes.map(n => n.label), slots);
  }
});

test("breadth-first search enqueues each node once, breaks ties alphabetically and preserves shortest distances", () => {
  for (const seed of seeds) for (const hard of [false, true]) {
    const game = graphGame("bfs", seed, hard);
    const { nodes, edges, strip } = game.view(game.initial);
    const order = strip.values.slice();
    const distances = new Map([[order[0], 0]]);
    const moves = [];
    for (const id of order) {
      moves.push(id);
      const neighbors = edges.flatMap(e => e.from === id ? [e.to] : e.to === id ? [e.from] : []);
      for (const neighbor of neighbors.sort()) {
        if (distances.has(neighbor)) continue;
        distances.set(neighbor, distances.get(id) + 1);
        order.push(neighbor);
        moves.push(neighbor);
      }
    }
    assert.equal(order.length, nodes.length);
    const end = play(game, moves);
    assert.deepEqual(end.strip.values, order);
    assert.equal(end.edges.filter(e => e.lit).length, nodes.length - 1);
    for (const node of end.nodes) assert.equal(parseInt(node.tag, 10), distances.get(node.id));
  }
});

test("union by size resolves non-root requests, breaks ties alphabetically and links only roots", () => {
  for (const seed of seeds) for (const hard of [false, true]) {
    const game = graphGame("union", seed, hard);
    const { nodes, tasks } = game.view(game.initial);
    const groups = nodes.map(n => ({ root: n.id, members: [n.id] }));
    const moves = [], links = [];
    let indirect = false;
    for (const task of tasks) {
      const pair = task.split("+");
      const sets = pair.map(id => groups.find(g => g.members.includes(id)));
      if (sets.some((set, i) => set.root !== pair[i])) indirect = true;
      const [keep, attach] = sets.sort((a, b) => b.members.length - a.members.length || a.root.localeCompare(b.root));
      assert.notEqual(keep, attach);
      moves.push(keep.root, attach.root);
      links.push(attach.root + keep.root);
      keep.members.push(...attach.members);
      groups.splice(groups.indexOf(attach), 1);
    }
    assert.equal(indirect, true);
    assert.equal(groups.length, 1);
    const end = play(game, moves);
    assert.deepEqual(end.edges.map(({ from, to }) => from + to).sort(), links.sort());
    assert.equal(end.nodes.find(n => n.id === groups[0].root).tag, "size " + nodes.length);
  }
});
