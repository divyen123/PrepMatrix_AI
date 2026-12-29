// Each stage uses the same advanced board as today's challenge. Its follow-up
// question is computed from the actual assignment and the player's moves.
export const labScenarios = {
  airport: {
    title: "Airport rush",
    brief: "Clear check-in, load the cargo and reopen the airport rail line.",
    stages: [
      ["queue", "Check in the bags", "Send the bags to their flights before loading starts."],
      ["stack", "Load the aircraft", "Load the next flight without trapping a crate."],
      ["sorting", "Balance the cargo", "Reorder the freight by weight inside a narrow hold."],
      ["linked", "Reconnect the shuttle", "Restore the train that takes passengers to the gate."],
    ],
  },
  center: {
    title: "Data center",
    brief: "Schedule jobs, locate a record and deliver the result around a failed link.",
    stages: [
      ["cpu", "Drain the job queue", "Reduce waiting time before the next batch arrives."],
      ["search", "Find the record", "Locate the requested key in a sorted index."],
      ["networks", "Route the response", "Send the result back while one link is down."],
    ],
  },
};

export function stageQuestion(m, history) {
  const state = history.at(-1).state;
  const { output, values } = state;
  const deliveries = output.join(" → ");
  switch (m.id) {
    case "queue": return {
      prompt: "How many rotations did your conveyor make?",
      data: history.length + " operations · " + output.length + " bags delivered",
      hint: "Every action was either a delivery or a rotation. Subtract deliveries from all operations.",
      answer: history.filter(h => h.action[0] === "rotate").length,
    };
    case "stack": return {
      prompt: "What was the peak number of crates on the stack?",
      data: history.map(h => h.action[0]).join(" → "),
      hint: "Start with " + m.initial.values.length + " crates. Add one for Push and subtract one for Pop. Track the largest total.",
      answer: Math.max(m.initial.values.length, ...history.map(h => h.state.values.length)),
    };
    case "sorting": return {
      prompt: "How many smaller weights started to the right of the first crate?",
      data: "Initial weights · " + m.initial.values.join(", "),
      hint: "Count every weight below " + m.initial.values[0] + " after index zero. Each had to cross that crate.",
      answer: m.initial.values.filter(v => v < m.initial.values[0]).length,
    };
    case "linked": return {
      prompt: "How many links must you follow from the head to reach car " + values.at(-2) + "?",
      data: "Repaired line · " + values.join(" → "),
      hint: "The head takes zero hops. Count one hop for each arrow up to the requested car.",
      answer: values.length - 2,
    };
    case "cpu": return {
      prompt: "What was the total waiting time in milliseconds across all jobs?",
      data: "Burst times (ms) · " + deliveries,
      hint: "The first job waits zero. Each other job waits for all previous bursts. Add those waiting times.",
      answer: output.reduce((sum, burst, i) => sum + burst * (output.length - 1 - i), 0),
    };
    case "search": return {
      prompt: "How many probes did you save compared with a left-to-right scan?",
      data: "Sorted keys · " + values.join(", ") + " · Probed " + deliveries,
      hint: "A scan checks the target’s index plus one keys. Subtract your probes. A negative answer means the scan was faster.",
      answer: values.indexOf(m.goal[0]) + 1 - output.length,
    };
    case "networks": return {
      prompt: "What is the total cost if the reply travels back on the same links?",
      data: state.path.join(" → ") + " · Outbound cost " + state.cost,
      hint: "Both directions cost the same. Count the outbound and return trips.",
      answer: 2 * state.cost,
    };
  }
}
