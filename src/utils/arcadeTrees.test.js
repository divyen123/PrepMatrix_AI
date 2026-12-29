import assert from "node:assert/strict";
import test from "node:test";
import { treeGame } from "./arcadeTrees.js";

const seeds = Array.from({ length: 64 }, (_, i) => i * 113);
const games = ["bst", "heap", "trie"];

function checkBoard({ nodes, edges }) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  assert.equal(byId.size, nodes.length);
  assert.equal(edges.length, nodes.length - 1);
  for (const [i, node] of nodes.entries()) {
    assert.ok(node.aria && node.label.length > 0 && node.label.length <= 3);
    assert.ok(node.x >= 0 && node.x <= 100 && node.y >= 0 && node.y <= 100);
    for (const other of nodes.slice(i + 1)) {
      // Check center spacing at the smallest supported board size.
      assert.ok(Math.hypot((node.x - other.x) * 2.45, (node.y - other.y) * 2.25) >= 42);
    }
  }
  for (const edge of edges) assert.ok(byId.get(edge.from).y < byId.get(edge.to).y);
}

for (const id of games) {
  test(`${id} boards vary by seed, replay exactly and have one valid next move on each turn`, () => {
    for (const hard of [false, true]) {
      const boards = new Set();
      for (const seed of seeds) {
        const game = treeGame(id, seed, hard);
        const replay = treeGame(id, seed, hard);
        let state = game.initial;
        const first = game.view(state);
        boards.add(first.tasks.join("/"));
        assert.deepEqual(replay.view(replay.initial), first);
        checkBoard(first);
        let turns = 0;
        while (true) {
          const snapshot = JSON.parse(JSON.stringify(state));
          const board = game.view(state);
          assert.ok(board.prompt && board.detail);
          assert.equal(board.complete, board.index === board.tasks.length);
          assert.deepEqual(board.tasks, first.tasks);
          if (board.complete) {
            assert.ok(board.summary);
            assert.ok(game.move(state, board.nodes[0].id).error);
            break;
          }
          assert.ok(++turns < 30);
          assert.ok(board.hint);
          assert.equal(board.nodes.filter(node => node.active).length, 1);
          assert.ok(board.nodes.some(node => node.id === board.answer));
          for (const key of [...board.nodes.map(n => n.id), null, "bad"]) {
            if (key === board.answer) continue;
            const result = game.move(state, key);
            assert.ok(result.error && !result.state);
          }
          const action = game.move(state, board.answer);
          assert.ok(action.state && action.message);
          assert.deepEqual(state, snapshot);
          assert.deepEqual(action, replay.move(snapshot, board.answer));
          assert.ok([board.index, board.index + 1].includes(action.state.index));
          state = action.state;
        }
      }
      assert.ok(boards.size >= 10);
    }
  });
}

test("BST decisions compare the current key and insertion preserves every ancestor bound", () => {
  for (const hard of [false, true]) for (const seed of seeds) {
    const { initial, view, move } = treeGame("bst", seed, hard);
    let state = initial;
    const tasks = view(initial).tasks.map(Number);
    while (state.index < tasks.length) {
      const { cursor, values, index } = state;
      const i = 2 * cursor + (tasks[index] < values[cursor] ? 1 : 2);
      state = move(state, "b" + i).state;
      if (values[i] == null) {
        assert.equal(state.values[i], tasks[index]);
        assert.equal(state.index, index + 1);
        assert.equal(state.cursor, 0);
      } else {
        assert.equal(state.cursor, i);
        assert.deepEqual(state.values, values);
      }
    }
    const ordered = [];
    function visit(i) {
      if (state.values[i] == null) return;
      visit(2 * i + 1);
      ordered.push(state.values[i]);
      visit(2 * i + 2);
    }
    visit(0);
    const all = initial.values.filter(Number.isInteger).concat(tasks);
    assert.deepEqual(ordered, all.sort((a, b) => a - b));
    assert.equal(new Set(ordered).size, ordered.length);
  }
});

test("min-heap extraction moves the final key to the root and sifts through the smaller child", () => {
  for (const hard of [false, true]) for (const seed of seeds) {
    const { initial, view, move } = treeGame("heap", seed, hard);
    let state = initial;
    const tasks = view(initial).tasks.map(Number);
    for (const key of tasks) {
      const values = state.values.slice();
      assert.equal(Math.min(...values), key);
      assert.equal(values[0], key);
      values[0] = values.pop();
      state = move(state, "h0").state;
      assert.deepEqual(state.values, values);
      for (let i = 0; ; ) {
        const a = 2 * i + 1;
        const smaller = values[a + 1] < values[a] ? a + 1 : a;
        if (values[smaller] == null || values[i] < values[smaller]) break;
        assert.equal(state.cursor, i);
        [values[i], values[smaller]] = [values[smaller], values[i]];
        state = move(state, "h" + smaller).state;
        assert.deepEqual(state.values, values);
        i = smaller;
      }
      assert.equal(state.cursor, null);
      assert.ok(values.every((v, i) => !i || v > values[Math.floor((i - 1) / 2)]));
    }
    assert.ok(view(state).complete);
  }
});

test("trie word endings persist when a longer word reuses the same prefix", () => {
  for (const seed of seeds) {
    const { initial, view, move } = treeGame("trie", seed, true);
    const { tasks } = view(initial);
    assert.ok(tasks[2].startsWith(tasks[0]) && tasks[2].length > tasks[0].length);
    let state = initial;
    for (const [index, word] of tasks.entries()) {
      const path = "t" + word;
      for (let i = 1; i <= word.length; i++) {
        state = move(state, path.slice(0, i + 1)).state;
        assert.equal(state.index, index);
        assert.equal(state.prefix, word.slice(0, i));
      }
      state = move(state, path).state;
      assert.equal(state.index, index + 1);
      assert.equal(state.prefix, "");
      const completed = view(state).nodes.filter(n => n.done).map(n => n.id.slice(1));
      assert.deepEqual(completed.sort(), tasks.slice(0, index + 1).sort());
    }
    assert.ok(view(state).complete);
  }
});
