import { choice, range, strip, total } from "./arcadeSimulation.js";

const processName = i => "P" + (i + 1);
const letters = "ABCDEF";

function dispatch({ tier, shuffle, ask, numbers, policy }) {
  const jobs = shuffle([
    [[0, 5], [1, 3], [2, 6], [3, 2]],
    [[0, 6], [0, 4], [1, 3], [2, 2], [4, 5]],
    [[0, 8], [1, 4], [2, 1], [3, 6], [5, 2]],
  ][tier]);
  const left = jobs.map(job => job[1]);
  const segments = [], wait = [];
  let clock = 0;
  const scene = () => ({ jobs, left, segments, clock, preemptive: tier === 2 });
  const status = () => strip("CPU", "Time " + clock, left.filter(n => !n).length + " of " + jobs.length + " finished");
  while (left.some(Boolean)) {
    const ready = range(jobs.length).filter(i => left[i] && jobs[i][0] <= clock);
    const priority = i => tier ? left[i] : jobs[i][0];
    const i = ready.sort((a,b) => priority(a) - priority(b) || a - b)[0];
    const nextArrival = Math.min(...jobs.map(job => job[0]).filter(t => t > clock));
    const slice = tier === 2 ? Math.min(left[i], nextArrival - clock) : left[i];
    const name = processName(i);
    const until = clock + slice;
    ask({
      task: "t" + clock, scene: scene(), strip: status(), answer: name,
      prompt: "Which process runs at time " + clock + "?",
      detail: "Compare arrived jobs only. Break ties by the lowest process number.",
      options: jobs.map(([at], j) => choice(processName(j), !left[j] ? "Done" : at > clock ? "At t" + at : left[j] + " left",
        !left[j] ? "That process has finished." : at > clock ? "It only arrives at time " + at + "." :
        priority(j) === priority(i) ? "The priorities tie. Choose the smaller process number." :
          tier ? "Another ready process needs less CPU time." : "Another ready process arrived earlier.", { tone: j })),
      hint: name + (tier ? " has the smallest remaining burst among ready jobs." : " arrived first at t" + jobs[i][0] + "."),
      message: name + " ran from " + clock + " to " + until + (slice === left[i] ? " and finished." : ". A new job arrived."),
    });
    segments.push({ i, start: clock, end: until });
    clock = until;
    left[i] -= slice;
    if (!left[i]) wait[i] = clock - jobs[i][0] - jobs[i][1];
  }
  if (tier) {
    const j = wait.indexOf(Math.max(...wait));
    const [arrival, burst] = jobs[j];
    const finish = arrival + burst + wait[j];
    const why = "Subtract arrival and original burst from the last finish time.";
    ask({
      task: "W", prompt: "How long did " + processName(j) + " wait in total?",
      detail: "Finished at " + finish + " · arrived at " + arrival + " · original burst " + burst,
      scene: scene(), strip: status(), options: numbers(wait[j], [finish, finish - arrival, finish - burst, burst], why),
      answer: wait[j], hint: finish + " − " + arrival + " − " + burst + " = " + wait[j] + ".",
      message: processName(j) + " spent " + wait[j] + " time units waiting.",
    });
  }
  return { inputs: { tier, jobs }, scene: scene(), strip: status(),
    summary: policy + " finished " + jobs.length + " jobs with " + total(wait) + " total waiting time." };
}

