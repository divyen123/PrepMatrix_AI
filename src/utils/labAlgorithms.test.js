import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { algorithmStatus, algorithms, algorithmTrial, searchSteps, tiers } from "./labAlgorithms.js";
import { cpuAlgorithms } from "./labCpuTraces.js";
import { awardLab, labStats, mergeLabProgress } from "./labProgress.js";
import { exampleIds, visualSample } from "./labAlgorithmPrograms.js";
import { visualExamples } from "./labVisualExamples.js";
import { readCodeTrace, traceProgram } from "./labCodeTrace.js";

test("every algorithm level has deterministic, actionable steps and a terminal board", () => {
  for (const [subject, methods] of Object.entries(algorithms)) {
    for (const key of Object.keys(methods)) {
      for (const tier of tiers.keys()) {
        const trial = algorithmTrial(subject, key, tier, { seed: 20511 });
        assert.deepEqual(algorithmTrial(subject, key, tier, { seed: 20511 }), trial);
        assert.ok(trial.frames.length > 1);
        for (const step of trial.frames.slice(0,-1)) {
          assert.ok(step.title && step.prompt && step.why);
          assert.equal(step.choices.filter(c => c.id === step.action).length, 1);
          assert.equal(new Set(step.ids).size, step.values.length);
          for (const choice of step.choices.filter(c => c.id.startsWith("item:"))) {
            const index = Number(choice.id.slice(5));
            assert.ok(step.values[index] != null && !step.dim.includes(index));
          }
        }
        assert.equal(trial.frames.at(-1).action, undefined);
      }
    }
  }
});

test("sorting traces keep each bar's identity and teach the indicated method", () => {
  for (let seed = 0; seed < 25; seed++) {
    for (const method in algorithms.sorting) {
      const { frames } = algorithmTrial("sorting", method, seed % 3, { seed });
      const input = frames[0].values;
      const target = input.slice().sort((a,b) => a - b);
      assert.deepEqual(frames.at(-1).values, target);
      for (const step of frames.slice(0,-1)) {
        assert.deepEqual(step.ids.map(id => input[Number(id)]),step.values);
        assert.ok(step.sorted.every(i => step.values[i] === target[i]));
        const answer = Number(step.action.slice(5));
        const candidates = step.active.map(i => step.values[i]);
        if (method === "bubble") {
          assert.equal(step.active[0] + 1,step.active[1]);
          assert.equal(step.values[answer],Math.max(...candidates));
        } else if (method === "merge") {
          assert.equal(step.runs.length,2);
          for (const [a,b] of step.runs) {
            const run = step.values.slice(a,b+1);
            assert.deepEqual(run,run.slice().sort((x,y) => x-y));
          }
          assert.equal(step.values[answer],Math.min(...candidates));
        } else if (method === "selection") {
          assert.equal(step.values[answer],Math.min(...candidates));
        } else if (method === "insertion") {
          assert.equal(answer,candidates.filter(v => v < candidates.at(-1)).length);
        } else if (step.title.startsWith("Place")) {
          const [a,b] = step.runs[0];
          assert.equal(answer,a+candidates.filter(v => v < step.values[b]).length);
        } else assert.equal(step.values[answer],Math.min(...candidates));
      }
    }
  }
});

test("linear stops on the first match, binary halves the range, and both handle absent targets", () => {
  for (const binary of [false,true]) {
    const values = binary ? [2,4,7,9,12,19] : [7,19,2,7,9,4];
    for (const target of [2,7,19,0,11,100]) {
      const frames = searchSteps(values,target,binary);
      const end = frames.at(-1);
      const i = values.indexOf(target);
      assert.equal(end.match, i < 0 ? null : i);
      const probes = frames.filter(step => step.probe != null);
      assert.deepEqual(end.results,probes.map(f => f.probe));
      probes.forEach((s,index) => assert.equal(s.probe, binary ? Math.floor((s.low + s.high)/2) : index));
      if (!binary && i === -1) assert.equal(probes.length,values.length);
    }
  }
  const a = algorithmTrial("search","binary",1).frames;
  const b = algorithmTrial("search","linear",1).frames;
  assert.equal(a[0].target,b[0].target);
  assert.deepEqual(a[0].values, b[0].values.slice().sort((x,y) => x-y));
  assert.equal(b.at(-1).match,null);
});

