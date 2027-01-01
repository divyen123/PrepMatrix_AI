import { shuffled } from "./liveRules.js";

// CPU control room: two cores, whole milliseconds and a 1 ms cost to interrupt.
export const SWITCH_COST = 1;
const QUANTUM = 3;
const districts = ["Hospital", "Harbor", "Metro", "Airport", "Stadium", "Water works", "University", "Data center", "Market", "Observatory"];
const find = (s, id) => s.jobs[id - 1];
export const waiting = s => s.jobs.filter(job => job.release <= s.clock && job.remaining && !s.plan.includes(job.id));
export const slack = (s, job) => job.deadline - s.clock - job.remaining;
export const isLate = (s, job) => job.done != null ? job.done > job.deadline : s.clock >= job.deadline;
const copy = s => ({ ...s, jobs: s.jobs.map(job => ({ ...job })), cores: s.cores.map(core => ({ ...core })), plan: s.plan.slice() });
const J = id => "J" + id;

const ranks = {
  edf: job => job.deadline,
  srtf: job => job.remaining,
  fcfs: job => job.release,
  hrrn: (job, clock) => -(clock - job.release + job.burst) / job.burst,
  sjf: job => job.burst,
  rr: job => job.queued,
};
export const policyRules = { edf: "Earliest due", srtf: "Least work left", hrrn: "Longest wait for its size", fcfs: "First to arrive" };
const order = (score, clock) => (a, b) => score(a, clock) - score(b, clock) || a.release - b.release || a.id - b.id;

// Fill idle cores first. Then interrupt the weakest running job if allowed.
function choose(s, { rule, interrupt = "never", urgent = 0, lateLast = false }) {
  const base = ranks[rule], plan = s.cores.map(core => core.job);
  const score = (job, clock) => {
    const spare = slack(s, job);
    if (lateLast && spare < 0) return 1e4 + base(job, clock);
    return urgent && spare >= 0 && spare <= urgent ? spare - 1e4 : base(job, clock);
  };
  const sort = order(score, s.clock), queue = s.jobs.filter(job => job.release <= s.clock && job.remaining && !plan.includes(job.id)).sort(sort);
  plan.forEach((id, i) => { if (!id && queue.length) plan[i] = queue.shift().id; });
  if (rule === "rr") s.cores.forEach((core, i) => { if (core.job && core.slice >= QUANTUM && queue.length) plan[i] = queue.shift().id; });
  while (rule !== "rr" && queue.length) {
    const weakest = plan.map(id => find(s, id)).sort(sort).at(-1), gap = score(weakest, s.clock) - score(queue[0], s.clock);
    const pressing = urgent && score(queue[0], s.clock) < -5e3 && score(weakest, s.clock) > -5e3;
    if (!(pressing || (interrupt === "always" ? gap > 0 : interrupt === "clear" && gap >= 3))) break;
    plan[plan.indexOf(weakest.id)] = queue.shift().id;
  }
  return plan;
}
const toActions = (s, plan) => plan.flatMap((job, core) => job && s.plan[core] !== job ? [{ type: "run", job, core }] : []);
const plain = { edf: ["edf", "always"], srtf: ["srtf", "always"], sjf: ["sjf"], hrrn: ["hrrn"], fcfs: ["fcfs"], rr: ["rr"] };
const bot = (key, name, title) => ({ name, title, decide(level, s) {
  const [rule, interrupt] = plain[key];
  if (!level.policyDesk) return toActions(s, choose(s, { rule, interrupt }));
  return s.policy ? [] : [{ type: "policy", policy: { rule, interrupt: interrupt ?? "never", urgent: 0, lateLast: false } }];
} });

export const combos = Object.keys(policyRules).flatMap(rule => ["never", "clear", "always"].flatMap(interrupt =>
  [0, 1, 2, 3].flatMap(urgent => [false, true].map(lateLast => ({ rule, interrupt, urgent, lateLast })))));

function dealJobs(random, count, { gap, slack: [low, high], from = 0, burst = [2, 7] }) {
  let release = from;
  return Array.from({ length: count }, (_, i) => {
    if (i > 1) release += random(gap) + Number(i === 2);
    const size = burst[0] + random(burst[1]);
    return { release, burst: size, deadline: release + size + low + random(high - low + 1) };
  });
}

