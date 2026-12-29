import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { games } from "./arcadeRounds.js";
import { arcadeProgram } from "./arcadePrograms.js";
import { readCodeTrace, traceProgram } from "./labCodeTrace.js";

// Execute only the fixed, locally generated curriculum. The app itself runs
// both languages inside the CodeMatrix worker.
for (const [id, info] of Object.entries(games)) {
  test(id + " solution code reproduces the board on both difficulties, including shuffled boards", () => {
    for (const level of ["standard", "advanced"]) {
      for (const seed of [0, 1, 7, 41]) {
        const engine = info.play(id, seed, level === "advanced");
        const example = arcadeProgram(id, info.name, level, seed, engine.inputs);
        assert.ok(example.python && example.javascript && example.lesson && example.experiment);
        const code = traceProgram(example.javascript, "javascript");
        let stdout = "";
        vm.runInNewContext(code, { console: { log(value) { stdout += value + "\n"; } } }, { timeout: 3000 });
        const trace = readCodeTrace({ status: "success", stdout }, "javascript");
        assert.equal(trace.truncated, false, example.key);
        const last = trace.frames.at(-1).variables;
        let state = engine.initial;
        while (!engine.view(state).complete) {
          state = engine.move(state, engine.view(state).answer).state;
        }
        switch (id) {
          case "bst":
            assert.deepEqual(last.tree, state.values);
            assert.deepEqual(trace.output.trim().split("\n").map(Number), state.placed);
            break;
          case "hash":
            assert.deepEqual(last.slots, state.slots);
            break;
          case "heap":
            assert.deepEqual(last.heap, state.values);
            assert.deepEqual(trace.output.trim().split("\n"), engine.view(state).tasks);
            break;
          case "bfs":
            assert.deepEqual(last.order, state.visited);
            break;
          case "trie": {
            const prefixes = new Set();
            for (const word of engine.inputs.words) {
              for (let i = 1; i <= word.length; i++) prefixes.add(word.slice(0,i));
            }
            assert.deepEqual(last.prefixes, [...prefixes]);
            assert.deepEqual(trace.output.trim().split("\n"), engine.inputs.words);
            break;
          }
          case "union":
            assert.deepEqual(last.parent, state.parent);
        }
      }
    }
  });
}
