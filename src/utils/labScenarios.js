// The variant on each stage picks its mission rules. The final question uses
// the learner's actual history, including equivalent shortest paths.
export const labScenarios = {
  airport: {
    title: "Airport rush", seed: 11,
    brief: "Clear the baggage belts, load cargo, then restore the shuttle.",
    stages: [
      ["queue", "Clear the belts", "A delayed transfer flight just landed.", 2],
      ["stack", "Recover the freight", "The second loading dock is closed.", 1],
      ["sorting", "Balance the hold", "Load the heaviest freight first.", 1],
      ["linked", "Reconnect the shuttle", "The shuttle must return to its first stop.", 0],
    ],
  },
  center: {
    title: "Data center", seed: 23,
    brief: "Run jobs, locate records and deliver the results through a gateway.",
    stages: [
      ["cpu", "Drain the job queue", "Reduce waiting time as new work arrives.", 0],
      ["search", "Find the first event", "Repeated timestamps may hide an earlier record.", 1],
      ["networks", "Route the response", "Send the reply through the required relay.", 1],
    ],
  },
  port: {
    title: "Night shift", seed: 37,
    brief: "Prepare two docks, clear standby and reverse the metro for closing time.",
    stages: [
      ["sorting", "Separate the tags", "Both docks share a conveyor.", 2],
      ["stack", "Dispatch to both docks", "Check the destination of each tag.", 2],
      ["queue", "Clear standby", "Board the last departure of the night.", 1],
      ["linked", "Reverse the metro", "Run the return service.", 2],
    ],
  },
  relay: {
    title: "Relay outage", seed: 53,
    brief: "Rebuild a line, prioritize jobs and relay the latest readings.",
    stages: [
      ["linked", "Remove the loop", "The service line must terminate.", 1],
      ["cpu", "Process urgent jobs", "Watch for newly released work.", 1],
      ["search", "Locate the last reading", "Find the latest entry for each key.", 2],
      ["networks", "Restore both relays", "The packet needs two scans.", 2],
    ],
  },
};

export function stageQuestion(m, history) {
  const state = history.at(-1).state;
  const { output } = state;
  switch (m.id) {
    case "queue":
    case "stack": {
      const action = m.id === "stack" ? "transfers" : m.variant === 1 ? "diversions" : "rotations";
      return {
        prompt: "How many " + action + " did you make?",
        data: history.length + " operations · " + output.length + " deliveries",
        hint: "Each move either delivers one item or repositions one. Subtract deliveries from the total.",
        answer: history.length - output.length,
      };
    }
    case "sorting": {
      const initial = m.initial.values;
      return {
        prompt: "How many tags started to the right of " + initial[0] + " but belong before it in the final order?",
        data: "Initial order · " + initial.join(", "),
        hint: "Count the entries before the first original tag in the target order. Start counting at zero.",
        answer: m.goal.indexOf(initial[0]),
      };
    }
    case "linked": {
      const index = Math.floor(m.size * .65);
      return {
        prompt: "Starting at the head, how many hops reach " + m.goal[index] + (m.circular ? " on the second lap?" : "?"),
        data: "Repaired route · " + m.goal.join(" → ") + (m.circular ? " ↺" : " → null"),
        hint: "The head takes zero hops. Count one per arrow." + (m.circular ? " Add one full lap of " + m.size + " hops." : ""),
        answer: index + (m.circular ? m.size : 0),
      };
    }
    case "cpu": {
      const job = m.jobs[output.at(-1)];
      const start = state.clock - job.burst;
      return {
        prompt: "How long did J" + job.id + " wait before starting, in milliseconds?",
        data: "Arrival " + job.release + " ms · Burst " + job.burst + " ms · Completion " + state.clock + " ms",
        hint: "Subtract the burst duration from completion time, then subtract arrival time.",
        answer: start - job.release,
      };
    }
    case "search": return {
      prompt: "How many probes did you save against checking every key once for each request?",
      data: m.size + " keys · " + m.goal.length + " requests · " + output.length + " probes",
      hint: "Multiply the array size by the number of requests, then subtract the number of probes.",
      answer: m.size * m.goal.length - output.length,
    };
    case "networks": return {
      prompt: "If the return trip uses the same links, what is the round trip cost including 2 extra units per hop in each direction?",
      data: state.path.join(" → ") + " · Outbound cost " + state.cost,
      hint: "Count links, add twice that count to the outbound cost, then double the result.",
      answer: 2 * (state.cost + 2 * (state.path.length - 1)),
    };
  }
}
