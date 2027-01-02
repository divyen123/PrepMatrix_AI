import { evaluateFormula } from "./formulaExpression.js";

const stepTo = (row, wanted) => {
  const value = Number((row.min + Math.round((wanted - row.min) / row.step) * row.step).toPrecision(10));
  return Math.min(row.max, Math.max(row.min, value));
};

/** The nearest value a slider can stand on. */
export const snapVariable = stepTo;

/**
 * Where a slider stands during a sweep: from its value up to the end, back to the start, and home again, at one
 * speed. `progress` runs from 0 to 1.
 */
export function sweepValue(row, from, progress) {
  const span = row.max - row.min;
  const travelled = Math.min(1, Math.max(0, progress)) * span * 2;
  const up = row.max - from;
  if (travelled <= up) return stepTo(row, from + travelled);
  if (travelled <= up + span) return stepTo(row, row.max - (travelled - up));
  return stepTo(row, row.min + (travelled - up - span));
}

const close = (result, target, reach) => Math.abs(result - target) <= Math.max(Math.abs(target) * 0.02, reach * 0.01);

/** A result the sliders can reach, and that is clearly not the one on show. Null when the formula hardly changes. */
export function pickTarget(tree, variables, values, random = Math.random) {
  const now = evaluateFormula(tree, values);
  const reachable = Array.from({ length: 60 }, () => evaluateFormula(tree, Object.fromEntries(variables.map((row) => (
    [row.symbol, stepTo(row, row.min + random() * (row.max - row.min))]
  ))))).filter(Number.isFinite).sort((first, second) => first - second);
  // The extremes of a steep formula would squash its graph flat, so they are never asked for.
  const usual = reachable.slice(Math.floor(reachable.length * 0.2), Math.ceil(reachable.length * 0.8));
  if (usual.length < 5) return null;
  const reach = usual.at(-1) - usual[0];
  const fresh = usual.filter((value) => Number.isFinite(now) && Math.abs(value - now) > Math.max(reach * 0.15, Math.abs(now) * 0.1));
  if (!fresh.length) return null;
  return { value: fresh[Math.floor(random() * fresh.length)], reach };
}

/** "low", "high" or "hit", for a result on its way to a target. */
export function aimAt(target, result) {
  if (!Number.isFinite(result)) return "off";
  if (close(result, target.value, target.reach)) return "hit";
  return result < target.value ? "low" : "high";
}
