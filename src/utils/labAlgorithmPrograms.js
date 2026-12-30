import { algorithms } from "./labAlgorithms.js";

// Keep existing example IDs so saved Bubble, Binary and SJF drafts still load.
const originals = { sorting: "bubble", search: "binary", cpu: "sjf" };
export const exampleIds = Object.fromEntries(Object.entries(algorithms).flatMap(([topic, methods]) =>
  Object.keys(methods).map(method => [method === originals[topic] ? topic : method, { topic, method }])));

export function visualSample(topic, method) {
  return method && method !== originals[topic] ? method : topic;
}

function example(id, focus, experiment, python, javascript) {
  const { topic, method } = exampleIds[id];
  const { label, rule } = algorithms[topic][method];
  return { title: label, focus, lesson: rule, experiment, python, javascript };
}

const sortInput = "[26, 9, 34, 14, 22, 6]";
const sorting = (id, experiment, py, js) => example(id, "bars", experiment,
  "bars = " + sortInput + "\n" + py + "\nprint(bars)",
  "const bars = " + sortInput + ";\n" + js + "\nconsole.log(bars);");

export const sortingPrograms = {
  selection: sorting("selection", "Reverse the comparison to put the largest bar first.",
`for i in range(len(bars) - 1):
    smallest = i
    for j in range(i + 1, len(bars)):
        if bars[j] < bars[smallest]:
            smallest = j
    bars[i], bars[smallest] = bars[smallest], bars[i]`,
`for (let i = 0; i < bars.length - 1; i++) {
  let smallest = i;
  for (let j = i + 1; j < bars.length; j++) {
    if (bars[j] < bars[smallest]) smallest = j;
  }
  [bars[i], bars[smallest]] = [bars[smallest], bars[i]];
}`),
  insertion: sorting("insertion", "Try an already sorted list. How many shifts happen?",
`for i in range(1, len(bars)):
    key = bars[i]
    j = i
    while j > 0 and bars[j - 1] > key:
        bars[j] = bars[j - 1]
        j -= 1
    bars[j] = key`,
`for (let i = 1; i < bars.length; i++) {
  const key = bars[i];
  let j = i;
  while (j > 0 && bars[j - 1] > key) {
    bars[j] = bars[j - 1];
    j--;
  }
  bars[j] = key;
}`),
  merge: sorting("merge", "Add one more bar. Watch the last unpaired run join the next pass.",
`width = 1
while width < len(bars):
    for low in range(0, len(bars) - width, 2 * width):
        mid = low + width
        high = min(mid + width, len(bars))
        left = bars[low:mid]
        right = bars[mid:high]
        i = j = 0
        for k in range(low, high):
            if j == len(right) or (i < len(left) and left[i] <= right[j]):
                bars[k] = left[i]
                i += 1
            else:
                bars[k] = right[j]
                j += 1
    width *= 2`,
`for (let width = 1; width < bars.length; width *= 2) {
  for (let low = 0; low + width < bars.length; low += 2 * width) {
    const mid = low + width;
    const high = Math.min(mid + width, bars.length);
    const left = bars.slice(low, mid);
    const right = bars.slice(mid, high);
    let i = 0, j = 0;
    for (let k = low; k < high; k++) {
      if (j === right.length || (i < left.length && left[i] <= right[j])) {
        bars[k] = left[i++];
      } else {
        bars[k] = right[j++];
      }
    }
  }
}`),
  quick: sorting("quick", "Try sorted input. How balanced are the partitions?",
`def quick(low, high):
    if low >= high:
        return
    pivot = bars[high]
    i = low
    for j in range(low, high):
        if bars[j] < pivot:
            bars[i], bars[j] = bars[j], bars[i]
            i += 1
    bars[i], bars[high] = bars[high], bars[i]
    quick(low, i - 1)
    quick(i + 1, high)

quick(0, len(bars) - 1)`,
`function quick(low, high) {
  if (low >= high) return;
  const pivot = bars[high];
  let i = low;
  for (let j = low; j < high; j++) {
    if (bars[j] < pivot) {
      [bars[i], bars[j]] = [bars[j], bars[i]];
      i++;
    }
  }
  [bars[i], bars[high]] = [bars[high], bars[i]];
  quick(low, i - 1);
  quick(i + 1, high);
}
quick(0, bars.length - 1);`),
};