function paging({ tier, seed, shuffle, ask }) {
  const ids = shuffle([1, 2, 3, 4, 5, 6]);
  const slots = tier === 2 ? 4 : 3;
  // Change which resident pages get reused as well as the page numbers.
  const requests = [
    [0,1,2,0,3,1,4,0], [0,1,2,0,3,2,4,3,1,0], [0,1,2,3,1,4,2,3,0,5,4,2],
  ][tier].map((i,t) => ids[t >= slots && i < slots ? (i+seed) % slots : i]);
  const frames = Array(slots).fill(null), loaded = [], used = [], history = [];
  let faults = 0;
  const status = () => strip("Memory", faults + " faults", history.length - faults + " hits");
  const scene = () => ({ frames, history, requests });
  requests.forEach((page, t) => {
    const hit = frames.indexOf(page);
    const future = frames.map(value => requests.indexOf(value, t + 1));
    const age = frames.map((_, i) => tier === 2 ? (future[i] < 0 ? Infinity : future[i]) :
      t - (tier === 1 ? used[i] : loaded[i]));
    const free = frames.indexOf(null);
    const i = hit >= 0 ? hit : free >= 0 ? free : age.indexOf(Math.max(...age));
    const label = j => "F" + (j + 1);
    const why = hit >= 0 ? "The page is already in memory. Select its current frame." :
      free >= 0 ? "Fill the lowest empty frame before evicting a page." :
        ["Evict the earliest loaded page. Hits do not reset its age.",
          "Compare the last use of each page. Choose the oldest.",
          "Look ahead in the request list. Evict the page needed farthest in the future."][tier];
    const action = hit >= 0 ? "Hit in " + label(i) : free >= 0 ? "Load into " + label(i) : "Replace page " + frames[i] + " in " + label(i);
    ask({
      task: page, scene: scene(), strip: status(), prompt: "Where should page " + page + " go?",
      detail: "Select its frame on a hit. On a miss, use the first free frame or apply the replacement rule.",
      options: frames.map((value, j) => choice(label(j), value === null ? "Empty" : "Page " + value, why,
        { note: value === null ? "Free" : tier === 2 ? future[j] < 0 ? "No reuse" : "Next #" + (future[j] + 1) :
          (tier ? "Used #" : "In #") + ((tier ? used[j] : loaded[j]) + 1) })),
      answer: label(i), hint: action + ". " + why,
      message: hit >= 0 ? "Hit! Page " + page + " stayed in " + label(i) + "." :
        "Fault. " + label(i) + (free >= 0 ? " loaded " : " replaced " + frames[i] + " with ") + page + ".",
    });
    if (hit < 0) { loaded[i] = t; faults++; }
    used[i] = t;
    frames[i] = page;
    history.push({ hit: hit >= 0, i, values: [...frames] });
  });
  return { inputs: { requests, slots, tier }, scene: scene(), strip: status(),
    summary: faults + " faults in " + requests.length + " requests. " + (requests.length - faults) + " reads reused a page." };
}

function seek({ tier, shuffle, ask, numbers }) {
  const start = shuffle([43, 50, 57])[0];
  const tracks = shuffle([8, 18, 31, 39, 63, 74, 83, 95]).slice(0, 5 + tier).sort((a,b) => a-b);
  const pending = [...tracks], path = [start];
  let travel = 0;
  const scene = () => ({ tracks, pending, path });
  const status = () => strip("Head", "Track " + path.at(-1), travel + " moved");
  while (pending.length) {
    const head = path.at(-1);
    const distance = x => Math.abs(x - head);
    const ahead = pending.find(x => x > head);
    const next = tier === 0 ? [...pending].sort((a,b) => distance(a) - distance(b))[0] :
      ahead ?? (tier === 1 ? pending.at(-1) : pending[0]);
    const detail = !tier ? "Choose the shortest seek. For equal distances use the lower track." :
      ahead ? "Sweep right to the next higher requested track." :
        tier === 1 ? "No higher requests remain. Sweep back toward lower tracks." :
          "Wrap to the lowest pending track. The return distance counts.";
    ask({
      task: "#" + path.length, scene: scene(), strip: status(), prompt: "Move the head from track " + head,
      detail, options: pending.map(x => choice(x, distance(x) + " away", detail)),
      answer: next, hint: "Select " + next + ". It is " + distance(next) + " tracks " + (ahead === next ? "right." : "left."),
      message: head + " → " + next + " added " + distance(next) + " tracks of movement.",
    });
    travel += distance(next);
    path.push(next);
    pending.splice(pending.indexOf(next), 1);
  }
  const why = "Add the absolute distance of every hop, including the first one.";
  ask({
    task: "Σ", prompt: "What was the total head movement?", detail: why,
    scene: scene(), strip: strip("Path", ...path),
    options: numbers(travel, [Math.abs(path.at(-1) - start), travel - Math.abs(start - path[1]), travel + 2], why),
    answer: travel, hint: path.slice(1).map((x,i) => Math.abs(x - path[i])).join(" + ") + " = " + travel + ".",
    message: "The head traveled " + travel + " tracks.",
  });
  return { inputs: { start, tracks, tier }, scene: scene(), strip: status(),
    summary: "Served " + tracks.length + " requests with " + travel + " tracks of movement." };
}

