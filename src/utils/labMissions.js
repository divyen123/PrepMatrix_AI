import { buildAssignment, dispatchJob, freightMove, nextFreightMove, readyJobs, searchDecision, searchMove } from "./labAssignments.js";
import { routeFrom } from "./labMesh.js";
import { advancedMove, arrayMoveError } from "./labAdvancedArrays.js";
import { INITIAL_LINKS, linkId, routingFrames } from "./routingLab.js";

// Operation arities are shared by the board, the editor and the replay validator.
export const SUBJECTS = {
  stack: {
    title: "Stack", game: "Cargo tower", topic: "Last in, first out", model: "stack",
    task: "Dispatch every crate in the requested order. Push loads the next arrival. Pop ships the top crate.",
    gesture: "Tap the top crate to ship it, or an empty slot to load.",
    flatGesture: "Push the next crate or pop the top crate.",
    commands: { push: [], pop: [] },
    hint: "A new arrival blocks everything below it. Compare the top crate with the next delivery.",
    lesson: "Only the top crate is accessible. Each push and pop takes constant time.",
  },
  queue: {
    title: "Queue", game: "Baggage claim", topic: "First in, first out", model: "queue",
    task: "Deliver bags in ticket order. Take the front bag or rotate it to the rear.",
    gesture: "Tap the front bag to deliver it. Drag it to the rear to rotate.",
    flatGesture: "Take the front bag or rotate it to the rear.",
    commands: { take: [], rotate: [] },
    hint: "A rotation is a dequeue followed by an enqueue of the same item.",
    lesson: "Serving the front preserves arrival order. A rotation sends one item behind everyone else.",
  },
  linked: {
    title: "Linked list", game: "Railway repair", topic: "Next pointers", model: "linked",
    task: "Reconnect the carriages in ascending order. Start at the head, visit each once and end at null.",
    gesture: "Drag from one car to another, or tap a source and destination.",
    flatGesture: "Choose a source and destination to change a pointer.",
    commands: { connect: ["value", "next"] },
    hint: "Follow the arrows from the head. A dim carriage is unreachable. Link a detached car to its successor first.",
    lesson: "Changing one next pointer can disconnect a whole chain. A traversal must reach every car and then stop.",
  },
  sorting: {
    title: "Sorting", game: "Sorting arena", topic: "Swap cost", model: "sorting",
    task: "Sort the cargo by height, lowest to highest. Try to use the fewest swaps.",
    gesture: "Drag a bar onto another or select two bars to swap.",
    flatGesture: "Choose two values to swap.",
    commands: { swap: ["i", "j"] },
    hint: "Look for the first position with the wrong value. Move the right bar into that position.",
    lesson: "With distinct keys, placing the correct value at the first mismatch shortens a permutation cycle by one.",
  },
  networks: {
    title: "Networks", game: "Packet rescue", topic: "Least-cost routing", model: "routing",
    task: "Guide the packet from A to D at the lowest total cost. A dashed cable is offline.",
    gesture: "Choose a connected router or cable for the next hop.",
    flatGesture: "Choose a connected router for the next hop.",
    commands: { hop: ["router"] },
    hint: "Add the costs on each path. The route with the fewest hops may still be more expensive.",
    lesson: "Dijkstra’s algorithm repeatedly settles the reachable router with the smallest known cost.",
  },
  search: {
    title: "Binary search", game: "Signal search", topic: "Halving a search interval", model: "sorting",
    task: "Find the target by probing the middle of the active range. Use the lower middle for an even count.",
    gesture: "Select the bar at the middle index to test it.",
    commands: { probe: ["index"] },
    hint: "Average the low and high indices and round down. After each miss, discard the half that cannot hold the target.",
    lesson: "Sorted values let one comparison eliminate roughly half the candidates. The search takes O(log n) time.",
  },
  cpu: {
    title: "CPU", game: "CPU dispatch", topic: "Shortest job first", model: "cpu",
    task: "All jobs arrive at time zero. Run each to completion in shortest-job-first order. Values are burst times in ms.",
    gesture: "Choose the shortest waiting job to dispatch it.",
    commands: { run: ["burst"] },
    hint: "Each waiting job waits for the full duration of the next burst. Which choice adds the least wait?",
    lesson: "With all durations known at time zero, shortest job first minimizes the average waiting time.",
  },
};

const ascending = (a, b) => a - b;
const indices = values => values.map((_, i) => i);
const equal = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);
export const sequence = items => items.join(" → ");
const last = a => a[a.length - 1];

