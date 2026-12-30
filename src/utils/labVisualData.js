// Keep the console independent of student-defined identifiers.
export const CONSOLE = ":stdout";
export const PAGE_SIZE = 8;
const own = (object, key) => Object.hasOwn(object, key);
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);

export function displayValue(value, max = 48) {
  const text = typeof value === "string" ? value || '""' : JSON.stringify(value) ?? "—";
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : text;
}

function consoleValues(output) {
  if (!output) return [];
  const lines = output.trimEnd().split(/\r?\n/);
  const line = lines.at(-1).trim();
  // A printed numeric list is a snapshot. A series of scalar prints is
  // a history, so keep one column per line and preserve the line numbers.
  if (/^\[.*\]$/.test(line) && line.length <= 2048) {
    try {
      const items = JSON.parse(line);
      if (Array.isArray(items) && items.every(v => v === null || typeof v !== "object")) return items.slice(0, 64);
    } catch { /* Non-JSON text stays readable as printed. */ }
  }
  const tokens = line.split(/[,\s]+/);
  if (tokens.length > 1 && tokens.every(token => token && Number.isFinite(Number(token)))) return tokens.slice(0, 64).map(Number);
  return lines.slice(-64).map(text => text.trim() && Number.isFinite(Number(text)) ? Number(text) : text);
}

export function chooseVariable(frame, pinned, preferred) {
  const vars = frame.variables;
  if (pinned === CONSOLE || (pinned && own(vars, pinned))) return pinned;
  if (preferred && own(vars, preferred)) return preferred;
  const keys = Object.keys(vars);
  return keys.find(k => Array.isArray(vars[k])) || keys.find(k => vars[k] && typeof vars[k] === "object") || keys[0] || CONSOLE;
}

function entries(frame, key) {
  if (!frame) return [];
  if (key !== CONSOLE && !own(frame.variables, key)) return [];
  const value = key === CONSOLE ? consoleValues(frame.output) : frame.variables[key];
  return value !== null && typeof value === "object" ? Object.entries(value) : [[key, value]];
}

export function buildSeries(frames, key) {
  let peak = 0;
  const snapshots = frames.map(f => entries(f, key));
  for (const snapshot of snapshots) {
    for (const [, value] of snapshot) if (typeof value === "number") peak = Math.max(peak, Math.abs(value));
  }
  return snapshots.map((snapshot, step) => {
    const before = new Map(snapshots[step - 1]);
    return snapshot.map(([label, value], index) => ({
      label, value, index, previous: before.get(label),
      height: typeof value === "number" ? Math.abs(value) / (peak || 1) : .33,
      changed: step > 0 && !equal(value, before.get(label)),
    }));
  });
}

// Match by value first for swaps and rotations, consuming each old slot once.
// When a value is replaced in place, keep the column and animate its height.
export function matchCells(before, after) {
  const free = new Set(before.map((_, i) => i));
  const slots = after.map((cell, i) => {
    const index = free.has(i) && equal(before[i].value, cell.value) ? i :
      before.findIndex((old, j) => free.has(j) && equal(old.value, cell.value));
    free.delete(index);
    return index;
  });
  return slots.map((index, i) => index < 0 && free.has(i) ? i : index);
}

export function lineSummary(previous, frame, source) {
  if (frame.output !== (previous?.output || "")) {
    return "Printed " + displayValue(frame.output.slice(previous?.output.length || 0).trim(), 62);
  }
  const before = previous?.variables ?? {};
  const changed = Object.entries(frame.variables).filter(([k, v]) => !equal(before[k], v));
  if (changed.length) {
    const [name, value] = changed[0];
    const old = before[name];
    if (Array.isArray(value) && Array.isArray(old)) {
      if (value.length > old.length) return name + " grew from " + old.length + " to " + value.length + " items.";
      if (value.length < old.length) return name + " shrank from " + old.length + " to " + value.length + " items.";
      const indices = value.map((v, i) => equal(v, old[i]) ? null : i).filter(i => i !== null);
      const [a, b] = indices;
      if (indices.length === 2 && equal(old[a], value[b]) && equal(old[b], value[a])) {
        return "Swapped " + name + "[" + a + "] and " + name + "[" + b + "].";
      }
      return name + "[" + a + "] changed from " + displayValue(old[a], 18) + " to " + displayValue(value[a], 18) + ".";
    }
    if (Array.isArray(value)) return "Created " + name + " with " + value.length + (value.length === 1 ? " item." : " items.");
    return changed.slice(0, 2).map(([key, item]) =>
      key + (own(before, key) ? " changed from " + displayValue(before[key], 15) + " to " : " = ") + displayValue(item, 32)).join(" · ");
  }
  if (frame.scope !== previous?.scope && frame.scope !== "main") return "Entered " + frame.scope + "().";
  if (/^(if|elif|while|else if)\b/.test(source)) return "Checked the condition. Step forward to follow the branch.";
  if (/^for\b/.test(source)) return "Checked the loop for the next iteration.";
  if (/^return\b/.test(source)) return "Returned from " + frame.scope + "().";
  return "Executed this line without changing the visible values.";
}

export function samplePointers(sample, frame, key) {
  const { i, j, mid, node, low, high } = frame.variables;
  const points = {
    sorting: Number.isInteger(j) ? [j, j + 1] : [], search: [mid], linked: [node], networks: [i],
    linear: [i], merge: [frame.variables.k], selection: [i, frame.variables.smallest],
    insertion: [j], quick: [j, high], rr: [frame.variables.job], fcfs: [frame.variables.job],
    hrrn: [frame.variables.job], priority: [frame.variables.job], edf: [frame.variables.job], srtf: [frame.variables.job],
  }[sample] ?? [];
  return { points: points.filter(Number.isInteger), range: sample === "search" && key === "values" && Number.isInteger(high) ? [low, high] : null };
}

// Questions use the recorded execution, so editing the input changes both
// the next checkpoint and its answer. No second execution is needed.
export function nextPrediction(series, step, name) {
  const number = cell => Number.isSafeInteger(cell.value);
  for (let next = step + 1; next < series.length; next++) {
    const cell = series[next].find(item => item.changed && number(item));
    if (!cell) continue;
    const values = series[next - 1].filter(number).map(c => c.value);
    const choices = [...new Set([cell.value, ...values, cell.value + 1, cell.value - 1, 0])]
      .filter(Number.isSafeInteger).slice(0, 3).sort((a, b) => a - b);
    const field = name === CONSOLE ? "Output" : name;
    const label = field + (cell.label === name ? "" : "[" + cell.label + "]");
    return { label, choices, next, answer: cell.value };
  }
  return null;
}