function allocation({ tier, shuffle, ask, numbers }) {
  const pools = shuffle([36, 52, 20, 72, 44, 64]).slice(0, 4 + tier);
  const free = [...pools], requests = [18, 28, 12, 40, 32, 26, 38, 16, 24].slice(0, 5 + 2*tier);
  const placed = [];
  const scene = () => ({ pools, free, placed });
  const status = () => strip("Free space", total(free) + " MB", "Largest " + Math.max(...free) + " MB");
  for (const size of requests) {
    const fits = range(pools.length).filter(i => free[i] >= size);
    if (tier) fits.sort((a,b) => (tier === 1 ? 1 : -1) * (free[a] - free[b]));
    const i = fits[0];
    const name = i === undefined ? "Reject" : letters[i];
    const reason = "Use the " + ["first", "smallest", "largest"][tier] + " hole with at least " + size + " MB.";
    ask({
      task: size, scene: scene(), strip: status(), prompt: "Allocate " + size + " MB in one piece",
      detail: "Pick a free block or reject the request if it cannot fit. Break ties alphabetically.",
      options: [...free.map((space, j) => choice(letters[j], space + " MB", space < size ?
        "Only " + space + " MB remain in " + letters[j] + ". Blocks cannot be combined." : reason, { tone: j })),
        choice("Reject", "No fit", reason)],
      answer: name, hint: i === undefined ? "Reject it. The largest hole is " + Math.max(...free) + " MB." :
        reason + " Block " + name + " has " + free[i] + " MB.",
      message: i === undefined ? "Rejected " + size + " MB. " + (total(free) >= size ? "Free memory is fragmented." : "Too little free memory.") :
        name + " took " + size + " MB and has " + (free[i]-size) + " MB left.",
    });
    if (i !== undefined) { free[i] -= size; placed.push({ i, size }); }
  }
  if (tier) {
    const rest = total(free) - Math.max(...free);
    const detail = "Add the free blocks, then subtract the largest block.";
    ask({
      task: "Σ", scene: scene(), strip: strip("Free blocks", ...free),
      prompt: "How many free MB lie outside the largest block?", detail,
      options: numbers(rest, [total(free), Math.max(...free), rest + 4], detail), answer: rest,
      hint: total(free) + " − " + Math.max(...free) + " = " + rest + " MB.",
      message: rest + " MB sit outside the largest contiguous block.",
    });
  }
  return { inputs: { pools, requests, tier }, scene: scene(), strip: status(),
    summary: "Placed " + placed.length + " of " + requests.length + " jobs. The largest free block holds " + Math.max(...free) + " MB." };
}

