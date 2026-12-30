import { buildMesh, routeFrom } from "./labMesh.js";
import { levels } from "./labCampaign.js";
import { advancedFreightNames, advancedFreight, advancedFreightMove, nextAdvancedFreightMove } from "./labAdvancedFreight.js";
import { advancedArrayNames, advancedArray, queryDecision, queryMove } from "./labAdvancedArrays.js";
import { advancedSystemNames, advancedNetwork, advancedScheduler, cpuPolicy, cpuRank } from "./labAdvancedSystems.js";

export const ASSIGNMENT_REPLAY_LIMIT = 512;

export const assignments = {
  stack: ["Harbor transfer", "Single crane", "Split shipments", ...advancedFreightNames.stack],
  queue: ["Flight connections", "Standby line", "Rolling arrivals", ...advancedFreightNames.queue],
  linked: ["Circular metro", "Break the loop", "Reverse service", ...advancedArrayNames.linked],
  sorting: ["Narrow conveyor", "Heavy freight", "Two loading zones", ...advancedArrayNames.sorting],
  networks: ["Emergency route", "Customs gateway", "Double relay", ...advancedSystemNames.networks],
  search: ["Missing records", "First timestamp", "Last timestamp", ...advancedArrayNames.search],
  cpu: ["Live scheduler", "Priority dispatch", "Deadline first", ...advancedSystemNames.cpu],
};

export const boardSizes = {
  stack: [8, 11, 24, "crates"], queue: [8, 11, 24, "bags"], linked: [9, 12, 24, "nodes"],
  sorting: [8, 10, 24, "bars"], networks: [10, 14, 26, "routers"],
  search: [16, 24, 64, "keys"], cpu: [8, 10, 20, "jobs"],
};

export function defaultBoardSize(id, variant, hard) {
  const [standard, advanced, max] = boardSizes[id];
  const start = hard ? advanced : standard;
  const end = hard ? max : max - 4;
  return start + Math.round((end - start) * variant / (levels.length - 1));
}

const numberOrder = (a, b) => a - b;
export const laneOf = (state, value) => state.values.indexOf(value) < state.split ? 0 : 1;
export const laneItems = (state, lane) => lane ? state.values.slice(state.split) : state.values.slice(0, state.split);
export const shipLane = (m, value) => m.variant === 0 ? null : m.variant === 1 ? 0 : value % 2;

