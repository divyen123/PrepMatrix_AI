// Generate both listings from the original board inputs. The code runs only
// in the existing visualizer sandbox. All reported row and job IDs start at 1.
const literal = value => JSON.stringify(value).replaceAll(",", ", ");

function dispatch({ jobs, tier }) {
  const arrivals = literal(jobs.map(([at]) => at));
  const bursts = literal(jobs.map(job => job[1]));
  return {
    focus: "left",
    lesson: "Each bar is the CPU time left for one process. The output lists the process chosen at each decision.",
    experiment: "Give the first job a one-unit burst. Which jobs finish earlier?",
    python: `arrival = ${arrivals}
left = ${bursts}${tier === 2 ? "\narrivals = sorted(set(arrival))" : ""}
clock = 0
while any(left):
    ready = list(j for j in range(len(left)) if left[j] and arrival[j] <= clock)
    if not ready:
        clock += 1
        continue
    i = min(ready, key=${tier ? "left" : "arrival"}.__getitem__)
    run = left[i]${tier === 2 ? `
    while arrivals and arrivals[0] <= clock:
        arrivals.pop(0)
    if arrivals:
        run = min(run, arrivals[0] - clock)` : ""}
    left[i] -= run
    clock += run
    print("P" + str(i + 1))`,
    javascript: `const arrival = ${arrivals};
const left = ${bursts};${tier === 2 ? "\nconst arrivals = [...new Set(arrival)].sort((a, b) => a - b);" : ""}
let clock = 0;
while (left.some(Boolean)) {
  const ready = [...left.keys()].filter(j => left[j] && arrival[j] <= clock);
  if (!ready.length) {
    clock++;
    continue;
  }
  const i = ready.sort((a, b) => ${tier ? "left[a] - left[b]" : "arrival[a] - arrival[b]"})[0];
  let run = left[i];${tier === 2 ? `
  while (arrivals[0] <= clock) arrivals.shift();
  if (arrivals.length) run = Math.min(run, arrivals[0] - clock);` : ""}
  left[i] -= run;
  clock += run;
  console.log("P" + (i + 1));
}`,
  };
}

function paging({ requests, slots, tier }) {
  return {
    focus: "frames",
    lesson: "Zero marks a free frame. Each printed frame is a hit or a new load. Watch when a full frame changes.",
    experiment: "Add one frame and compare the fault counts.",
    python: `pages = ${literal(requests)}
frames = [0] * ${slots}
stamp = [0] * len(frames)
faults = 0
for t, page in enumerate(pages):
    if page in frames:
        i = frames.index(page)
    else:
        faults += 1
        if 0 in frames:
            i = frames.index(0)
        else:${tier === 2 ? `
            future = pages[t+1:]
            stamp = list(future.index(p) if p in future else len(pages) for p in frames)
            i = stamp.index(max(stamp))` : "\n            i = stamp.index(min(stamp))"}
        frames[i] = page${tier === 0 ? "\n        stamp[i] = t" : tier === 1 ? "\n    stamp[i] = t" : ""}
    print("F" + str(i + 1))`,
    javascript: `const pages = ${literal(requests)};
const frames = Array(${slots}).fill(0);
let stamp = Array(frames.length).fill(0);
let faults = 0;
for (const [t, page] of pages.entries()) {
  let i = frames.indexOf(page);
  if (i < 0) {
    faults++;
    i = frames.indexOf(0);
    if (i < 0) {${tier === 2 ? `
      stamp = frames.map(p => {
        const next = pages.indexOf(p, t + 1);
        return next < 0 ? pages.length : next;
      });
      i = stamp.indexOf(Math.max(...stamp));` : "\n      i = stamp.indexOf(Math.min(...stamp));"}
    }
    frames[i] = page;${tier === 0 ? "\n    stamp[i] = t;" : ""}
  }${tier === 1 ? "\n  stamp[i] = t;" : ""}
  console.log("F" + (i + 1));
}`,
  };
}