function banker({ tier, seed, shuffle, ask }) {
  const dims = tier + 1;
  const available = [1, 2, 1].slice(0, dims);
  const work = [...available];
  const sequence = [];
  const unsafe = tier === 2 && seed % 2 === 0;
  // Each successful release makes at least one new row feasible. In the
  // unsafe variant the last two jobs each need the other's final unit of A.
  const rows = shuffle([
    [[1,0,1], [1,1,1]], [[2,2,2], [1,0,1]], [[3,1,3], [1,1,0]],
    [[4,3,2], [1,2,1]], [[unsafe ? 6 : 5,3,3], [1,0,1]], [[6,4,4], [1,1,1]],
  ].slice(0, 4 + tier));
  const need = rows.map(row => row[0].slice(0, dims));
  const held = rows.map(row => row[1].slice(0, dims));
  const scene = () => ({ need, held, work, sequence });
  const status = () => strip("Safe prefix", ...(!sequence.length ? ["Start"] : sequence.map(processName)));
  while (sequence.length < rows.length) {
    const missing = j => need[j].findIndex((n,k) => n > work[k]);
    const i = need.findIndex((_,j) => !sequence.includes(j) && missing(j) < 0);
    const name = i < 0 ? "Unsafe" : processName(i);
    ask({
      task: "#" + (sequence.length + 1), scene: scene(), strip: status(), answer: name,
      prompt: "Which process can safely finish next?",
      detail: "Every need must fit the available units. Choose the lowest eligible process number.",
      options: [...need.map((_,j) => {
        const k = missing(j);
        return choice(processName(j), sequence.includes(j) ? "Done" : "Finish", sequence.includes(j) ?
          "This process already released its resources." : k < 0 ? "An eligible process has a lower number." :
            "Needs " + need[j][k] + " units of " + letters[k] + ". Only " + work[k] + " are available.");
      }), choice("Unsafe", "None fit", "At least one unfinished process can still finish.")],
      hint: i < 0 ? "No row fits. Mark the state unsafe." : name + " needs [" + need[i] + "] and fits [" + work + "].",
      message: i < 0 ? "No safe sequence exists from this state." : name + " finished and returned [" + held[i] + "].",
    });
    if (i < 0) break;
    sequence.push(i);
    held[i].forEach((n,k) => { work[k] += n; });
  }
  return { inputs: { need, held, available }, scene: scene(), strip: status(),
    summary: unsafe ? "Unsafe state. The last two processes both need more A than is available." :
      "All " + rows.length + " processes can finish in this order." };
}

function translation({ tier, shuffle, ask, numbers }) {
  const size = [8, 16, 32][tier];
  const map = shuffle([5,2,7,1,4,3]).slice(0, 4 + tier);
  if (tier) map[2] = -1;
  const pages = shuffle(range(map.length));
  const offsets = shuffle([1,3,4,5,6,7]);
  const addresses = pages.map((p,i) => p * size + offsets[i]);
  const writes = pages.map(p => Number(tier === 2 && (p === 1 || p === 4)));
  let faults = 0;
  const results = [];
  const status = () => strip("Translated", ...(!results.length ? ["Start"] : results));
  const scene = (addr, page) => ({ size, map, addr, page, protectedPage: tier === 2 ? 1 : -1 });
  addresses.forEach((addr,i) => {
    const p = pages[i], offset = offsets[i], frame = map[p];
    const op = (writes[i] ? "Write " : "Read ") + addr;
    const reason = "Divide the address by " + size + " and take the whole part.";
    ask({
      task: addr, prompt: op + " · Which virtual page?", detail: reason, scene: scene(addr), strip: status(),
      options: map.map((_,j) => choice("P" + j, j * size + "–" + ((j+1) * size - 1), reason)),
      answer: "P" + p, hint: addr + " = " + p + " × " + size + " + " + offset + ". Choose P" + p + ".",
      message: "Page " + p + " starts at " + p * size + ". The offset is " + offset + ".",
    });
    const denied = writes[i] && p === 1;
    const result = frame < 0 ? "Page fault" : denied ? "Read only" : frame * size + offset;
    const why = frame < 0 ? "This page is absent from RAM." : denied ? "A write needs write permission." :
      "Use frame × page size + offset. Keep the offset unchanged.";
    const choices = numbers(Math.max(0, frame)*size + offset, [addr, (frame+1)*size + offset, offset, addr+size], why);
    if (tier) choices.push(choice("Page fault", "Absent", why));
    if (tier === 2) choices.push(choice("Read only", "Denied", why));
    ask({
      task: "→", prompt: op + " · What is the outcome?",
      detail: "Check presence and permissions, then calculate the physical address.",
      scene: scene(addr, p), strip: status(), options: choices, answer: result,
      hint: typeof result === "number" ? frame + " × " + size + " + " + offset + " = " + result + "." : result + ". " + why,
      message: op + " → " + result + ".",
    });
    if (typeof result !== "number") faults++;
    results.push(result);
  });
  return { inputs: { size, map, addresses, writes }, scene: scene(), strip: status(),
    summary: (addresses.length - faults) + " accesses reached RAM. " + faults + " could not proceed." };
}

