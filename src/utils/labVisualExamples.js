import { sortingPrograms, cpuPrograms, linearProgram } from "./labAlgorithmPrograms.js";

// These are editable programs, executed inside the same worker as student code.
// A separate edit buffer is kept for every topic, sample and language.
export const visualExamples = {
  stack: {
    title: "Stack operations", focus: "stack",
    lesson: "Watch the top value leave first. Each pop removes the newest item.",
    experiment: "Push 35, then pop twice. Which value is now on top?",
    python: `stack = [16, 7, 28, 12, 22]
stack.append(9)
print(stack.pop())
stack.append(31)
print(stack.pop())
print(stack)`,
    javascript: `const stack = [16, 7, 28, 12, 22];
stack.push(9);
console.log(stack.pop());
stack.push(31);
console.log(stack.pop());
console.log(stack);`,
  },
  queue: {
    title: "Circular queue", focus: "queue",
    lesson: "Follow the first job as it moves to the back of the queue.",
    experiment: "Rotate until job 14 is at the front. Print each job you move.",
    python: `queue = [18, 32, 9, 27, 14, 22]
for turn in range(3):
    job = queue.pop(0)
    queue.append(job)
    print(job)
print(queue)`,
    javascript: `const queue = [18, 32, 9, 27, 14, 22];
for (let turn = 0; turn < 3; turn++) {
  const job = queue.shift();
  queue.push(job);
  console.log(job);
}
console.log(queue);`,
  },
  linked: {
    title: "Follow next pointers", focus: "values",
    lesson: "Each index points to the next node. Select path to watch the traversal grow.",
    experiment: "Reverse the links and change the start so every node is visited once.",
    python: `values = [12, 24, 9, 32, 18]
links = [2, 3, 4, -1, 1]
path = []
node = 0
while node != -1:
    path.append(values[node])
    node = links[node]
print(path)`,
    javascript: `const values = [12, 24, 9, 32, 18];
const links = [2, 3, 4, -1, 1];
const path = [];
let node = 0;
while (node !== -1) {
  path.push(values[node]);
  node = links[node];
}
console.log(path);`,
  },
  sorting: {
    title: "Bubble sort", focus: "bars",
    lesson: "Each swap moves the larger neighbor to the right. Watch the two highlighted values trade places.",
    experiment: "Sort in descending order, then stop early when a pass makes no swaps.",
    python: `bars = [26, 9, 34, 14, 22, 6]
for end in range(len(bars) - 1, 0, -1):
    for j in range(end):
        if bars[j] > bars[j + 1]:
            bars[j], bars[j + 1] = bars[j + 1], bars[j]
print(bars)`,
    javascript: `const bars = [26, 9, 34, 14, 22, 6];
for (let end = bars.length - 1; end > 0; end--) {
  for (let j = 0; j < end; j++) {
    if (bars[j] > bars[j + 1]) {
      [bars[j], bars[j + 1]] = [bars[j + 1], bars[j]];
    }
  }
}
console.log(bars);`,
  },
  ...sortingPrograms,
  networks: {
    title: "Compare routes", focus: "costs",
    lesson: "Each value is a route cost. Follow the cheapest route as the scan advances.",
    experiment: "Make two routes equally cheap. Return both indices instead of just one.",
    python: `costs = [23, 13, 27, 18, 9, 14]
best = 0
for i in range(1, len(costs)):
    if costs[i] < costs[best]:
        best = i
print(best)
print(costs[best])`,
    javascript: `const costs = [23, 13, 27, 18, 9, 14];
let best = 0;
for (let i = 1; i < costs.length; i++) {
  if (costs[i] < costs[best]) {
    best = i;
  }
}
console.log(best);
console.log(costs[best]);`,
  },
  search: {
    title: "Binary search", focus: "values",
    lesson: "The midpoint splits a sorted range in half. Follow low and high as the search narrows.",
    experiment: "Search for 21. Print a clear message when the target is missing.",
    python: `values = [4, 8, 13, 15, 22, 26, 31]
target = 22
low = 0
high = len(values) - 1
while low <= high:
    mid = (low + high) // 2
    if values[mid] == target:
        print(mid)
        break
    if values[mid] < target:
        low = mid + 1
    else:
        high = mid - 1`,
    javascript: `const values = [4, 8, 13, 15, 22, 26, 31];
const target = 22;
let low = 0, high = values.length - 1;
while (low <= high) {
  const mid = Math.floor((low + high) / 2);
  if (values[mid] === target) {
    console.log(mid);
    break;
  }
  if (values[mid] < target) {
    low = mid + 1;
  } else {
    high = mid - 1;
  }
}`,
  },
  linear: linearProgram,
  cpu: {
    title: "Shortest job first", focus: "jobs",
    lesson: "Run the shortest job first. Each finishing time includes all earlier work.",
    experiment: "Compute the mean waiting time. Compare it with running the longest jobs first.",
    python: `jobs = [9, 18, 3, 24, 7, 12]
time = 0
while jobs:
    job = min(jobs)
    jobs.remove(job)
    time += job
    print(time)`,
    javascript: `const jobs = [9, 18, 3, 24, 7, 12];
let time = 0;
while (jobs.length) {
  const job = Math.min(...jobs);
  jobs.splice(jobs.indexOf(job), 1);
  time += job;
  console.log(time);
}`,
  },
  ...cpuPrograms,
  recursion: {
    title: "Recursive factorial", focus: "n",
    lesson: "Each call takes a smaller number. Watch the function return and rebuild the product.",
    experiment: "Try zero and one. Can you rewrite this using only a loop?",
    python: `def factorial(n):
    if n <= 1:
        return 1
    smaller = factorial(n - 1)
    return n * smaller

answer = factorial(5)
print(answer)`,
    javascript: `function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  const smaller = factorial(n - 1);
  return n * smaller;
}
const answer = factorial(5);
console.log(answer);`,
  },
  cache: {
    title: "LRU cache", focus: "cache",
    lesson: "Keep three pages in memory. On a hit, move the page to the newest position.",
    experiment: "Count cache misses. Find the smallest capacity that avoids a second miss for page 3.",
    python: `pages = [3, 9, 5, 3, 7, 9, 3, 5]
cache = []
for page in pages:
    if page in cache:
        cache.remove(page)
    elif len(cache) == 3:
        cache.pop(0)
    cache.append(page)
    print(cache)`,
    javascript: `const pages = [3, 9, 5, 3, 7, 9, 3, 5];
const cache = [];
for (const page of pages) {
  const index = cache.indexOf(page);
  if (index >= 0) {
    cache.splice(index, 1);
  } else if (cache.length === 3) {
    cache.shift();
  }
  cache.push(page);
  console.log(cache);
}`,
  },
  custom: {
    title: "My own code", lesson: "Write Python or JavaScript. Select a variable or printed output to see its values in 3D.",
    experiment: "Try a list, a loop or a function. Print intermediate results to compare steps.",
    python: "", javascript: "",
  },
};