const engine = {
  id: "cpu", title: "Control room", unit: "ms", pace: 1,
  levels: [
    { title: "Morning shift", autoPause: true, intro: "Two jobs are waiting. Put one on each core, then start the clock." },
    { title: "Night storm", autoPause: false, intro: "Ten districts need power tonight. Put a job on each core, then start the clock." },
    { title: "One policy", boss: true, boards: [9046503, 9767254, 12524910, 12556247, 15815295, 22270717, 25811798, 27942714, 28663465, 31828502, 36717074, 37845206], autoPause: false, policyDesk: true, intro: "Set one policy. It has to keep the city lit through three very different shifts." },
  ],
  help: [
    ["Drag a job onto a core, or tap the job and then the core.", "Dropping onto a busy core interrupts it and costs 1 ms. An idle core costs nothing.", "Finish each job before it's due, or its district goes dark."],
    ["Drag a job onto a core, or tap the job and then the core.", "Dropping onto a busy core interrupts it and costs 1 ms. An idle core costs nothing.", "Finish each job before it's due, or its district goes dark."],
    ["Choose the policy, then start the clock. You can't step in while it runs.", "Jobs 1 to 5 are long with little time to spare. Jobs 6 to 10 are short and crowded. Jobs 11 to 15 mix both.", "If a district goes dark, go back to 0 ms and change the policy."],
  ],
  deal(index, random) {
    const names = shuffled(districts, random);
    if (index < 2) return { jobs: dealJobs(random, [6, 10][index], { gap: 4, slack: [[3, 9], [2, 13]][index] }).map((job, i) => ({ id: i + 1, district: names[i], ...job })) };
    const jobs = [
      ...dealJobs(random, 5, { gap: 4, slack: [1, 6], burst: [4, 5] }),
      ...dealJobs(random, 5, { gap: 2, slack: [1, 9], burst: [1, 5], from: 22 }),
      ...dealJobs(random, 5, { gap: 3, slack: [1, 10], burst: [1, 9], from: 42 }),
    ].map((job, i) => ({ id: i + 1, district: names[i % 10], ...job }));
    const level = { jobs, policyDesk: true };
    const winners = combos.filter(policy => {
      let s = engine.act(level, engine.start(level), { type: "policy", policy }).state;
      while (!engine.done(level, s)) { s = engine.tick(level, s).state; if (s.jobs.some(job => isLate(s, job))) return false; }
      return true;
    });
    return winners.length && winners.length <= 20 ? { jobs, winners } : null;
  },
  fair(level, rivals) {
    const quick = Math.min(...rivals.map(r => r.result.wait)), fcfs = rivals.find(r => r.key === "fcfs").result;
    if (level.policyDesk) return !rivals[0].result.missed && rivals.slice(1).every(r => r.result.missed);
    return !rivals[0].result.missed && rivals[0].result.wait - quick >= 3 && fcfs.missed > level.index;
  },
  start: level => ({
    clock: 0, plan: [0, 0], policy: null,
    jobs: level.jobs.map(job => ({ ...job, remaining: job.burst, queued: job.release, done: null })),
    cores: [0, 1].map(() => ({ job: 0, switching: 0, slice: 0 })),
  }),
  blocked: (level, s) => level.policyDesk ? s.policy ? "" : "Choose a policy before you start the clock." :
    // Hold the clock when every job has arrived and nothing is running.
    s.jobs.some(job => job.remaining) && s.jobs.every(job => job.release <= s.clock) && !s.plan.some(Boolean) && !s.cores.some(core => core.job) ? "Every job has arrived. Give one to a core." : "",
  act(level, s, action) {
    if (action.type === "policy") {
      if (!level.policyDesk) return { error: "This shift is scheduled by hand." };
      if (s.clock) return { error: "The policy is locked while it runs. Restart to change it." };
      return { state: { ...s, policy: { ...action.policy } } };
    }
    if (level.policyDesk) return { error: "Your policy decides here. Change it before the clock starts." };
    const { job: id, core } = action, job = find(s, id), plan = s.plan.slice(), other = plan.indexOf(id);
    if (!job || job.release > s.clock) return { error: "That job has not arrived." };
    if (!job.remaining) return { error: "That job has finished." };
    if (other === core) return { state: s };
    // Changing your mind inside the same millisecond is free.
    if (other >= 0) plan[other] = s.cores[other].job === id ? plan[core] : s.cores[other].job;
    plan[core] = id;
    if (plan[0] && plan[0] === plan[1]) plan[1 - core] = 0;
    const replaced = s.cores[core].job;
    return { state: { ...s, plan }, event: { type: "assign", job: id, core },
      message: replaced && replaced !== id ? J(id) + " interrupts " + J(replaced) + " on core " + (core + 1) + ". The switch costs 1 ms." :
        J(id) + " runs on core " + (core + 1) + " for " + job.district + "." };
  },
  tick(level, previous) {
    const s = copy(previous), events = [], notes = [];
    if (s.policy) s.plan = choose(s, s.policy);
    const before = s.cores.map(core => core.job);
    s.cores.forEach((core, i) => {
      // An unfinished job stays on its core until another one replaces it.
      const id = s.plan[i] || core.job;
      if (id === core.job) return;
      core.switching = core.job ? SWITCH_COST : 0;
      core.slice = 0;
      core.job = id;
    });
    for (const id of before) if (id && !s.cores.some(core => core.job === id)) find(s, id).queued = s.clock + .5;
    s.clock++;
    for (const core of s.cores) {
      if (!core.job) continue;
      if (core.switching) { core.switching--; continue; }
      const job = find(s, core.job);
      job.remaining--;
      core.slice++;
      if (!job.remaining) { job.done = s.clock; core.job = 0; core.slice = 0; }
    }
    s.plan = s.cores.map(core => core.job);
    let stop = false, focus = null;
    for (const job of s.jobs) {
      if (job.done === s.clock) {
        const safe = job.done <= job.deadline;
        events.push({ type: "done", job: job.id, safe });
        notes.push(safe ? [J(job.id) + " finished. " + job.district + " stays lit.", "good"] : [J(job.id) + " finished late. " + job.district + " is on backup power.", "bad"]);
      }
      if (job.release === s.clock) { notes.push([J(job.id) + " arrived from " + job.district + ".", ""]); stop = true; }
      if (job.deadline === s.clock && job.done == null) {
        events.push({ type: "miss", job: job.id });
        notes.push([job.district + " went dark. " + J(job.id) + " missed its deadline.", "bad"]);
      }
    }
    const queue = waiting(s);
    if (s.plan.some(id => !id) && queue.length) stop = true;
    const edge = queue.filter(job => [0, 1].includes(slack(s, job))).sort((a, b) => slack(s, a) - slack(s, b))[0];
    if (edge && !s.policy) {
      focus = "job:" + edge.id;
      notes.push([J(edge.id) + " must start " + (slack(s, edge) ? "within 1 ms" : "now") + " to keep " + edge.district + " lit.", "warn"]);
    }
    return { state: s, events, notes, stop: stop && !s.policy, focus };
  },
  done: (level, s) => s.jobs.every(job => job.done != null),
  result(level, s) {
    let wait = 0, missed = 0;
    for (const job of s.jobs) {
      if (job.release > s.clock) continue;
      wait += (job.done ?? s.clock) - job.release - (job.burst - job.remaining);
      missed += Number(isLate(s, job));
    }
    return { missed, wait };
  },
  better: (a, b) => a.missed - b.missed || a.wait - b.wait,
  quiet: (level, s) => Boolean(s.policy) || (!waiting(s).length && !level.policyDesk),
  bots: {
    edf: bot("edf", "EDF", "Earliest deadline first"), srtf: bot("srtf", "SRTF", "Shortest remaining time first"), sjf: bot("sjf", "SJF", "Shortest job first"),
    hrrn: bot("hrrn", "HRRN", "Highest response ratio next"), fcfs: bot("fcfs", "FCFS", "First come, first served"), rr: bot("rr", "RR", "Round robin, 3 ms slices"),
    tuned: { name: "Tuned", title: "A policy tuned to all three shifts", levels: [2], decide: (level, s) => s.policy || s.clock ? [] : [{ type: "policy", policy: level.winners[0] }] },
  },
  gesture(level, s, from, to) {
    const [kind, id] = to.split(":"), held = from?.startsWith("job:") ? Number(from.slice(4)) : 0;
    if (level.policyDesk) return { error: "Your policy decides here. Set it in the panel." };
    if (kind === "core") return held ? { action: { type: "run", job: held, core: Number(id) } } : null;
    if (kind !== "job") return null;
    const core = s.plan.indexOf(Number(id));
    if (core >= 0) return held ? { action: { type: "run", job: held, core } } : null;
    return { select: to };
  },
  valid: (level, s, id) => waiting(s).some(job => "job:" + job.id === id),
  stats(level, s) {
    const dark = s.jobs.filter(job => isLate(s, job)).length;
    return [{ icon: "power", text: s.jobs.length - dark + " / " + s.jobs.length + " lit", bad: dark > 0 }, { icon: "wait", text: engine.result(level, s).wait + " ms waited" }];
  },
  goals: (level, result, rewinds) => {
    const goal = Math.ceil(level.best.result.wait * 1.1);
    const some = Math.ceil(level.jobs.length * .7);
    return [["Keep at least " + some + " districts lit", Boolean(result) && level.jobs.length - result.missed >= some], ["Keep all " + level.jobs.length + " districts lit", result?.missed === 0],
      level.policyDesk ? ["Win with your first policy", result?.missed === 0 && !rewinds] :
        ["Wait " + goal + " ms or less, no retries", Boolean(result) && !result.missed && result.wait <= goal && !rewinds]];
  },
  summary: (level, r) => [level.jobs.length - r.missed + " of " + level.jobs.length + " districts lit", r.wait + " ms of waiting in total."],
  columns: ["Lit", "Waiting"],
  cells: (level, r) => [level.jobs.length - r.missed + " / " + level.jobs.length, r.wait + " ms"],
  phrase(level, s, action) {
    if (action.type === "policy") return "use " + policyRules[action.policy.rule]?.toLowerCase();
    return "run J" + action.job + " on core " + (action.core + 1);
  },
  cost: (a, b) => b.missed > a.missed ? "That put " + (b.missed - a.missed === 1 ? "one more district" : b.missed - a.missed + " more districts") + " out of reach." : "That added " + (b.wait - a.wait) + " ms of waiting.",
  lanes(level, { states, acted }) {
    return [0, 1].map(c => ({ name: "Core " + (c + 1), cells: acted.map((s, t) => {
      const next = states[t + 1], was = s.cores[c], id = s.policy ? choose(s, s.policy)[c] : s.plan[c] || was.job;
      if (!id) return { kind: "idle", label: "", title: "Idle" };
      const switching = id === was.job ? was.switching : was.job ? SWITCH_COST : 0, job = find(next, id);
      return switching ? { kind: "switch", label: "", title: "Switching to " + J(id) } : { kind: t + 1 > job.deadline ? "bad" : "run", label: J(id), title: J(id) + " " + job.district };
    }) }));
  },
  marks: (level, s, all) => s.jobs.filter(job => all || job.release <= s.clock).map(job => ({ at: job.deadline, label: J(job.id), state: isLate(s, job) ? "bad" : job.done != null ? "good" : "" })),
  panel(level, s, selected) {
    if (level.policyDesk) return [{ title: "Your policy", note: s.clock ? "Running" : "Sets how every job is chosen", choices: [
      { label: "Run first", value: s.policy?.rule, options: Object.entries(policyRules), set: rule => engine.withPolicy(s, { rule }) },
      { label: "Interrupt a running job", value: s.policy?.interrupt, options: [["never", "Never"], ["clear", "If clearly better"], ["always", "If better at all"]], set: interrupt => engine.withPolicy(s, { interrupt }) },
      { label: "Jump the line with this little time to spare", value: s.policy?.urgent, options: [[0, "Off"], [1, "1 ms"], [2, "2 ms"], [3, "3 ms"]], set: urgent => engine.withPolicy(s, { urgent }) },
      { label: "Jobs that are already late", value: s.policy?.lateLast, options: [[false, "Keep their place"], [true, "Go last"]], set: lateLast => engine.withPolicy(s, { lateLast }) },
    ].map(choice => ({ ...choice, disabled: s.clock > 0 })) }];
    const queue = waiting(s).sort((a, b) => a.deadline - b.deadline || a.id - b.id), coming = s.jobs.filter(job => job.release > s.clock).length;
    return [{ title: "Waiting jobs", note: coming ? coming + " still to come" : "No more arrivals", head: ["Job", "", "Needs", "Due in", "Send to core"],
      empty: coming ? "Nobody is waiting. The next job will arrive soon." : "Every job has been sent to a core.",
      rows: queue.map(job => {
        const due = job.deadline - s.clock, spare = slack(s, job);
        return { key: job.id, id: "job:" + job.id, selected: selected === "job:" + job.id, tone: due <= 0 ? "lost" : spare <= 2 ? "hot" : spare <= 5 ? "warm" : "cool",
          cells: [J(job.id), job.district, job.remaining + " ms", due > 0 ? due + " ms" : "missed"],
          actions: [0, 1].map(core => ({ label: String(core + 1), action: { type: "run", job: job.id, core },
            aria: "Run J" + job.id + " on core " + (core + 1) + (s.cores[core].job && s.cores[core].job !== job.id ? ", interrupting J" + s.cores[core].job + ". The switch costs 1 ms" : "") })) };
      }) }];
  },
  withPolicy: (s, change) => ({ type: "policy", policy: { rule: "edf", interrupt: "never", urgent: 0, lateLast: false, ...s.policy, ...change } }),
  hover(level, s, from, to) {
    const core = to?.startsWith("core:") ? Number(to.slice(5)) : -1, held = Number(from.slice(4)), busy = s.cores[core]?.job;
    return core < 0 ? "" : busy && busy !== held ? "Drop to interrupt J" + busy + ". The switch costs 1 ms." : "Drop to run J" + held + " on core " + (core + 1) + ".";
  },
  prompt: selected => "Now choose a core for J" + selected.slice(4) + ".",
};
export default engine;
