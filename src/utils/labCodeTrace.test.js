import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { traceProgram, readCodeTrace } from "./labCodeTrace.js";

// Only fixed test fixtures run in Node. Student programs run in CodeMatrix.
async function replay(source) {
  const code = traceProgram(source, "javascript");
  let stdout = "";
  const context = { console: { log(value) { stdout += value + "\n"; } } };
  await vm.runInNewContext("(async function(){'use strict';\n" + code + "\n})()", context, { timeout: 5000 });
  return readCodeTrace({ status: "success", stdout }, "javascript");
}

test("the visualizer plays back actual array mutations and loop conditions on their original lines", async () => {
  const result = await replay([
    "const values = [8, 2, 5];",
    "for (let i = 0; i < values.length - 1; i++) {",
    "  if (values[i] > values[i + 1]) {",
    "    [values[i], values[i+1]] = [values[i+1], values[i]];",
    "  }",
    "}",
    "console.log(values.join(' '));",
  ].join("\n"));
  assert.equal(result.error, "");
  assert.equal(result.truncated, false);
  assert.deepEqual(result.frames.map(f => f.line), [1, 2, 3, 4, 2, 3, 4, 2, 7]);
  assert.deepEqual(result.frames[0].variables.values, [8, 2, 5]);
  assert.deepEqual(result.frames[3].variables, { values: [2, 8, 5], i: 0 });
  assert.deepEqual(result.frames.at(-1).variables, { values: [2, 5, 8] });
  assert.equal(result.frames.at(-2).output, "");
  assert.equal(result.frames.at(-1).output, "2 5 8\n");
});

test("calls keep their own parameters, recursion, return values and cumulative logs", async () => {
  const result = await replay([
    "const history = [];",
    "function factorial(n) {",
    "  history.push(n);",
    "  if (n < 2) return 1;",
    "  return n * factorial(n-1);",
    "}",
    "console.log('start');",
    "const product = factorial(4);",
    "console.log(product);",
  ].join("\n"));
  const calls = result.frames.filter(f => f.scope === "factorial" && f.line === 3);
  assert.deepEqual(calls.map(f => f.variables.n), [4, 3, 2, 1]);
  assert.equal(calls.at(-1).output, "start\n");
  assert.deepEqual(result.frames.at(-1).variables, { history: [4, 3, 2, 1], product: 24 });
  assert.equal(result.output, "start\n24\n");
});

test("instrumentation handles destructuring, shadowing, await, single-line bodies, and expressions", async () => {
  const result = await replay([
    "const source = [{x: 3}, {x: 1}, {x: 4}];",
    "const x = -1, seen = [];",
    "for (const {x} of source) if (x > 1) seen.push(x); else continue;",
    "const twice = async n => n * 2;",
    "const answer = await twice(seen.reduce((s, n) => s + n, 0));",
    "console.log(answer);",
  ].join("\n"));
  assert.equal(result.output, "14\n");
  assert.equal(result.frames.at(-1).variables.x, -1);
  assert.deepEqual(result.frames.at(-1).variables.source, [{ x: 3 }, { x: 1 }, { x: 4 }]);
  assert.ok(result.frames.some(f => f.scope === "twice" && f.variables.n === 7));
  assert.ok(result.frames.some(f => f.variables.x === 1));
});

test("student variables named after built-ins do not change the recorder", async () => {
  const result = await replay([
    "const Array = [1, 2], Number = 7;",
    "const JSON = 10, String = 1, Object = 5;",
    "Array.push(Number);",
    "console.log(Array.join(','));",
  ].join("\n"));
  assert.deepEqual(result.frames.at(-1).variables.Array, [1, 2, 7]);
  assert.equal(result.output, "1,2,7\n");
});

test("recording keeps snapshots bounded and does not invoke object getters", async () => {
  const result = await replay([
    "let reads = 0;",
    "const data = { get amount() { reads++; return 4; } };",
    "data.self = data;",
    "const values = Array.from({length:1000}).fill(42);",
    "console.log(reads);",
  ].join("\n"));
  const last = result.frames.at(-1).variables;
  assert.equal(result.output, "0\n");
  assert.equal(last.values.length, 24);
  assert.equal(last.data.amount, "[Getter]");
  assert.equal(last.data.self.self, "…");
});

test("long loops cap intermediate frames, finish running and keep the final state", async () => {
  const result = await replay("let total = 0;\nfor (let i=0; i<300; i++) total += i;\nconsole.log(total);");
  assert.equal(result.truncated, true);
  assert.equal(result.frames.length, 200);
  assert.equal(result.frames.at(-1).variables.total, 44850);
  assert.equal(result.frames.at(-1).output, "44850\n");
});

test("Python uses sandbox tracing, and runtime errors are mapped back to the original file", () => {
  const program = traceProgram("numbers = [1, 2]\nprint(numbers[3])", "python");
  assert.match(program, /sys\.settrace\(trace\)/);
  const line = program.split("\n").length;
  const result = readCodeTrace({
    status: "error", stdout: "first\n\x1eLAB3D:[1,\"main\",{\"numbers\":[1,2]}]\n",
    stderr: 'PythonError: Traceback\nFile "<code-matrix>", line ' + line + ', in <module>\nIndexError: out of range\n    at new_error (worker)',
  }, "python");
  assert.match(result.error, /^Line 2.*\nIndexError: out of range$/);
  assert.equal(result.frames[0].output, "first\n");
  assert.deepEqual(result.frames[0].variables.numbers, [1, 2]);
});

test("invalid records are isolated, output survives truncation and errors remain visible", () => {
  const result = readCodeTrace({
    status: "error", stderr: "TypeError: invalid\n    at eval (<anonymous>:7:43)",
    stdout: "ab\x1eLAB3D:[4,\"go\",{\"__proto__\":{},\"ok\":2}]\ncd\x1eLAB3D:[]\n\x1eLAB3D:null\n\x1eLAB3D:unfinished",
  }, "javascript");
  assert.equal(result.error, "Line 3 · TypeError: invalid");
  assert.equal(result.output, "abcd");
  assert.equal(result.truncated, true);
  assert.deepEqual(result.frames[0].variables, { ok: 2 });
  assert.equal(result.frames.length, 1);
  assert.throws(() => traceProgram("const a = ;", "javascript"), SyntaxError);
  assert.throws(() => traceProgram("", "python"), /Add some code/);
});