export const linearProgram = example("linear", "values", "Try a missing value, then try a repeated one.",
`values = [18, 7, 43, 5, 12, 9]
target = 12
found = -1
for i in range(len(values)):
    if values[i] == target:
        found = i
        break
print(found)`,
`const values = [18, 7, 43, 5, 12, 9];
const target = 12;
let found = -1;
for (let i = 0; i < values.length; i++) {
  if (values[i] === target) {
    found = i;
    break;
  }
}
console.log(found);`);

// Dispatch rules share one set of arrivals and CPU bursts. With equal
// ranks the ordered list preserves arrival order and then job ID.
function scheduling(id, rank, extra = "") {
  const preempt = ["srtf","edf"].includes(id);
  const pythonTime = preempt ? "min([remaining[job]] + [t - clock for t in arrival if t > clock])" : "remaining[job]";
  const jsTime = preempt ? "Math.min(remaining[job], ...arrival.filter(t => t > clock).map(t => t - clock))" : "remaining[job]";
  const py = `remaining = [5, 3, 1, 4]
arrival = [0, 0, 1, 3]
${extra ? extra + "\n" : ""}clock = 0
while any(remaining):
    ready = [i for i, v in enumerate(remaining) if v and arrival[i] <= clock]
    if not ready:
        clock += 1
        continue
    job = min(ready, key=lambda i: (${rank}, arrival[i], i))
    duration = ${pythonTime}
    remaining[job] -= duration
    clock += duration
    print("J", job + 1, clock)`;
  const js = `const remaining = [5, 3, 1, 4];
const arrival = [0, 0, 1, 3];
${extra ? "const " + extra + ";\n" : ""}let clock = 0;
while (remaining.some(v => v > 0)) {
  const ready = remaining.map((v, i) => i)
    .filter(i => remaining[i] && arrival[i] <= clock);
  if (!ready.length) {
    clock++;
    continue;
  }
  const rank = i => ${rank};
  ready.sort((a, b) => rank(a) - rank(b) || arrival[a] - arrival[b] || a - b);
  const job = ready[0];
  const duration = ${jsTime};
  remaining[job] -= duration;
  clock += duration;
  console.log("J", job + 1, clock);
}`;
  return example(id, "remaining", "Change an arrival time and compare the dispatch order.", py, js);
}
export const cpuPrograms = {
  fcfs: scheduling("fcfs", "arrival[i]"),
  priority: scheduling("priority", "priority[i]", "priority = [3, 2, 4, 1]"),
  srtf: scheduling("srtf", "remaining[i]"),
  edf: scheduling("edf", "deadline[i]", "deadline = [12, 6, 3, 10]"),
  hrrn: scheduling("hrrn", "-(1 + (clock - arrival[i]) / remaining[i])"),
  rr: example("rr", "remaining", "Change the time slice. Compare how often each job runs.",
`remaining = [5, 3, 1, 4]
quantum = 2
# All jobs arrive at time zero
ready = list(range(len(remaining)))
clock = 0
while ready:
    job = ready.pop(0)
    duration = min(quantum, remaining[job])
    remaining[job] -= duration
    clock += duration
    if remaining[job]:
        ready.append(job)
    print("J", job + 1, clock)`,
`const remaining = [5, 3, 1, 4];
const quantum = 2;
// All jobs arrive at time zero
const ready = remaining.map((value, i) => i);
let clock = 0;
while (ready.length) {
  const job = ready.shift();
  const duration = Math.min(quantum, remaining[job]);
  remaining[job] -= duration;
  clock += duration;
  if (remaining[job]) ready.push(job);
  console.log("J", job + 1, clock);
}`),
};
