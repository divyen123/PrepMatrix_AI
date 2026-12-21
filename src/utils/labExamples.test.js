import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { LABS, buildTrace } from "./placementLab.js";
import { javascriptExample } from "./labExamples.js";
import { normalizeCodeMatrixLaunch } from "./codeMatrixLaunch.js";

function compare(id, data, op, input) {
  const trace = buildTrace(id, data, op, input);
  const { code, lines } = javascriptExample(id, op, data, input);
  const launch = normalizeCodeMatrixLaunch({ source: "lab", title: id, task: op, language: "javascript", code: code.join("\n") });
  assert.equal(launch.code, code.join("\n"));
  for (const frame of trace.frames) {
    assert.ok(code[lines[frame.stage]-1], op + " must highlight " + frame.stage);
  }
  const output = [];
  const evaluate = () => runInNewContext(launch.code, { console: { log: v => output.push(v) } }, {timeout:1000});
  const last = trace.frames.at(-1);
  if (["Full","Empty","Invalid index"].includes(last.result) && op !== "traverse") {
    assert.throws(evaluate, {message:last.result});
  } else {
    evaluate();
    if (op === "traverse") assert.deepEqual(output, data);
    else if (Array.isArray(output[0])) assert.deepEqual([...output[0]],last.values);
    else assert.equal(String(output[0]),last.result);
  }
}

test("CodeMatrix can execute JavaScript for every animated operation and match its highlighted stages", () => {
  for (const [id, lab] of Object.entries(LABS)) {
    for (const op of lab.operations) {
      compare(id, lab.initial, op.id, {value:"71", index:"2"});
      compare(id, [3,1,3], op.id, {value:"2",index:"0"});
    }
  }
});
test("lab snippets preserve singleton, head, tail and out-of-range behavior", () => {
  compare("linked", [3], "remove");
  compare("linked", [], "insert");
  compare("linked", [4,8], "insert", {index:2});
  compare("linked", [4,8], "remove", {index:2});
  compare("linked", [], "traverse");
  compare("stack", [], "peek");
  compare("queue", [], "front");
  compare("queue", [1,2,3,4,5,6], "enqueue");
  compare("linked", [1,2,3,4,5,6], "insert");
  assert.equal(normalizeCodeMatrixLaunch({source:"lab",title:"Stack",task:"Peek",language:"python",code:" "}),null);
});