function seek({ tracks, start, tier }) {
  return {
    focus: "path",
    lesson: "The height of each bar is the track visited. The distance between adjacent heights adds to the total printed last.",
    experiment: "Move the head to track 1 before the first request. How does the total change?",
    python: `pending = ${literal(tracks)}
path = [${start}]
travel = 0
while pending:
    head = path[-1]
    ${tier ? "right = list(x for x in pending if x > head)\n    target = right[0] if right else pending[" + (tier===1?"-1":"0") + "]" : "target = min(pending, key=lambda x: abs(x - head))"}
    travel += abs(target - head)
    pending.remove(target)
    path.append(target)
    print(target)
print(travel)`,
    javascript: `const pending = ${literal(tracks)};
const path = [${start}];
let travel = 0;
while (pending.length) {
  const head = path.at(-1);
  const target = ${tier ? "pending.find(x => x > head) ?? pending.at(" + (tier===1?"-1":"0") + ")" :
    "[...pending].sort((a, b) => Math.abs(a - head) - Math.abs(b - head))[0]"};
  travel += Math.abs(target - head);
  pending.splice(pending.indexOf(target), 1);
  path.push(target);
  console.log(target);
}
console.log(travel);`,
  };
}

function allocation({ pools, requests, tier }) {
  return {
    focus: "free",
    lesson: "Each bar shows one block’s remaining capacity. A rejected request leaves every bar unchanged.",
    experiment: "Double the first request. Which later allocations move?",
    python: `free = ${literal(pools)}
jobs = ${literal(requests)}
for size in jobs:
    fits = list(j for j, n in enumerate(free) if n >= size)
    if not fits:
        print("Reject")
        continue
    i = ${tier ? (tier === 1 ? "min" : "max") + "(fits, key=free.__getitem__)" : "fits[0]"}
    free[i] -= size
    print("ABCDEF"[i])`,
    javascript: `const free = ${literal(pools)};
const jobs = ${literal(requests)};
for (const size of jobs) {
  const fits = [...free.keys()].filter(j => free[j] >= size);
  if (!fits.length) {
    console.log("Reject");
    continue;
  }${tier ? "\n  fits.sort((a, b) => " + (tier === 1 ? "free[a] - free[b]" : "free[b] - free[a]") + ");" : ""}
  const i = fits[0];
  free[i] -= size;
  console.log("ABCDEF"[i]);
}`,
  };
}

function banker({ available, held, need }) {
  return {
    focus: "work",
    lesson: "Each resource has its own bar. Finishing a process returns the units it held. The loop stops if no remaining row fits.",
    experiment: "Give resource A one more unit. Is there a safe completion order?",
    python: `work = ${literal(available)}
held = ${literal(held)}
need = ${literal(need)}
pending = list(range(len(held)))
while pending:
    for i in pending:
        if all(n <= w for n, w in zip(need[i], work)):
            break
    else:
        print("Unsafe")
        break
    pending.remove(i)
    work = list(w + h for w, h in zip(work, held[i]))
    print("P" + str(i + 1))`,
    javascript: `const work = ${literal(available)};
const held = ${literal(held)};
const need = ${literal(need)};
const pending = [...held.keys()];
while (pending.length) {
  const i = pending.find(j => need[j].every((n, k) => n <= work[k]));
  if (i === undefined) {
    console.log("Unsafe");
    break;
  }
  pending.splice(pending.indexOf(i), 1);
  for (const [k, n] of held[i].entries()) work[k] += n;
  console.log("P" + (i + 1));
}`,
  };
}

function translation({ size, map, addresses, writes }) {
  return {
    focus: "results",
    lesson: "A frame of −1 means a page is absent. A 1 in writes requests write access. Page 1 is read only in the access control challenge.",
    experiment: "Swap two frame numbers. Which offsets stay the same?",
    python: `pages = ${literal(map)}
size = ${size}
addresses = ${literal(addresses)}
writes = ${literal(writes)}
results = []
for addr, write in zip(addresses, writes):
    page, offset = divmod(addr, size)
    frame = pages[page]
    if frame == -1:
        result = "Page fault"
    elif write and page == 1:
        result = "Read only"
    else:
        result = frame * size + offset
    results.append(result)
    print(result)`,
    javascript: `const pages = ${literal(map)};
const size = ${size};
const addresses = ${literal(addresses)};
const writes = ${literal(writes)};
const results = [];
for (const [i, addr] of addresses.entries()) {
  const page = Math.floor(addr / size);
  const offset = addr % size;
  const frame = pages[page];
  let result = frame * size + offset;
  if (frame === -1) result = "Page fault";
  else if (writes[i] && page === 1) result = "Read only";
  results.push(result);
  console.log(result);
}`,
  };
}

export const systemPrograms = { dispatch, paging, seek, allocation, banker, translation };