function freight(m, values, random) {
  const n = values.length;
  const stack = m.id === "stack";
  const standby = !stack && m.variant === 1;
  const rolling = !stack && m.variant === 2;
  const split = standby ? n : Math.ceil(n / (rolling ? 3 : 2));
  const arrivals = rolling ? values.splice(2 * split) : [];
  const initial = { values, split, arrivals };
  if (stack) {
    // A transfer moves the dividing line across A + reverse(B). Pick buried
    // cargo at varying depths to require planning in both directions.
    const order = values.slice(0, split).concat(values.slice(split).reverse());
    const goal = [];
    let cursor = split;
    while (order.length) {
      const range = Math.min(order.length, (m.hard ? 5 : 3) + 2 * m.variant);
      const start = Math.max(0, Math.min(order.length - range, cursor - Math.ceil(range / 2)));
      const at = start + (goal.length ? random(range) : 0);
      goal.push(...order.splice(at, 1));
      cursor = at;
    }
    const rule = ["Either crane can ship a crate.", "Only tower A has a loading dock. Return cargo from B before shipping it.",
      "Even tags must ship from A and odd tags from B."][m.variant];
    return { initial, goal, topic: "Two stacks · LIFO", commands: { transfer: ["lane"], ship: ["lane"] },
      task: "Can you load the ship in manifest order? Move one top crate between towers or ship it. " + rule,
      gesture: "Select a top crate to ship it or use the arrows to transfer it.",
      hint: "Locate the next tag in the manifest. Expose it by transferring the crates above it, then check the shipping rule.",
      lesson: "Moving a block between stacks reverses its order. Each transfer uncovers one more crate while preserving every other crate." };
  }
  const lanes = [values.slice(0, split), values.slice(split)];
  const goal = [];
  if (standby) {
    // Divert some arrivals to a second FIFO. The generated departure order
    // is a stable merge of the two lines, so it always has a legal solution.
    const line = lanes[0], held = lanes[1];
    held.push(line.shift(), line.shift());
    goal.push(line.shift());
    while (line.length || held.length) {
      if (!line.length || (held.length && random(3) === 0)) goal.push(held.shift());
      else if (line.length > 1 && random(2)) held.push(line.shift());
      else goal.push(line.shift());
    }
  } else {
    const incoming = arrivals.slice();
    while (lanes.some(lane => lane.length)) {
      const lane = lanes[0].length && lanes[1].length ? random(2) : Number(!lanes[0].length);
      const belt = lanes[lane];
      const range = rolling ? (m.hard ? 5 : 4) : 2;
      const offset = goal.length ? random(Math.min(belt.length, range)) : 2;
      belt.push(...belt.splice(0, offset));
      goal.push(belt.shift());
      if (incoming.length) belt.push(incoming.shift());
    }
  }
  return { initial, goal, topic: "Two queues · FIFO",
    commands: standby ? { divert: [], serve: ["lane"] } : { rotateBelt: ["lane"], serve: ["lane"] },
    task: [
      "Two flights share a baggage desk. Can you send the bags in ticket order? Deliver from either front or rotate a front bag to the rear of its belt.",
      "Can you board the passengers in ticket order? Serve either front or move the front of A into standby B. Nobody can leave B except by boarding.",
      "A transfer flight is unloading. Each delivery admits the next arrival to the rear of the same belt. Rotate either belt to meet the ticket order.",
    ][m.variant],
    gesture: standby ? "Serve the front of either line or divert from A to B." : "Tap a front tag to deliver it. Rotate a belt to expose the next tag.",
    hint: standby ? "Use standby only for a passenger blocking the next ticket. People in standby must board in the order they entered it." :
      "Find the belt with the next ticket. Each rotation of that belt brings the ticket one step closer.",
    lesson: standby ? "Both lines preserve arrival order. A second queue can postpone a group, but it cannot reverse that group." :
      "A rotation takes from the front and adds at the rear. Each belt preserves the relative order of the other bags." };
}

function railway(m, values, shuffle, random) {
  const circular = m.variant !== 1;
  values.sort(numberOrder);
  const goal = m.variant === 2 ? [values[0], ...values.slice(1).reverse()] : values.slice();
  const n = values.length;
  const next = values.map((_, i) => i + 1 === n ? null : i + 1);
  if (m.variant === 2) next[n - 1] = 0;
  else {
    const spacing = (m.hard ? 3 : 4) + (circular ? 2 : 0);
    for (let i = 1; i < n - 2; i += spacing) {
      next[i - 1] = i + 1;
      next[i] = random(2) && i > 1 ? i - 1 : null;
    }
    if (!circular) next[n - 1] = 1 + random(n - 2);
  }
  // Memory order is independent of the desired traversal order.
  const positions = [0, ...shuffle(values.slice(1).map((_, i) => i + 1))];
  return { circular, goal, initial: { values: positions.map(i => values[i]),
    next: positions.map(i => next[i] == null ? null : positions.indexOf(next[i])) },
    topic: circular ? "Circular linked list" : "Linear linked list",
    task: [
      "The metro skips stations. Can you connect every stop in ascending order, then close the circle by pointing the last stop to the head?",
      "A shuttle loops before the depot. Restore the skipped stops in ascending order and finish at null. Every stop must be reachable exactly once.",
      "Reverse the ring for evening service. Keep the head, then visit the other stops from highest to lowest and return to the head.",
    ][m.variant],
    gesture: "Select a station, then its new successor. Each station has one outgoing arrow.",
    hint: "Read the target from right to left. Fix each station’s next link before connecting its predecessor.",
    lesson: circular ? "A circular list has no null terminator. Stop on the first return to the head and verify that one lap visited every node." :
      "A linear traversal ends at null. Reaching a node twice means a cycle is still present." };
}