export function traversal(state) {
  const visited = [];
  let i = 0;
  while (i != null && !visited.includes(i)) {
    visited.push(i);
    i = state.next[i];
  }
  return { visited, repeat: i, cycle: i != null, path: visited.map(j => state.values[j]) };
}

// Code exercises keep their small, reproducible inputs. Play, Challenge and
// guided walkthroughs request a named assignment and a variable board size.
export function makeMission(id, seed = 0, hard = false, options = null) {
  let n = seed >>> 0;
  function random(max) {
    n = (1664525 * n + 1013904223) >>> 0;
    return Math.floor(n * max / 4294967296);
  }
  function shuffle(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  const sample = (count, base = 10) => shuffle(Array.from({ length: 80 }, (_, i) => base + i)).slice(0, count);
  const spec = SUBJECTS[id];
  const mission = { ...spec, id, seed, hard };
  if (options) {
    const board = buildAssignment(mission, options, { random, sample, shuffle });
    Object.assign(mission, board);
    const ids = board.initial.values.map((v, i) => String(id === "search" ? i : v));
    mission.initial = { ids, output: [], ...board.initial };
    return prepareMission(mission);
  }
  let values, goal, extra = {};
  if (id === "stack") {
    const all = seed || hard ? sample(hard ? 6 : 5) : [12, 29, 7, 35, 42];
    values = all.slice(0, 3);
    extra.arrivals = all.slice(3);
    const order = hard ? (random(2) ? [3, 2, 5, 4, 1, 0] : [2, 4, 3, 1, 5, 0]) : [2, 4, 3, 1, 0];
    goal = order.map(i => all[i]);
  } else if (id === "queue") {
    values = seed ? sample(hard ? 6 : 4) : [18, 43, 27, 6];
    goal = seed ? shuffle(values) : [43, 6, 18, 27];
    if (equal(goal, values)) goal.reverse();
  } else if (id === "linked") {
    values = seed || hard ? sample(hard ? 6 : 5).sort(ascending) : [12, 25, 31, 38, 54];
    goal = values;
    const next = indices(values).map(i => i + 1 < values.length ? i + 1 : null);
    const gaps = hard ? [1, 3 + random(2)] : [seed ? 1 + random(3) : 2];
    for (const i of gaps) {
      next[i - 1] = next[i];
      next[i] = null;
    }
    extra.next = next;
  } else if (id === "sorting" || id === "cpu") {
    values = seed ? sample(hard ? (id === "sorting" ? 7 : 6) : 5, 2)
      : id === "cpu" ? [8, 3, 12, 5, 2] : [42, 16, 72, 30, 61, 9];
    goal = values.slice().sort(ascending);
    if (equal(goal, values)) values.reverse();
    if (id === "sorting" && hard) {
      mission.adjacent = true;
      mission.task = "Sort the cargo from lowest to highest using only adjacent swaps.";
      mission.hint = "Swap adjacent bars that are out of order. Each such swap removes one inversion.";
      mission.lesson = "Each adjacent swap of an inverted pair removes one inversion. The initial inversion count is the minimum swap count.";
    }
  } else if (id === "search") {
    values = seed ? sample(hard ? 8 : 7).sort(ascending) : [9, 14, 26, 34, 45, 53, 71];
    const index = seed ? (hard ? [0, 2, 4, 7][random(4)] : [0, 2, 4, 6][random(4)]) : 4;
    goal = [values[index]];
    extra = { low: 0, high: values.length - 1 };
  } else {
    const links = {};
    for (const [key, link] of Object.entries(INITIAL_LINKS)) links[key] = { ...link, cost: seed ? 1 + random(9) : link.cost };
    if (hard) links[["AB", "AC", "BD", "CD", "BC"][random(5)]].up = false;
    const answer = last(routingFrames(links));
    mission.route = answer.path;
    mission.limit = answer.cost;
    mission.source = "A";
    mission.destination = "D";
    goal = [mission.destination];
    values = [];
    extra = { path: ["A"], cost: 0, links, nodes: ["A", "B", "C", "D"], leg: 0, legStart: 0, active: "A" };
  }
  mission.initial = { values, ids: values.map(String), output: [], ...extra };
  mission.goal = goal;
  return prepareMission(mission);
}

function prepareMission(mission) {
  mission.solution = solve(mission);
  mission.budget = mission.solution.length;
  return mission;
}

export function solved(m, s) {
  switch (m.id) {
    case "linked": {
      const walk = traversal(s);
      return equal(walk.path, m.goal) && (m.circular ? walk.repeat === 0 : !walk.cycle);
    }
    case "sorting": return equal(s.values, m.goal);
    case "networks": return s.leg === m.goal.length && s.cost === m.limit;
    case "cpu": return m.jobs ? !s.values.length : equal(s.output, m.goal);
    case "search": return s.results ? s.results.length === m.goal.length : last(s.output) === m.goal[0];
    default: return equal(s.output, m.goal);
  }
}

export function suggestedMove(m, s) {
  const { values, output } = s;
  if (solved(m, s)) return null;
  if (s.split != null) return nextFreightMove(m, s);
  if (m.jobs) return ["dispatch", readyJobs(m, s)[0].id];
  if (s.probe != null) return [searchDecision(m, s)];
  if (m.variant >= 3 && (m.id === "linked" || m.id === "sorting")) return advancedMove(m, s);
  const target = m.goal[output.length];
  switch (m.id) {
    case "stack": return last(values) === target ? ["pop"] : s.arrivals.includes(target) ? ["push"] : null;
    case "queue": return [values[0] === target ? "take" : "rotate"];
    case "linked": {
      for (let i = values.length - 1; i >= 0; i--) {
        const next = m.goal[i + 1] ?? (m.circular ? m.goal[0] : null);
        if ((values[s.next[values.indexOf(m.goal[i])]] ?? null) !== next) return ["connect", m.goal[i], next];
      }
      return null;
    }
    case "sorting": {
      if (m.adjacent) {
        const i = values.findIndex((v, j) => v > values[j + 1]);
        return ["swap", i, i + 1];
      }
      const i = values.findIndex((v, j) => v !== m.goal[j]);
      return ["swap", i, values.indexOf(m.goal[i])];
    }
    case "search": return ["probe", Math.floor((s.low + s.high) / 2)];
    case "cpu": return ["run", Math.min(...values)];
    case "networks": {
      const remaining = routeFrom(s, m.goal, m.phases);
      if (remaining && s.cost + remaining.cost === m.limit) return ["hop", remaining.route[1]];
      return undefined;
    }
  }
}

// Validate every operation against the previous snapshot, including those
// produced by student programs. Neither the renderer nor the sandbox awards XP.
export function applyMove(m, s, action) {
  if (solved(m, s)) return { error: "Objective reached. Remove the extra operation." };
  if (!Array.isArray(action) || typeof action[0] !== "string" || !Object.hasOwn(m.commands, action[0]) ||
      action.length !== m.commands[action[0]].length + 1) return { error: "Check the command name and number of arguments." };
  const [command, a, b] = action;
  if (s.split != null) return freightMove(m, s, command, a);
  if (s.results) return searchMove(m, s, command, a);
  if (m.jobs) return dispatchJob(m, s, a);
  const { values, output } = s;
  const target = m.goal[output.length];
  const state = { ...s, values: values.slice(), output: output.slice() };
  const index = i => Number.isInteger(i) && i >= 0 && i < values.length;
  let message;
  switch (command) {
    case "push": {
      if (!s.arrivals.length) return { error: "No more crates are waiting." };
      const value = s.arrivals[0];
      state.arrivals = s.arrivals.slice(1);
      state.values.push(value);
      message = "Loaded " + value + " on top.";
      break;
    }
    case "pop":
    case "take": {
      const value = command === "pop" ? state.values.pop() : state.values.shift();
      if (value == null) return { error: "Nothing to remove. Load the next arrival." };
      if (value !== target) return { error: "That delivers " + value + ". The next ticket is " + target + "." };
      state.output.push(value);
      message = "Delivered " + value + ".";
      break;
    }
    case "rotate":
      state.values.push(state.values.shift());
      message = "Moved " + values[0] + " to the rear.";
      break;
    case "connect": {
      const i = values.indexOf(a), j = b === null ? null : values.indexOf(b);
      if (i < 0 || j === -1 || i === j) return { error: "Choose two different nodes or set the next pointer to null." };
      if (s.next[i] === j) return { error: "That connection already exists." };
      const error = m.variant >= 3 && arrayMoveError(m, s, a, b);
      if (error) return { error };
      state.next = s.next.slice();
      state.next[i] = j;
      const walk = traversal(state);
      message = a + " → " + (b ?? "null") + ". " + walk.visited.length + " of " + values.length + " reachable. " +
        (walk.cycle ? "Loop returns to " + values[walk.repeat] + "." : "Traversal ends at null.");
      break;
    }
    case "swap": {
      if (!index(a) || !index(b) || a === b) return { error: "Choose two different valid bar indices, starting at 0." };
      if (m.adjacent && Math.abs(a - b) !== 1) return { error: "Only neighboring bars can swap in this round." };
      const error = m.variant >= 3 && arrayMoveError(m, s, a, b);
      if (error) return { error };
      [state.values[a], state.values[b]] = [values[b], values[a]];
      message = "Swapped " + values[a] + " and " + values[b] + ".";
      break;
    }
    case "hop": {
      const from = last(s.path);
      const edge = typeof a === "string" && s.nodes.includes(a) && s.links[linkId(from, a)];
      if (!edge?.up || s.path.slice(s.legStart).includes(a) || from === m.destination) {
        return { error: "Select an unvisited neighbor on a live cable." };
      }
      if (a === m.destination && s.leg < m.goal.length - 1) return { error: "Scan " + m.goal[s.leg] + " before delivery." };
      Object.assign(state, { cost: s.cost + edge.cost, path: [...s.path, a], from, to: a, active: a });
      message = from + " → " + a + " added " + edge.cost + " to the route cost.";
      if (a === m.goal[s.leg]) {
        state.leg++;
        state.legStart = s.path.length;
        if (a !== m.destination) message += " Scan complete. Next stop " + m.goal[state.leg] + ".";
        if (m.phases?.[state.leg]) {
          state.links = m.phases[state.leg];
          message += m.variant === 5 ? " Costs and outages changed." : " Link costs updated.";
        }
      }
      break;
    }
    case "probe":
      if (a !== Math.floor((s.low + s.high) / 2)) return { error: "Select the lower midpoint of the remaining indices." };
      if (values[a] < m.goal[0]) state.low = a + 1;
      if (values[a] > m.goal[0]) state.high = a - 1;
      state.output.push(values[a]);
      message = values[a] + (values[a] === m.goal[0] ? " is the target." : values[a] < m.goal[0] ? " is too low. Search right." : " is too high. Search left.");
      break;
    case "run":
      if (a !== Math.min(...values)) return { error: "A shorter job is waiting. Compare the remaining burst times." };
      state.values.splice(values.indexOf(a), 1);
      state.output.push(a);
      message = "Completed a " + a + " ms job.";
      break;
  }
  state.ids = state.values.map(String);
  if (m.id === "stack" && !solved(m, state) && !state.arrivals.includes(m.goal[state.output.length]) &&
    last(state.values) !== m.goal[state.output.length]) message = "The next crate is blocked. Undo the last load.";
  if (m.id === "networks" && !solved(m, state) && (state.cost >= m.limit || a === m.destination)) message = "Over budget. Undo a hop and try another route.";
  return { state, message };
}

function solve(m) {
  let state = m.initial;
  const actions = [];
  if (m.id === "networks") return m.route.slice(1).map(id => ["hop", id]);
  while (!solved(m, state)) {
    const action = suggestedMove(m, state);
    const move = applyMove(m, state, action);
    if (!move.state || actions.length >= (m.size ? m.size * m.size + 4 * m.size : 64)) throw new Error("Unsolvable mission " + m.id);
    actions.push(action);
    state = move.state;
  }
  return actions;
}

export function boardFrame(m, state) {
  const { values } = state;
  const frame = { ...state, active: [] };
  if (m.id === "networks") return { ...state, stop: m.goal[state.leg] };
  if (state.split != null) {
    const indices = m.id === "stack" ? [state.split - 1, values.length - 1] : [0, state.split];
    frame.active = indices.filter((_, lane) => lane ? state.split < values.length : state.split > 0);
    return frame;
  }
  if (m.jobs) {
    frame.jobs = m.jobs;
    frame.variant = m.variant;
    frame.dim = indices(values).filter(i => m.jobs[values[i]].release > state.clock);
  }
  if (m.id === "stack" && values.length) frame.active = [values.length - 1];
  if (m.id === "queue" && values.length) frame.active = [0];
  if (m.id === "linked") {
    const { visited } = traversal(state);
    if (m.size) {
      frame.order = m.goal;
      frame.circular = m.circular;
    }
    frame.dim = indices(values).filter(i => !visited.includes(i));
    frame.active = visited;
  }
  if (m.id === "sorting") frame.sorted = indices(values).filter(i => values[i] === m.goal[i]);
  if (m.id === "search") {
    frame.dim = indices(values).filter(i => i < state.low || i > state.high);
    if (state.results) {
      if (state.probe != null) frame.active = [state.probe];
      if (state.candidate != null) frame.sorted = [state.candidate];
    } else if (state.output.length) frame.active = [values.indexOf(last(state.output))];
  }
  if (solved(m, state) && state.results) {
    frame.sorted = state.results.filter(i => i != null);
    frame.dim = indices(values).filter(i => !frame.sorted.includes(i));
  } else if (solved(m, state)) frame.sorted = indices(values).filter(i => m.id !== "search" || values[i] === m.goal[0]);
  return frame;
}