const jobs = [
  { id: 1, release: 0, burst: 8, priority: 1, deadline: 14 },
  { id: 2, release: 0, burst: 4, priority: 2, deadline: 8 },
  { id: 3, release: 2, burst: 1, priority: 3, deadline: 4 },
];
test("CPU policies use arrivals, ties, preemption and the round-robin boundary rule", () => {
  const order = {
    fcfs: [1,2,3], sjf: [2,3,1], priority: [1,2,3], hrrn: [1,3,2],
    srtf: [2,3,2,1], edf: [2,3,2,1], rr: [1,2,3,1,2,1,1],
  };
  for (const [id, policy] of Object.entries(cpuAlgorithms)) {
    const frames = policy.build(jobs,2);
    const { timeline,clock,wait } = frames.at(-1);
    assert.deepEqual(timeline.map(slice => slice.id),order[id]);
    assert.equal(clock,13);
    let totalWait = 0;
    for (const job of jobs) {
      const slices = timeline.filter(slice => slice.id === job.id);
      assert.equal(slices.reduce((t,s) => t+s.end-s.start,0),job.burst);
      totalWait += slices.at(-1).end - job.burst - job.release;
    }
    assert.equal(wait,totalWait);
    assert.equal(frames[0].jobs[1].remaining,8);
  }
  const idle = cpuAlgorithms.fcfs.build([{ ...jobs[0],release:3 }]).at(-1);
  assert.deepEqual(idle.timeline[0],{id:0,start:0,end:3});
  assert.equal(idle.wait,0);
  assert.throws(() => cpuAlgorithms.rr.build(jobs,0),RangeError);
});

test("algorithm rewards are isolated, ordered and preserved across profile sync", () => {
  const calendar = { day: 21000 };
  const award = (p, variant, algorithm = "merge") => awardLab(p,
    { id:"sorting", mode:"challenge", algorithm, stars:3, daily:true, variant },calendar);
  const empty = mergeLabProgress();
  assert.equal(award(empty,2),empty);
  assert.equal(award(empty,0,"fcfs"),empty);
  const first = award(empty,0);
  assert.equal(labStats(first,calendar.day).xp,25);
  const cleared = award(award(award(first,1),2),2);
  const loaded = mergeLabProgress(cleared,first);
  assert.deepEqual(loaded,cleared);
  assert.equal(labStats(loaded,calendar.day).xp,90);
  assert.equal(algorithmStatus(loaded.records,"sorting","challenge","merge").completed,3);
  assert.equal(algorithmStatus(loaded.records,"sorting","challenge","quick").unlocked,1);
  assert.equal(loaded.records["sorting.challenge"],undefined);
  assert.equal(mergeLabProgress({ records: { "sorting.challenge.merge.3":3 } }).records["sorting.challenge.merge.3"],undefined);
});

test("every selection maps to a runnable Visualizer sample with a complete 3D trace", async () => {
  for (const [name,{topic,method}] of Object.entries(exampleIds)) {
    assert.equal(visualSample(topic,method),name);
    const sample = visualExamples[name];
    assert.ok(sample.python && sample.javascript);
    let stdout = "";
    const source = traceProgram(sample.javascript,"javascript");
    await vm.runInNewContext("(async function(){'use strict';\n"+source+"\n})()",
      { console:{ log(value) { stdout += value + "\n"; } } }, { timeout:3000 });
    const trace = readCodeTrace({status:"success",stdout},"javascript");
    assert.equal(trace.error,"");
    assert.equal(trace.truncated,false,name);
    const last = trace.frames.at(-1).variables[sample.focus];
    if (topic === "sorting") assert.deepEqual(last,[6,9,14,22,26,34]);
    if (topic === "cpu") assert.ok(last.every(n => n === 0));
    if (name === "linear") assert.equal(trace.output.trim(),"4");
  }
});