function sortCargo(m, values, random) {
  const adjacent = m.variant === 0;
  const order = [numberOrder, (a, b) => b - a, (a, b) => (a % 2 - b % 2) || a - b][m.variant];
  const goal = values.slice().sort(order);
  if (adjacent) {
    // Each swap of an ascending pair adds exactly one inversion.
    values = goal.slice();
    const swaps = Math.ceil(values.length * (m.hard ? .6 : .5));
    for (let k = 0; k < swaps; k++) {
      const pairs = values.map((_, i) => i).filter(i => values[i] < values[i + 1]);
      const i = pairs[random(pairs.length)];
      [values[i], values[i + 1]] = [values[i + 1], values[i]];
    }
  } else {
    // Sattolo's shuffle produces one cycle. Reserve two correct positions
    // on the second mission, then require a full permutation on the third.
    values = goal.slice();
    const slots = values.map((_, i) => i);
    if (m.variant === 1) {
      slots.splice(random(slots.length), 1);
      slots.splice(random(slots.length), 1);
    }
    for (let i = slots.length - 1; i > 0; i--) {
      const a = slots[i], b = slots[random(i)];
      [values[a], values[b]] = [values[b], values[a]];
    }
  }
  return { initial: { values }, goal, adjacent,
    topic: adjacent ? "Adjacent swaps" : m.variant === 1 ? "Descending order" : "Partition and sort",
    task: [
      "The belt only allows neighboring crates to trade places. Can you arrange the weights from lightest to heaviest without wasting a swap?",
      "The lowest deck takes the heaviest cargo first. Sort the weights in descending order using the fewest swaps. Any two crates can trade places.",
      "Route even tags to dock A and odd tags to dock B. Put evens first and sort each group from low to high. Swap any pair.",
    ][m.variant],
    hint: adjacent ? "Swap an adjacent pair whose left value is larger. Each such swap removes exactly one inversion." :
      "Find the first position that differs from the target. Move the correct bar directly into it.",
    lesson: adjacent ? "An adjacent swap fixes one inversion at most. The starting inversion count is the minimum number of moves." :
      "With unique values, putting a misplaced value in its final slot splits a permutation cycle and saves unnecessary swaps." };
}

function archive(m, n, random) {
  const { variant, hard } = m;
  const values = [];
  let key = 10;
  for (let i = 0; i < n; i++) {
    if (!variant || i % 3 === 0) key += 2 + random(3);
    values.push(key);
  }
  const third = Math.floor(n / 3);
  const goal = [values[random(third)], values[n - 1 - random(third)]];
  if (!variant) goal[1]++;
  if (hard) goal.push(values[third + random(third)] + (variant ? 1 : 0));
  if (variant === 2 && !hard) goal.push(values[third] + 1);
  return { initial: { values, low: 0, high: n - 1, probe: null, candidate: null, results: [] },
    goal, commands: { probe: ["index"], left: [], right: [], ...(variant ? {} : { match: [] }) },
    topic: ["Exact search", "Lower boundary", "Upper boundary"][variant],
    task: "Can you resolve all " + goal.length + " archive requests" + (hard || !variant ? ", including missing keys" : "") + "? Probe the lower midpoint. " +
      ["Keep the correct half or confirm an exact match.", "Find the first occurrence. On equality save the match and continue left.",
        "Find the last occurrence. On equality save the match and continue right."][variant],
    gesture: "Select the lower midpoint of the active indices, then choose which half to keep.",
    hint: "Compute floor((low + high) / 2). If the probed key is below the target, keep the right half. If it is above, keep the left.",
    lesson: "Halving a sorted range takes O(log n) probes. Keeping a candidate lets you search for a boundary even after a match." };
}

export function readyJobs(m, state) {
  const rank = job => m.variant >= 3 ? cpuRank(m.variant, job, state.clock) : [job.burst, job.priority, job.deadline][m.variant];
  return state.values.map(id => m.jobs[id]).filter(job => job.release <= state.clock)
    .sort((a, b) => rank(a) - rank(b) || a.burst - b.burst || a.id - b.id);
}

function scheduler(m, n, random) {
  const jobs = {}, values = [];
  let release = 0;
  for (let id = 1; id <= n; id++) {
    if (id > 3) release += 1 + random(7);
    values.push(id);
    jobs[id] = { id, release, burst: 2 + random(12), priority: 1 + random(4), deadline: release + 8 + random(38) };
  }
  const rule = ["shortest burst", "lowest priority number (P1 first)", "earliest deadline"][m.variant];
  return { jobs, initial: { values, clock: 0, wait: 0, missed: 0 }, goal: [], commands: { dispatch: ["job"] },
    topic: ["Shortest job first", "Priority scheduling", "Earliest deadline"][m.variant],
    task: "Can you schedule the incoming jobs? At each dispatch choose the ready job with the " + rule +
      ". " + (m.variant ? "Break ties by shorter burst, then lower job ID." : "Break ties by lower job ID.") +
      " Each job runs to completion.",
    gesture: "Select a ready job. Dimmed jobs have not arrived yet.",
    hint: "Compare arrival times to the clock. Rank only the jobs already waiting, then apply the tie rules.",
    lesson: "Waiting time equals start time minus arrival time. Jobs arriving during a burst must wait until that burst finishes." };
}

