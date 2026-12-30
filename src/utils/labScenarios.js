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
      if (m.variant >= 4) {
        const pair = m.id === "stack" ? "liftPair" : "rotatePair";
        const doubles = history.filter(({ action }) => action[0] === pair);
        const linked = m.id === "queue" && m.variant === 5
          ? doubles.filter(step => step.state.output.length % 2 === 0).length : 0;
        return {
          prompt: "How many individual tags did you reposition? Exclude deliveries and arrivals. Count repeated moves of a tag separately.",
          data: history.length + " moves · " + output.length + " deliveries · " + doubles.length +
            " double moves" + (linked ? " · " + linked + " extra linked turns" : ""),
          hint: "Subtract deliveries. Add one extra tag per double move and one for each linked turn.",
          answer: history.length - output.length + doubles.length + linked,
        };
      }
      const action = m.id === "stack" ? "transfer moves" : m.variant === 1 ? "diversions" : "rotation moves";
      return {
        prompt: "How many " + action + " did you make?",
        data: history.length + " operations · " + output.length + " deliveries",
        hint: "Each move either delivers one item or repositions one. Subtract deliveries from the total.",
        answer: history.length - output.length,
      };
    }
    case "sorting": {
      if (m.variant === 5) {
        const cross = history.filter(({ action: [, a, b] }) => Math.abs(a - b) === 1).length;
        return {
          prompt: "A lane swap costs 2 energy units and a crossover costs 5. What was the total energy used?",
          data: history.length + " swaps in total · " + cross + " crossovers",
          hint: "Charge 2 for every swap, then add 3 for each crossover.",
          answer: history.length * 2 + cross * 3,
        };
      }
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
      if (m.variant === 5) {
        const hops = 2 * m.size + Math.floor(m.size / 2);
        return {
          prompt: "Start at station " + m.goal[index] + ". Which station number do you reach after " + hops + " hops?",
          data: "Ring of " + m.size + " · " + m.goal.join(" → ") + " ↺",
          hint: "Remove complete laps, then count the remaining arrows from the starting station.",
          answer: m.goal[(index + hops) % m.size],
        };
      }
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
      if (m.variant === 3 || m.variant === 5) return {
        prompt: "What was J" + job.id + "’s slack in ms at dispatch? Use a negative number if it was already too late.",
        data: "Arrived at " + job.release + " ms · Waited " + (start - job.release) + " ms · Burst " +
          job.burst + " ms · Deadline " + job.deadline + " ms",
        hint: "Add arrival and waiting time to get dispatch time. Subtract dispatch time and burst from the deadline.",
        answer: job.deadline - state.clock,
      };
      return {
        prompt: "How long did J" + job.id + " wait before starting, in milliseconds?",
        data: "Arrival " + job.release + " ms · Burst " + job.burst + " ms · Completion " + state.clock + " ms",
        hint: "Subtract the burst duration from completion time, then subtract arrival time.",
        answer: start - job.release,
      };
    }
    case "search": return m.variant === 5 ? {
      prompt: "A full scan costs 1 unit per key per request. Each binary probe costs 2 units. How many units did you save?",
      data: m.size + " keys · " + m.goal.length + " requests · " + output.length + " probes",
      hint: "Subtract twice the probe count from the cost of scanning every key on every request.",
      answer: m.size * m.goal.length - 2 * output.length,
    } : {
      prompt: "How many probes did you save against checking every key once for each request?",
      data: m.size + " keys · " + m.goal.length + " requests · " + output.length + " probes",
      hint: "Multiply the array size by the number of requests, then subtract the number of probes.",
      answer: m.size * m.goal.length - output.length,
    };
    case "networks": return m.variant === 5 ? {
      prompt: "Each scan adds 3 ms and each hop adds 2 ms on top of cable latency. How many ms did this delivery take?",
      data: state.path.join(" → ") + " · Cable latency " + state.cost + " ms · " + (m.goal.length - 1) + " scans",
      hint: "Count the arrows for hops, including repeated links. Add both overheads to the recorded cable latency.",
      answer: state.cost + 2 * (state.path.length - 1) + 3 * (m.goal.length - 1),
    } : {
      prompt: "At the same costs in both directions, what is the round trip cost including 2 extra units per hop each way?",
      data: state.path.join(" → ") + " · Outbound cost " + state.cost,
      hint: "Count links, add twice that count to the outbound cost, then double the result.",
      answer: 2 * (state.cost + 2 * (state.path.length - 1)),
    };
  }
}
