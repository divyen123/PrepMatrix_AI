// All jobs use integer milliseconds. Assign IDs independently of arrival order
// so reading the release time matters even on the FCFS board.
export function generateJobs(count, random) {
  let release = 0;
  const rows = [];
  for (let i = 0; i < count; i++) {
    if (i === 2) release = 1 + random(2);
    else if (i > 2) release += 1 + random(4);
    // Two jobs start ready. The first new arrival interrupts both shortest
    // remaining time and earliest deadline first, even on the smallest board.
    const burst = i === 0 ? 8 + random(2) : i === 1 ? 5 + random(2) : i === 2 ? 1 + random(2) : 2 + random(6);
    const deadline = release + burst + (i === 2 ? 1 : 4 + random(count * 3));
    rows.push({ release, burst, deadline, priority: 1 + random(5) });
  }
  for (let i = rows.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows.map((row, i) => ({ id: i + 1, ...row }));
}

const policies = {
  sjf: {
    label: "SJF · Shortest job first",
    rule: "Shortest burst wins, then earlier arrival and lower ID.",
    prompt: "Which ready job has the shortest burst?",
    compare: (a, b) => a.burst - b.burst,
    reason: job => "shortest burst at " + job.burst + " ms",
  },
  fcfs: {
    label: "FCFS · First come, first served",
    rule: "Run in arrival order, breaking ties by lower ID.",
    prompt: "Which waiting job arrived first?",
    compare: (a, b) => a.release - b.release,
    reason: job => "earliest arrival at " + job.release + " ms",
  },
  rr: {
    label: "RR · Round robin",
    rule: "Use arrival order, then lower ID. After each slice, requeue unfinished jobs behind new arrivals.",
    prompt: "Who gets the next time slice?",
  },
  srtf: {
    label: "SRTF · Shortest remaining time first",
    rule: "Least time left wins, then earlier arrival and lower ID.",
    prompt: "Which ready job has the least time left?",
    preempt: true,
    compare: (a, b) => a.remaining - b.remaining,
    reason: job => "shortest remaining time at " + job.remaining + " ms",
  },
  priority: {
    label: "Priority scheduling",
    rule: "Lowest priority number wins, then earlier arrival and lower ID.",
    prompt: "Which ready job has the highest priority?",
    compare: (a, b) => a.priority - b.priority,
    reason: job => "highest priority at P" + job.priority,
  },
  hrrn: {
    label: "HRRN · Highest response ratio next",
    rule: "Maximize (wait + burst) / burst, then prefer earlier arrival and lower ID.",
    prompt: "Which job has the highest response ratio?",
    // Compare wait / burst as fractions to avoid rounding tied ratios.
    compare: (a, b, clock) => (clock - b.release) * a.burst - (clock - a.release) * b.burst,
    reason: (job, clock) => {
      const wait = clock - job.release;
      return "highest ratio (" + wait + " + " + job.burst + ") / " + job.burst;
    },
  },
  edf: {
    label: "EDF · Earliest deadline first",
    rule: "Earliest deadline wins, then earlier arrival and lower ID.",
    prompt: "Which ready job is due first?",
    preempt: true,
    compare: (a, b) => a.deadline - b.deadline,
    reason: job => "earliest deadline at " + job.deadline + " ms",
  },
};

function explain(policy, job, ready, start) {
  const name = "J" + job.id;
  if (!policy.compare) return name + " is at the front of the ready queue.";
  const ties = ready.filter(other => other !== job && policy.compare(job, other, start) === 0);
  let reason = name + " has the " + policy.reason(job, start) + ".";
  if (ties.length) {
    reason += ties.some(other => other.release === job.release) ? " Lower ID breaks the tie." : " Earlier arrival breaks the tie.";
  }
  return reason;
}

function schedule(algorithm, jobs, quantum = 3) {
  const policy = policies[algorithm];
  const rr = algorithm === "rr";
  if (rr && (!Number.isInteger(quantum) || quantum < 1)) throw new RangeError("Use a positive integer for the time slice.");
  const tasks = jobs.map(job => ({ ...job, remaining: job.burst }));
  const pending = tasks.slice().sort((a, b) => a.release - b.release || a.id - b.id);
  const ready = [], timeline = [], steps = [];
  let clock = 0, wait = 0, missed = 0;
  function admit() {
    while (pending.length && pending[0].release <= clock) ready.push(pending.shift());
  }
  function snapshot() {
    const values = tasks.filter(job => job.remaining > 0).map(job => job.id);
    const index = job => values.indexOf(job.id);
    return {
      algorithm, clock, wait, missed, values, ids: values.map(String),
      ...(rr ? { quantum } : {}),
      jobs: Object.fromEntries(tasks.map(job => [job.id, { ...job }])),
      timeline: timeline.slice(), ready: ready.map(job => job.id),
      active: ready.map(index), dim: pending.map(index),
    };
  }
  while (pending.length || ready.length) {
    if (!ready.length && clock < pending[0].release) {
      timeline.push({ id: 0, start: clock, end: pending[0].release });
      clock = pending[0].release;
    }
    admit();
    // Queue order already resolves ties. Keep the winning rank separate
    // from the queue shown to the student.
    const job = rr ? ready[0] : ready.reduce((best, other) =>
      policy.compare(other, best, clock) < 0 ? other : best);
    const nextEvent = policy.preempt && pending.length ? pending[0].release : Infinity;
    const end = Math.min(clock + job.remaining, nextEvent, rr ? clock + quantum : Infinity);
    const frame = snapshot();
    const key = id => "item:" + frame.values.indexOf(id);
    steps.push({
      ...frame,
      title: rr ? "Time slice · " + quantum + " ms" : policy.preempt ? "Check arrivals" : "Dispatch",
      prompt: policy.prompt, why: explain(policy, job, ready, clock),
      action: key(job.id), choices: frame.ready.map(id => ({ id: key(id), label: "J" + id })),
    });
    timeline.push({ id: job.id, start: clock, end });
    job.remaining -= end - clock;
    ready.splice(ready.indexOf(job), 1);
    for (const other of tasks) {
      if (other !== job && other.remaining) wait += Math.max(0, end - Math.max(other.release, clock));
    }
    clock = end;
    if (!job.remaining) missed += Number(end > job.deadline);
    // A job arriving exactly on the slice boundary joins before the
    // preempted RR job. SRTF and EDF retain the original arrival order.
    else if (!rr) {
      ready.push(job);
      ready.sort((a, b) => a.release - b.release || a.id - b.id);
    }
    admit();
    if (rr && job.remaining) ready.push(job);
  }
  steps.push({
    ...snapshot(), title: "All jobs complete", prompt: "CPU idle",
    why: jobs.length + " jobs finished in " + clock + " ms.",
  });
  return steps;
}

export const cpuAlgorithms = Object.fromEntries(Object.entries(policies).map(([key, policy]) => [key, {
  label: policy.label,
  rule: policy.rule,
  complexity: policy.preempt || key === "rr" ? "Preemptive" : "Non-preemptive",
  build: (jobs, quantum) => schedule(key, jobs, quantum),
}]));