function network(m, n, random) {
  const { nodes, links, layout, groups } = buildMesh(n, random, m.hard ? 3 : 1);
  const source = nodes[0], destination = nodes.at(-1);
  const goal = [];
  for (let i = 1; i <= m.variant; i++) {
    const column = groups[Math.round(i * (groups.length - 1) / (m.variant + 1))];
    goal.push(column[random(column.length)]);
  }
  goal.push(destination);
  const initial = { values: [], path: [source], cost: 0, links, nodes, layout, active: source, leg: 0, legStart: 0 };
  const { route, cost } = routeFrom(initial, goal);
  return { source, destination, initial, goal, route, limit: cost, topic: n + " routers · " + Object.keys(links).length + " links",
    task: "Can you deliver the packet from " + source + " to " + destination + " at minimum cost? " +
      (m.variant ? "Scan " + goal.slice(0, -1).join(" then ") + " before delivery. After each scan you may revisit routers. " : "") +
      "Dashed links are offline.",
    hint: "Add the costs along live links to your next stop. The route with the fewest hops may cost more.",
    lesson: "Dijkstra’s algorithm settles the cheapest reachable router first. Ordered stops split this delivery into shortest paths." };
}

export function buildAssignment(m, options, { random, sample, shuffle }) {
  const sizes = boardSizes[m.id];
  const variant = Number.isInteger(options.variant) && assignments[m.id][options.variant] ? options.variant : 0;
  const n = Math.max(8, Math.min(sizes[2], Math.trunc(options.size) || defaultBoardSize(m.id, variant, m.hard)));
  m.variant = variant;
  m.size = n;
  m.game = assignments[m.id][variant];
  const values = sample(n);
  if (variant >= 3) {
    if (m.id === "cpu") return advancedScheduler(m, n, random);
    if (m.id === "networks") return advancedNetwork(m, n, random);
    if (m.id === "stack" || m.id === "queue") return advancedFreight(m, values, random);
    return advancedArray(m, values, shuffle, random);
  }
  switch (m.id) {
    case "stack":
    case "queue": return freight(m, values, random);
    case "linked": return railway(m, values, shuffle, random);
    case "sorting": return sortCargo(m, values, random);
    case "search": return archive(m, n, random);
    case "cpu": return scheduler(m, n, random);
    case "networks": return network(m, n, random);
  }
}

export function nextFreightMove(m, s) {
  if (m.variant >= 3) return nextAdvancedFreightMove(m, s);
  const target = m.goal[s.output.length];
  const lane = laneOf(s, target);
  const items = laneItems(s, lane);
  if (m.id === "stack") {
    const dock = shipLane(m, target);
    return items.at(-1) === target && (dock == null || lane === dock) ? ["ship", lane] : ["transfer", lane];
  }
  if (items[0] === target) return ["serve", lane];
  if (m.variant === 1) return lane ? null : ["divert"];
  return ["rotateBelt", lane];
}

