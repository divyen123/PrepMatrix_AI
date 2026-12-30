import { parse } from "acorn";
import { ASSIGNMENT_REPLAY_LIMIT } from "./labAssignments.js";
import { applyMove, solved } from "./labMissions.js";

const marker = "@@LAB_MOVE@@";
const MAX_MOVES = 64;

export function actionText([name, ...args], language) {
  return name + "(" + args.map(v => v === null && language === "python" ? "None" : JSON.stringify(v)).join(", ") + ")" +
    (language === "python" ? "" : ";");
}

export function missionStarter(m, language) {
  const comment = language === "python" ? "# " : "// ";
  return [comment + "Initial inputs: " + Object.keys(missionInputs(m)).join(", "),
    comment + "Complete the sequence", actionText(m.solution[0], language), ""].join("\n");
}

export function missionInputs(m) {
  const { values, arrivals, next, links } = m.initial;
  if (links) {
    const prices = edges => Object.fromEntries(Object.entries(edges).filter(([, edge]) => edge.up).map(([id, edge]) => [id, edge.cost]));
    return { costs: prices(links), start: m.source, destination: m.destination, ...(m.size ? { stops: m.goal } : {}),
      ...(m.phases ? { phases: m.phases.map(prices) } : {}) };
  }
  const inputs = { values };
  if (next) inputs.successors = next.map(i => values[i] ?? null);
  if (arrivals) inputs.arrivals = arrivals;
  if (m.size) {
    if (m.jobs) return { values, jobs: Object.values(m.jobs) };
    if (m.queries) return { values, targets: m.goal, queries: m.queries };
    if (m.id === "search") return { values, targets: m.goal, boundary: ["exact", "first", "last"][m.variant] };
    if (next) inputs.tailNext = m.circular ? m.goal[0] : null;
    if (m.initial.split != null) inputs.split = m.initial.split;
    return { ...inputs, goal: m.goal };
  }
  if (m.id === "search") inputs.target = m.goal[0];
  else if (m.id === "stack" || m.id === "queue") inputs.goal = m.goal;
  return inputs;
}

// Only direct calls need instrumentation. Other expressions, control flow and
// function bodies are evaluated in the same isolated runtime as CodeMatrix.
function instrument(source, commands) {
  const root = parse(source, { ecmaVersion: "latest", locations: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true });
  const calls = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (node.type === "CallExpression" && node.callee.type === "Identifier" && Object.hasOwn(commands, node.callee.name)) {
      calls.push(node.callee);
    }
    for (const v of Object.values(node)) {
      if (Array.isArray(v)) {
        for (const child of v) if (child?.type) stack.push(child);
      } else if (v?.type) stack.push(v);
    }
  }
  let result = "", cursor = 0;
  for (const call of calls.sort((a, b) => a.start - b.start)) {
    result += source.slice(cursor, call.start) + "__at(" + call.loc.start.line + "," + call.name + ")";
    cursor = call.end;
  }
  return result + source.slice(cursor);
}

export function missionProgram(m, language, source) {
  const inputs = missionInputs(m);
  const names = Object.keys(m.commands);
  if (language === "python") {
    const header = [
      "import sys as __sys, json as __json",
      ...Object.entries(inputs).map(([name, value]) => name + " = " + JSON.stringify(value).replaceAll("null", "None")),
      ...names.map(name => "def " + name + "(*args): print('\\n" + marker +
        "' + __json.dumps([__sys._getframe(1).f_lineno - __offset, '" + name + "', *args]))"),
    ];
    return header.join("\n") + "\n__offset = " + (header.length + 1) + "\n" + source;
  }
  const header = [
    "const {" + Object.keys(inputs).join(",") + "}=" + JSON.stringify(inputs) + ";",
    "const __ops={};",
    "const __emit=(line,op)=>(...args)=>console.log('" + marker + "'+JSON.stringify([line,op,...args]));",
    ...names.map(name => "const " + name + "=__ops." + name + "=__emit(0,'" + name + "');"),
    "const __at=(line,fn)=>{const op=Object.keys(__ops).find(key=>__ops[key]===fn);return op?__emit(line,op):fn;};",
  ];
  return header.join("") + "\n" + instrument(source, m.commands);
}

// Treat program output as untrusted. Reconstruct each frame from verified
// operations. A correct prefix followed by an error never passes a challenge.
export function readMissionRun(m, result, lines, language) {
  const frames = [{ state: m.initial, message: "Initial state", line: 0 }];
  const maxMoves = m.size ? ASSIGNMENT_REPLAY_LIMIT : MAX_MOVES;
  const output = [];
  let error = "";
  for (const line of result.stdout.split(/\r?\n/)) {
    if (!line.startsWith(marker)) {
      if (line) output.push(line);
      continue;
    }
    if (frames.length > maxMoves) {
      error = "The board can replay up to " + maxMoves + " commands. Check your loop.";
      break;
    }
    let data;
    try { data = JSON.parse(line.slice(marker.length)); } catch { /* Report malformed data below. */ }
    if (!Array.isArray(data) || !Number.isInteger(data[0]) || data[0] < 0 || data[0] > lines || data.length > 4) {
      error = "The runtime returned an invalid command.";
      break;
    }
    const [number, ...action] = data;
    const move = applyMove(m, frames.at(-1).state, action);
    if (move.error) {
      error = (number ? "Line " + number + " · " : "") + move.error;
      frames.push({ state: frames.at(-1).state, message: error, line: number, failed: true });
      break;
    }
    frames.push({ ...move, action, line: number });
  }
  if (result.status !== "success") {
    error = result.stderr || "Execution stopped. Check the program and try again.";
    if (language === "python") {
      const offset = 2 + Object.keys(missionInputs(m)).length + Object.keys(m.commands).length;
      error = error.replace(/("<code-matrix>", line )(\d+)/g, (_, label, n) => label + Math.max(1, Number(n) - offset));
    } else if (language === "javascript") {
      error = error.replace(/script\.js:(\d+)/g, (_, n) => "script.js:" + Math.max(1, Number(n) - 2));
    }
  }
  else if (result.stderr) output.push(result.stderr);
  const complete = !error && solved(m, frames.at(-1).state);
  if (!complete && !error) error = frames.length === 1 ? "Add a board command to start." : "The goal is still open. Add the remaining moves.";
  const optimal = complete && (m.id === "networks" || frames.length - 1 <= m.budget);
  return { frames, error, output: output.join("\n"), complete, optimal };
}
