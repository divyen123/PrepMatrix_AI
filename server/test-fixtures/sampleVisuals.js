// One small example of every visual the AI can describe, shared by the tests.

export const visualItem = (label, extra = {}) => ({ label, detail: `About ${label}`, marker: "", ...extra });

export const SAMPLE_VISUALS = {
  steps: { kind: "steps", title: "Enqueue", tip: "Watch the rear move.", items: ["Check full", "Move rear", "Store item"].map((label) => visualItem(label)) },
  cycle: { kind: "cycle", title: "Process states", tip: "", items: ["Ready", "Running", "Waiting"].map((label) => visualItem(label)) },
  timeline: {
    kind: "timeline", title: "Computer generations", tip: "",
    items: [["1946", "Valves"], ["1956", "Transistors"], ["1964", "Chips"]].map(([marker, label]) => visualItem(label, { marker })),
  },
  comparison: {
    kind: "comparison", title: "Process or thread", tip: "", columns: ["Process", "Thread"],
    rows: [{ aspect: "Memory", cells: ["Its own", "Shared"] }, { aspect: "Switching", cells: ["Slower", "Faster"] }],
  },
  formula: {
    kind: "formula", title: "Kinetic energy", tip: "Double the speed.", expression: "0.5 * m * v^2", resultLabel: "Energy", resultUnit: "J",
    variables: [
      { symbol: "m", label: "Mass", unit: "kg", min: 1, max: 20, step: 1, value: 4 },
      { symbol: "v", label: "Speed", unit: "m/s", min: 0, max: 20, step: 1, value: 5 },
    ],
  },
  chart: {
    kind: "chart", title: "Waiting time", tip: "", chartType: "bar", labels: ["FCFS", "SJF"], unit: "ms", xLabel: "Policy", yLabel: "Average wait",
    series: [{ name: "Wait", values: [14, 8] }],
  },
  diagram: {
    kind: "diagram", title: "Request path", tip: "",
    nodes: [{ id: "a", label: "Browser", detail: "" }, { id: "b", label: "Server", detail: "Runs the code" }],
    edges: [{ from: "a", to: "b", label: "asks" }],
  },
};