export function freightMove(m, s, command, lane = 0) {
  if (lane !== 0 && lane !== 1) return { error: "Choose lane 0 (A) or 1 (B)." };
  if (m.variant >= 3) return advancedFreightMove(m, s, command, lane);
  const lanes = [laneItems(s, 0), laneItems(s, 1)];
  const items = lanes[lane];
  if (!items.length) return { error: "This lane is empty. Choose the other lane." };
  const value = m.id === "stack" ? items.pop() : items.shift();
  const target = m.goal[s.output.length];
  const state = { ...s };
  let message;
  if (command === "transfer") {
    lanes[1 - lane].push(value);
    message = "Moved " + value + " to the top of " + (lane ? "A." : "B.");
  } else if (command === "divert") {
    if (lanes[1][0] === target) return { error: "The next ticket is already at the front of standby. Serve B first." };
    if (value === target) return { error: "This ticket is due now. Serve it directly from A." };
    if (lanes[1].length && m.goal.indexOf(lanes[1].at(-1)) > m.goal.indexOf(value)) {
      return { error: "That would put an earlier ticket behind a later one in standby. Serve B first." };
    }
    lanes[1].push(value);
    message = value + " joined the rear of standby B.";
  } else if (command === "rotateBelt") {
    if (!items.length) return { error: "There is only one bag here. Choose the other belt or deliver it." };
    items.push(value);
    message = "Moved " + value + " to the rear of " + (lane ? "B." : "A.");
  } else {
    if (value !== target) return { error: "That sends " + value + ". The next tag is " + target + "." };
    const dock = command === "ship" ? shipLane(m, value) : null;
    if (dock != null && lane !== dock) return { error: "Transfer this crate to tower " + (dock ? "B" : "A") + " for shipping." };
    state.output = [...s.output, value];
    message = "Dispatched " + value + ".";
    if (s.arrivals.length) {
      items.push(s.arrivals[0]);
      state.arrivals = s.arrivals.slice(1);
      message += " Bag " + s.arrivals[0] + " joined belt " + (lane ? "B." : "A.");
    }
  }
  state.split = lanes[0].length;
  state.values = lanes.flat();
  state.ids = state.values.map(String);
  return { state, message };
}

export function searchDecision(m, s) {
  if (m.queries) return queryDecision(m, s);
  const target = m.goal[s.results.length];
  const value = s.values[s.probe];
  return value === target ? ["match", "left", "right"][m.variant] : value < target ? "right" : "left";
}

export function searchMove(m, s, command, index) {
  if (m.queries) return queryMove(m, s, command, index);
  const target = m.goal[s.results.length];
  const state = { ...s };
  if (s.probe == null) {
    if (command !== "probe" || index !== Math.floor((s.low + s.high) / 2)) {
      return { error: "Probe the lower midpoint between " + s.low + " and " + s.high + "." };
    }
    state.probe = index;
    state.output = [...s.output, s.values[index]];
    return { state, message: "Index " + index + " holds " + s.values[index] + ". Compare it with " + target + " and choose the next step." };
  }
  const value = s.values[s.probe];
  if (command !== searchDecision(m, s)) {
    return { error: value === target && m.variant ? "This match might have a neighbor with the same key. Check the requested boundary." :
      "Compare " + value + " with " + target + ". Which side can still contain the key?" };
  }
  if (value === target) state.candidate = s.probe;
  if (command === "left") state.high = s.probe - 1;
  if (command === "right") state.low = s.probe + 1;
  state.probe = null;
  if (command === "match" || state.low > state.high) {
    state.results = [...s.results, state.candidate];
    let message = target + (state.candidate == null ? " is absent." : " found at index " + state.candidate + ".");
    if (state.results.length < m.goal.length) {
      Object.assign(state, { low: 0, high: s.values.length - 1, candidate: null });
      message += " Next key → " + m.goal[state.results.length] + ".";
    }
    return { state, message };
  }
  return { state, message: (value === target ? "Saved index " + s.probe + ". " : "") + "Search indices " + state.low + " to " + state.high + "." };
}

export function dispatchJob(m, s, id) {
  const job = readyJobs(m, s)[0];
  if (id !== job.id) {
    if (m.jobs[id]?.release > s.clock) return { error: "That job has not arrived. Check the clock." };
    const rule = m.variant >= 3 ? cpuPolicy(m.variant).rule : ["shortest burst", "lowest priority number", "earliest deadline"][m.variant];
    return { error: "Check the ready jobs. Choose the " + rule +
      (m.variant ? ", then shortest burst and lowest ID." : ", then lowest ID.") };
  }
  const values = s.values.filter(j => j !== id);
  const end = s.clock + job.burst;
  const clock = values.length ? Math.max(end, Math.min(...values.map(j => m.jobs[j].release))) : end;
  const wait = s.clock - job.release;
  return { state: { ...s, values, ids: values.map(String), clock, wait: s.wait + wait, missed: s.missed + Number(end > job.deadline),
    output: [...s.output, id] },
    message: "J" + id + " ran from " + s.clock + " to " + end + " ms after waiting " + wait + " ms." +
      (clock > end ? " CPU idle until " + clock + " ms." : "") };
}
