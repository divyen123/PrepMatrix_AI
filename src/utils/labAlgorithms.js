import { sortAlgorithms } from "./labSortTraces.js";
import { cpuAlgorithms, generateJobs } from "./labCpuTraces.js";

const searchAlgorithms = {
  binary: { label: "Binary search", complexity: "O(log n)",
    rule: "Check the lower middle of a sorted range. Keep only the half that could match." },
  linear: { label: "Linear search", complexity: "O(n)",
    rule: "Check one record at a time from the left. Stop at the first match." },
};
export const algorithms = { sorting: sortAlgorithms, search: searchAlgorithms, cpu: cpuAlgorithms };
export const defaults = { sorting: "merge", search: "binary", cpu: "sjf" };
export const tiers = [
  { label: "Starter", hearts: 4, play: 10, challenge: 15, sorting: 5, search: 8, cpu: 4, quantum: 4 },
  { label: "Advanced", hearts: 3, play: 15, challenge: 25, sorting: 8, search: 12, cpu: 6, quantum: 3 },
  { label: "Expert", hearts: 2, play: 20, challenge: 40, sorting: 11, search: 18, cpu: 9, quantum: 2 },
];

export function algorithmKey(id, mode, algorithm, tier) {
  return [id, mode, algorithm, tier + 1].join(".");
}

export function algorithmStatus(records, id, mode, algorithm) {
  const stars = tiers.map((_, i) => records[algorithmKey(id, mode, algorithm, i)] || 0);
  const next = stars.indexOf(0);
  return { stars, next, completed: stars.filter(Boolean).length,
    unlocked: mode === "challenge" && next !== -1 ? next + 1 : stars.length };
}

// A probe and the decision it enables are separate. No future probe is
// marked on the board until the learner has chosen its index.
export function searchSteps(values, target, binary) {
  const steps = [], results = [];
  const indices = values.map((_, i) => i);
  let low = 0, high = values.length - 1, match = null;
  const keep = (id, label) => ({ id, label });
  while (low <= high) {
    const i = binary ? Math.floor((low + high) / 2) : low;
    const value = values[i];
    const available = indices.slice(low, high + 1);
    const window = { values, low, high, target, results: results.slice(), sorted: [],
      dim: indices.filter(j => j < low || j > high) };
    steps.push({ ...window, probe: null, active: [],
      title: binary ? "Find the midpoint" : "Scan from the left",
      prompt: binary ? "Probe the lower midpoint." : "Pick the next unchecked record.",
      why: binary ? "Round (" + low + " + " + high + ") / 2 down to " + i + "." :
        "Index " + i + " is the first unchecked record.",
      choices: available.map(j => keep("item:" + j, "[" + j + "]")), action: "item:" + i });
    results.push(i);
    const equal = value === target;
    const last = low === high;
    const choices = last ? [keep("found", "Match"), keep("absent", "Absent")] :
      binary ? [keep("left", "Keep left"), keep("found", "Match"), keep("right", "Keep right")] :
        [keep("next", "Continue"), keep("found", "Match")];
    const action = equal ? "found" : last ? "absent" : !binary ? "next" : value < target ? "right" : "left";
    steps.push({ ...window, results: results.slice(), active: [i], probe: i, title: "Compare [" + i + "]",
      prompt: "Compare " + value + " with " + target + ". What next?", action, choices,
      why: equal ? "Match at index " + i + "." : last ? "No records left. The target is absent." :
        !binary ? value + " doesn’t match. Move one slot right." :
          value + (value < target ? " < " : " > ") + target + ". Keep the " + action + " half." });
    if (equal) { match = i; break; }
    if (!binary || value < target) low = i + 1;
    else high = i - 1;
  }
  steps.push({ title: match == null ? "Target absent" : "Found at [" + match + "]",
    values, target, low, high, match, results, probe: null, active: [],
    sorted: match == null ? [] : [match], dim: indices.filter(i => i !== match) });
  return steps;
}

// Ask for the execution length as well as the dispatch on timed policies.
function timedDecisions(steps) {
  return steps.flatMap((step, i) => {
    if (!step.action) return [step];
    const slice = steps[i + 1].timeline[step.timeline.length];
    const length = slice.end - slice.start;
    const remaining = step.jobs[slice.id].remaining;
    const options = [...new Set([1, length, length + 1, Math.max(2, remaining), step.quantum ?? 3])].sort((a, b) => a - b);
    const title = "Run J" + slice.id + (step.quantum ? " · Slice " + step.quantum + " ms" : "");
    return [step, { ...step, dispatch: slice.id, title, active: [step.values.indexOf(slice.id)],
      prompt: "How long can J" + slice.id + " run before the CPU checks again?",
      action: "time:" + length, choices: options.map(n => ({ id: "time:" + n, label: n + " ms" })),
      why: length === remaining ? "J" + slice.id + " finishes after " + length + " ms." :
        step.quantum ? "J" + slice.id + " rejoins the queue with " + (remaining-length) + " ms left." :
          "A job arrives at " + slice.end + " ms. Recheck the ready jobs." }];
  });
}

export function algorithmTrial(id, algorithm, tier, { seed = 0, target, quantum } = {}) {
  const level = tiers[tier], method = algorithms[id][algorithm];
  const size = level[id];
  // Keep inputs identical when switching policies to compare their effects.
  let n = (seed * 1009 + size * 53 + 47) >>> 0;
  function random(limit) {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return Math.floor(n * limit / 4294967296);
  }
  let steps;
  if (id === "cpu") {
    const jobs = generateJobs(size, random);
    steps = method.build(jobs, quantum ?? level.quantum);
    if (["rr", "srtf", "edf"].includes(algorithm)) steps = timedDecisions(steps);
  } else {
    const pool = Array.from({ length: 80 }, (_, i) => i + 10);
    const values = Array.from({ length: size }, () => pool.splice(random(pool.length), 1)[0]);
    const ascending = (a, b) => a - b;
    if (id === "sorting") {
      if (values.every((v,i) => !i || v > values[i-1])) values.reverse();
      steps = method.build(values);
    } else {
      const sorted = values.slice().sort(ascending);
      // Advanced boards include unsuccessful searches. Other boards put the
      // target deep enough into both search orders to exercise more than one probe.
      const candidates = values.slice(Math.floor(size / 2)).filter(value => {
        const mid = Math.floor((size - 1) / 2);
        const i = sorted.indexOf(value);
        return i !== mid && (tier !== 2 || (i !== Math.floor((mid - 1) / 2) && i !== Math.floor((mid + size) / 2)));
      });
      const key = target ?? (tier === 1 ? pool.find(x => x > sorted[0] && x < sorted.at(-1)) : null)
        ?? candidates[random(candidates.length)];
      steps = searchSteps(algorithm === "binary" ? sorted : values, key, algorithm === "binary");
    }
  }
  return { size, method, frames: steps.map(step => ({
    algorithm, ids: step.values.map(String), output: [], ...step,
  })) };
}
