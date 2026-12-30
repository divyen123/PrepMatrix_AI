import { buildMesh, routeFrom } from "./labMesh.js";
import { linkId } from "./routingLab.js";

export const advancedSystemNames = {
  cpu: ["Slack watch", "Aging queue", "Emergency override"],
  networks: ["Return relay", "Storm reroute", "Blackout recovery"],
};

const policies = [
  {
    topic: "Least slack first", rule: "lowest slack",
    task: "Keep the satellite feed live. Pick the ready job with the least slack, even when slack is negative.",
    hint: "Slack = deadline − clock − burst. Subtract each ready job’s burst from the time left.",
    lesson: "Slack measures how long a job can wait and still meet its deadline. A negative value means it is already too late.",
  },
  {
    topic: "Highest response ratio", rule: "highest response ratio",
    task: "Give waiting jobs a fair turn. Pick the largest response ratio among ready jobs. Compare exact fractions.",
    hint: "Wait = clock − arrival. Compare (wait + burst) / burst. Longer waits increase a job’s ratio.",
    lesson: "The response ratio increases as a job waits. Dividing by its burst balances waiting time against the length of the job.",
  },
  {
    topic: "Emergency override", rule: "lowest slack if any slack ≤ 2 ms, otherwise highest response ratio",
    task: "Run the emergency desk. If any ready job has at most 2 ms of slack, run the one with the least slack. Otherwise use the highest response ratio.",
    hint: "Check slack = deadline − clock − burst first. If every ready job has more than 2 ms, compare (clock − arrival + burst) / burst.",
    lesson: "Rechecking the deadline threshold at every dispatch allows urgent work to interrupt a fairness policy between bursts.",
  },
];

export const cpuPolicy = variant => policies[variant - 3];
const slack = (job, clock) => job.deadline - clock - job.burst;

// Lower rank runs first. The emergency domain ends at 2 and all ratio ranks
// sit strictly above it. Lower burst and then lower job ID resolve ties.
export function cpuRank(variant, job, clock) {
  const left = slack(job, clock);
  if (variant === 3 || (variant === 5 && left <= 2)) return left;
  return 3 + job.burst / (clock - job.release + job.burst);
}

export function cpuReason(variant, job, clock) {
  const left = slack(job, clock);
  if (variant === 3 || (variant === 5 && left <= 2)) {
    return "J" + job.id + " has the least slack. " + job.deadline + " − " + clock + " − " + job.burst + " = " + left + " ms.";
  }
  return (variant === 5 ? "No emergency. " : "") + "J" + job.id + " has a top ratio of (" +
    (clock - job.release) + " + " + job.burst + ") / " + job.burst + ". Break ties by shorter burst, then ID.";
}

export function advancedScheduler(m, n, random) {
  const jobs = {};
  const values = Array.from({ length: n }, (_, i) => i + 1);
  let release = 0;
  for (const id of values) {
    if (id > 4) release += 2 + random(6);
    const burst = 2 + random(11);
    const deadline = release + burst + 5 + random(6 * n);
    jobs[id] = { id, burst, release, deadline };
  }
  // The first short dispatch brings J2 across the threshold. The boss always
  // exercises both policies, including on the smallest custom board.
  if (m.variant === 5) {
    jobs[1].burst = 2;
    jobs[2].burst = 10;
    jobs[2].deadline = 14;
  }
  const policy = cpuPolicy(m.variant);
  return {
    jobs, initial: { values, clock: 0, wait: 0, missed: 0 }, goal: [], commands: { dispatch: ["job"] },
    topic: policy.topic, task: policy.task + " Break ties by shorter burst, then lower ID.",
    gesture: policy.hint, hint: policy.hint, lesson: policy.lesson,
  };
}

function newPhase(links, base, backbone, random, blackout) {
  const next = {};
  for (const [id, edge] of Object.entries(links)) {
    const cost = 1 + (edge.cost + random(8)) % 9;
    next[id] = { up: base[id].up, cost };
  }
  if (blackout) {
    // Preserve a spanning tree through every outage. Outages outside the
    // tree rotate, so previously lost links can also come back online.
    const candidates = Object.keys(next).filter(id => !backbone.has(id));
    for (const id of candidates) next[id].up = true;
    const count = Math.ceil(candidates.length / 3);
    for (let k = 0; k < count; k++) next[candidates.splice(random(candidates.length), 1)[0]].up = false;
    if (Object.keys(next).every(id => next[id].up === links[id].up)) {
      next[candidates[0]].up = false;
    }
  }
  return next;
}

export function advancedNetwork(m, n, random) {
  const { nodes, links, layout, groups } = buildMesh(n, random, m.hard ? 4 : 2);
  const source = nodes[0], destination = nodes.at(-1);
  const scans = m.variant;
  const goal = [];
  // Interleave distant columns and avoid consecutive repeats on small meshes.
  const middle = groups.slice(1, -1);
  for (let i = 0; i < scans; i++) {
    const depth = Math.floor(i / 2) % Math.ceil(middle.length / 2);
    const column = middle[i % 2 ? depth : middle.length - 1 - depth];
    const options = column.filter(node => !goal.includes(node));
    const pool = options.length ? options : column.filter(node => node !== goal.at(-1));
    goal.push(pool[random(pool.length)]);
  }
  goal.push(destination);
  const initial = { values: [], path: [source], cost: 0, links, nodes, layout, active: source, leg: 0, legStart: 0 };
  let phases;
  if (m.variant >= 4) {
    const backbone = new Set();
    groups.forEach((group, i) => {
      if (i) backbone.add(linkId(groups[i - 1][0], group[0]));
      for (let j = 1; j < group.length; j++) backbone.add(linkId(group[j - 1], group[j]));
    });
    phases = [links];
    for (let k = 0; k < scans; k++) phases.push(newPhase(phases.at(-1), links, backbone, random, m.variant === 5));
  }
  const { route, cost } = routeFrom(initial, goal, phases);
  const change = ["Cables and costs stay fixed.", "All costs change after each scan.", "Outages and costs change after each scan."][m.variant - 3];
  return { initial, goal, source, destination, route, limit: cost, phases,
    topic: n + " routers · " + scans + " scans",
    task: "Deliver to " + destination + " at minimum cost. Scan " + goal.slice(0, -1).join(" → ") +
      " in order. You may revisit routers after a scan. " + change,
    gesture: "Follow the highlighted stop. " + change,
    hint: "Optimize each leg separately. Reserve " + destination + " for delivery and check live costs before planning the next leg.",
    lesson: "The order of scans fixes each leg’s start and finish. Adding its shortest live paths minimizes the whole journey." };
}
