import {
  evaluateFormula,
  formatQuantity,
  formulaSymbols,
  isFormulaSymbol,
  parseFormula,
  sampleFormula,
  writeInConstants,
} from "./formulaExpression.js";

// One description of a visual, shared by the server that checks what the AI
// wrote and the screen that draws it. Anything that cannot be drawn is null.

export const NOTEBOOK_VISUAL_KINDS = Object.freeze(["steps", "cycle", "comparison", "timeline", "formula"]);
export const CHAT_VISUAL_KINDS = Object.freeze([...NOTEBOOK_VISUAL_KINDS, "chart", "diagram"]);

const ITEM_LIMITS = { steps: [2, 10], cycle: [3, 8], timeline: [3, 10] };
const FALLBACK_TITLES = {
  steps: "Step by step",
  cycle: "How it repeats",
  comparison: "Side by side",
  timeline: "In order",
  formula: "Try the formula",
  chart: "Chart",
  diagram: "How it connects",
};

const listOf = (value) => (Array.isArray(value) ? value : []);
const recordOf = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

function cleanText(value, maximum) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value)
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\*\*|__|`/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, maximum)
    .trim();
}

/** "m/s^2" reads better as it is written by hand. */
function cleanUnit(value) {
  return cleanText(value, 24).replace(/\^\(?(-?\d+)\)?/gu, (_, power) => (
    [...power].map((digit) => (digit === "-" ? "\u207b" : "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"[digit])).join("")
  )).slice(0, 16);
}

function finite(value) {
  if (typeof value === "string" ? !value.trim() : typeof value !== "number") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readItems(source, kind) {
  const [minimum, maximum] = ITEM_LIMITS[kind];
  const items = listOf(source.items).map((value) => {
    const item = recordOf(value);
    const label = cleanText(item.label, 70);
    const marker = kind === "timeline" ? cleanText(item.marker, 28) : "";
    return label && (kind !== "timeline" || marker)
      ? { label, detail: cleanText(item.detail, 320), ...(marker ? { marker } : {}) }
      : null;
  }).filter(Boolean);
  // Dropping the last stage of a process would teach it wrongly, so an overlong one is refused.
  return items.length >= minimum && items.length <= maximum ? { items } : null;
}

function readComparison(source) {
  const columns = listOf(source.columns).map((column) => cleanText(column, 48));
  // "Property | Acid | Base" also names the column of aspects, which has no cells of its own.
  if (listOf(source.rows).length && listOf(source.rows).every((row) => listOf(recordOf(row).cells).length === columns.length - 1)) columns.shift();
  if (columns.length < 2 || columns.length > 3 || columns.some((column) => !column)) return null;
  const rows = listOf(source.rows).map((value) => {
    const row = recordOf(value);
    const aspect = cleanText(row.aspect, 60);
    const cells = listOf(row.cells).map((cell) => cleanText(cell, 200));
    return aspect && cells.length === columns.length && cells.every(Boolean) ? { aspect, cells } : null;
  }).filter(Boolean).slice(0, 8);
  return rows.length >= 2 ? { columns, rows } : null;
}

/** Values the AI gave no room to change, such as g = 9.81, belong in the formula rather than on a slider. */
function readConstants(variables) {
  return Object.fromEntries(variables.map(recordOf).flatMap((source) => {
    const symbol = cleanText(source.symbol, 24);
    const low = finite(source.min);
    return isFormulaSymbol(symbol) && low !== null && low === finite(source.max)
      ? [[symbol, finite(source.value) ?? low]]
      : [];
  }));
}

function readVariable(value) {
  const source = recordOf(value);
  const symbol = cleanText(source.symbol, 24);
  const low = finite(source.min);
  const high = finite(source.max);
  if (!isFormulaSymbol(symbol) || low === null || high === null || high <= low) return null;
  const wanted = Math.min(high, Math.max(low, finite(source.value) ?? (low + high) / 2));
  // A slider stops on multiples of its step, so it shows round numbers. 4 to 1000 stops feel smooth.
  const stops = (step) => [Math.ceil(low / step - 1e-6), Math.floor(high / step + 1e-6)];
  const suits = (step) => {
    const [first, last] = stops(step);
    return last - first >= 4 && last - first <= 1000;
  };
  const suggested = finite(source.step);
  const coarse = suggested > 0 && suits(suggested) ? suggested : Number(((high - low) / 100).toPrecision(1));
  // Steps of 5 would turn a starting value of 12 into 10, so a finer step is used when one fits.
  const step = [1, 2, 5, 10, 20, 50, 100]
    .map((part) => Number((coarse / part).toPrecision(6)))
    .find((finer) => suits(finer) && Math.abs(wanted / finer - Math.round(wanted / finer)) < 1e-6) ?? coarse;
  const [first, last] = stops(step);
  const at = (stop) => Number((stop * step).toPrecision(10));
  return {
    symbol,
    label: cleanText(source.label, 48) || symbol,
    unit: cleanUnit(source.unit),
    min: at(first),
    max: at(last),
    step,
    value: at(Math.min(last, Math.max(first, Math.round(wanted / step)))),
  };
}

function readFormula(source) {
  // "E = m * c ** 2" is how people write it; the calculator needs only "m * c ^ 2".
  const written = typeof source.expression === "string" ? source.expression : "";
  const rightSide = written.replace(/\*\*/gu, "^").replace(/^\s*\p{L}[\p{L}\p{N}_ ]*=/u, "");
  const expression = cleanText(writeInConstants(rightSide, readConstants(listOf(source.variables))), 180);
  const tree = parseFormula(expression);
  if (!tree) return null;
  const declared = listOf(source.variables).map(readVariable).filter(Boolean);
  const names = declared.map((variable) => variable.symbol);
  if (new Set(names).size !== names.length) return null;
  const needed = formulaSymbols(tree, names);
  if (!needed.length || needed.length > 4 || needed.some((name) => !names.includes(name))) return null;
  const variables = declared.filter((variable) => needed.includes(variable.symbol));
  const values = Object.fromEntries(variables.map((variable) => [variable.symbol, variable.value]));
  if (!Number.isFinite(evaluateFormula(tree, values))) return null;
  // A slider that mostly gives no answer, or never changes it, has nothing to teach.
  const useful = variables.every((variable) => {
    const results = sampleFormula(tree, values, variable, 20).map((point) => point.y).filter((y) => y !== null);
    return results.length >= 11 && results.some((y) => Math.abs(y - results[0]) > 1e-12);
  });
  return useful ? {
    expression,
    resultLabel: cleanText(source.resultLabel, 48) || "Result",
    resultUnit: cleanUnit(source.resultUnit),
    variables,
  } : null;
}

function readChart(source) {
  const chartType = ["line", "bar", "pie"].includes(source.chartType) ? source.chartType : null;
  const labels = listOf(source.labels).map((label) => cleanText(label, 40));
  if (!chartType || labels.length < 2 || labels.length > (chartType === "pie" ? 6 : 24) || labels.some((label) => !label)) return null;
  const series = listOf(source.series).map((value, index) => {
    const row = recordOf(value);
    const values = listOf(row.values).map(finite);
    return values.length === labels.length && values.every((number) => number !== null)
      ? { name: cleanText(row.name, 40) || `Series ${index + 1}`, values }
      : null;
  });
  if (!series.length || series.length > (chartType === "pie" ? 1 : 4) || series.some((row) => !row)) return null;
  if (new Set(series.map((row) => row.name)).size !== series.length) return null;
  if (chartType === "pie" && (series[0].values.some((number) => number < 0) || !series[0].values.some(Boolean))) return null;
  return {
    chartType,
    labels,
    series,
    unit: cleanUnit(source.unit),
    xLabel: cleanText(source.xLabel, 48),
    yLabel: cleanText(source.yLabel, 48),
  };
}

function readDiagram(source) {
  const nodes = [];
  for (const value of listOf(source.nodes)) {
    const node = recordOf(value);
    const id = cleanText(node.id, 40);
    const label = cleanText(node.label, 60);
    if (id && label && !nodes.some((known) => known.id === id)) nodes.push({ id, label, detail: cleanText(node.detail, 220) });
  }
  const ids = new Set(nodes.map((node) => node.id));
  const seen = new Set();
  const edges = listOf(source.edges).map((value) => {
    const edge = recordOf(value);
    const from = cleanText(edge.from, 40);
    const to = cleanText(edge.to, 40);
    const key = JSON.stringify([from, to]);
    if (from === to || !ids.has(from) || !ids.has(to) || seen.has(key)) return null;
    seen.add(key);
    return { from, to, label: cleanText(edge.label, 32) };
  }).filter(Boolean);
  return nodes.length >= 2 && nodes.length <= 12 && edges.length && edges.length <= 24 ? { nodes, edges } : null;
}

const READERS = {
  steps: (source) => readItems(source, "steps"),
  cycle: (source) => readItems(source, "cycle"),
  timeline: (source) => readItems(source, "timeline"),
  comparison: readComparison,
  formula: readFormula,
  chart: readChart,
  diagram: readDiagram,
};

/** A visual that is safe to store and draw, or null. Cleaning a clean visual changes nothing. */
export function normalizeStudyVisual(value, { kinds = CHAT_VISUAL_KINDS } = {}) {
  const source = recordOf(value);
  if (!kinds.includes(source.kind)) return null;
  const content = READERS[source.kind](source);
  return content ? {
    kind: source.kind,
    title: cleanText(source.title, 90) || FALLBACK_TITLES[source.kind],
    tip: cleanText(source.tip, 180),
    ...content,
  } : null;
}

/** The saved visuals by topic id, for the topics that still exist in the notebook. */
export function normalizeTopicVisuals(value, topics = []) {
  const saved = recordOf(value);
  return Object.fromEntries(topics.flatMap(({ id }) => {
    const visual = Object.hasOwn(saved, id) ? normalizeStudyVisual(saved[id], { kinds: NOTEBOOK_VISUAL_KINDS }) : null;
    return visual ? [[id, visual]] : [];
  }));
}

export function topicsWithoutVisuals({ chapters, topicVisuals } = {}) {
  const drawn = recordOf(topicVisuals);
  return listOf(chapters).flatMap((chapter) => listOf(chapter.topics)).filter((topic) => !Object.hasOwn(drawn, topic.id));
}

const withDetail = (label, detail) => (detail ? `${label}: ${detail}` : label);

/** The same content as plain lines, for copying, sharing, printing and screen readers. */
export function studyVisualLines(value) {
  const visual = normalizeStudyVisual(value);
  if (!visual) return [];
  const lines = [visual.title];
  if (visual.kind === "steps" || visual.kind === "cycle") {
    visual.items.forEach((item, index) => lines.push(`${index + 1}. ${withDetail(item.label, item.detail)}`));
    if (visual.kind === "cycle") lines.push("Then it starts again.");
  } else if (visual.kind === "timeline") {
    visual.items.forEach((item) => lines.push(`${item.marker} - ${withDetail(item.label, item.detail)}`));
  } else if (visual.kind === "comparison") {
    visual.rows.forEach((row) => lines.push(
      `${row.aspect}: ${row.cells.map((cell, index) => `${visual.columns[index]} - ${cell}`).join("; ")}`,
    ));
  } else if (visual.kind === "formula") {
    lines.push(`${withDetail(visual.resultLabel, visual.expression)}${visual.resultUnit ? ` (${visual.resultUnit})` : ""}`);
    visual.variables.forEach((variable) => lines.push(
      `${variable.symbol}: ${variable.label}${variable.unit ? ` (${variable.unit})` : ""}, from ${formatQuantity(variable.min)} to ${formatQuantity(variable.max)}`,
    ));
  } else if (visual.kind === "chart") {
    visual.labels.forEach((label, index) => lines.push(`${label}: ${visual.series.map((row) => (
      `${visual.series.length > 1 ? `${row.name} ` : ""}${formatQuantity(row.values[index])}${visual.unit ? ` ${visual.unit}` : ""}`
    )).join(", ")}`));
  } else {
    const labels = new Map(visual.nodes.map((node) => [node.id, node.label]));
    visual.edges.forEach((edge) => lines.push(
      `${labels.get(edge.from)} -> ${labels.get(edge.to)}${edge.label ? ` (${edge.label})` : ""}`,
    ));
  }
  if (visual.tip) lines.push(visual.tip);
  return lines;
}