const level = (policy, rule) => ({ policy, rule });

export const osGames = {
  dispatch: {
    name: "CPU command", topic: "CPU scheduling", color: "#59efd0", track: "Clock", build: dispatch,
    levels: [
      level("First come, first served", "Run the earliest arrival until it finishes. Use the arrival time on each process row."),
      level("Shortest job first", "Run the shortest ready job to completion. A later arrival must wait. Then calculate waiting time."),
      level("Shortest remaining time", "Reconsider the ready jobs whenever a process arrives or finishes. Switch if another job has less time left."),
    ],
    tip: "Burst is the CPU time a process needs. Waiting time equals finish time minus arrival time minus burst.",
  },
  paging: {
    name: "Frame shift", topic: "Page replacement", color: "#b6a4ff", track: "Pages", build: paging,
    levels: [
      level("First in, first out", "Reuse a page if it is present. When memory fills up, evict the page loaded earliest."),
      level("Least recently used", "Evict the page whose last use was longest ago. Each hit refreshes that page."),
      level("Optimal replacement", "Look ahead. Replace the page needed farthest in the future. A page never used again is the best victim."),
    ],
    tip: "A miss causes a page fault. The # marks a request number from the left. Break ties by the lowest frame number.",
  },
  seek: {
    name: "Disk navigator", topic: "Disk scheduling", color: "#ffba6b", track: "Seeks", build: seek,
    levels: [
      level("Shortest seek first", "Choose the pending track nearest the head. Keep a running total of the distance traveled."),
      level("LOOK", "Start toward higher tracks. At the final request in that direction, reverse and clear the lower tracks."),
      level("Circular LOOK", "Visit higher tracks first, then jump to the lowest pending request and move right again. Count the jump."),
    ],
    tip: "Read the chart from top to bottom. Horizontal distance is how far the head moved during a seek.",
  },
  allocation: {
    name: "Memory manager", topic: "Contiguous allocation", color: "#6ed3ff", track: "MB", build: allocation,
    levels: [
      level("First fit", "Scan from A for each request. Use the first hole large enough and leave its remaining space free."),
      level("Best fit", "Choose the smallest block that fits. Use the space left over for later requests."),
      level("Worst fit", "Allocate from the largest remaining hole. Track how much free memory is split across blocks."),
    ],
    tip: "Each block is separate. Even with plenty of total space, a request can fail if every single hole is too small.",
  },
  banker: {
    name: "Safety check", topic: "Banker’s algorithm", color: "#fb96b9", track: "Checks", build: banker,
    levels: [
      level("One resource", "Find a process whose remaining need fits the available supply. Finish it and release its held units."),
      level("Two resources", "Check both A and B for each process. After a finish, add its held units back to the supply."),
      level("Safety audit", "Check A, B and C separately. If no unfinished process fits, flag the state as unsafe. Try a new board for another audit."),
    ],
    tip: "Held units are already assigned. The need column shows only what is still missing. An unsafe state has no guaranteed finish order.",
  },
  translation: {
    name: "Address decoder", topic: "Virtual memory", color: "#b4e780", track: "Bytes", build: translation,
    levels: [
      level("Page lookup", "Locate the virtual page, then read the frame number. Multiply the frame by the page size and add the offset."),
      level("Missing pages", "Translate each byte address. If the page is absent, report a page fault. Each access is independent."),
      level("Access control", "Check presence and read or write permission before calculating each physical address. The page table stays fixed."),
    ],
    tip: "Page numbers start at zero. The offset is the remainder after dividing the address by the page size.",
  },
};
