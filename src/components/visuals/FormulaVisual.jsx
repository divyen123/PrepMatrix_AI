import { useId, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  evaluateFormula,
  formatQuantity,
  formulaLatex,
  niceTicks,
  parseFormula,
  sampleFormula,
  symbolLatex,
} from "../../utils/formulaExpression.js";
import MathText from "./MathText.jsx";

const PLOT = { width: 340, height: 220, left: 46, right: 14, top: 14, bottom: 38 };
const plotWidth = PLOT.width - PLOT.left - PLOT.right;
const plotHeight = PLOT.height - PLOT.top - PLOT.bottom;

const unitAfter = (unit) => (!unit ? "" : /^[°%]/u.test(unit) ? unit : ` ${unit}`);
const withUnit = (value, unit) => `${formatQuantity(value)}${unitAfter(unit)}`;
const plainLatex = (text) => `\\text{${text.replace(/[\\{}$%&#_^~]/gu, " ")}}`;

/** Room for every point, holding still while sliders move so the curve itself is seen to change. */
function fitRange(points, previous = null) {
  const values = points.map((point) => point.y).filter((y) => y !== null);
  if (!values.length) return previous || { low: 0, high: 1 };
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const size = high - low || 1;
  const fits = previous && low >= previous.low && high <= previous.high && size >= (previous.high - previous.low) * 0.3;
  return fits ? previous : { low: low < 0 ? low - size * 0.08 : 0, high: high > 0 ? high + size * 0.08 : 0 };
}

function linePath(points, x, y) {
  let drawing = false;
  return points.map((point) => {
    if (point.y === null) {
      drawing = false;
      return "";
    }
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x(point.x).toFixed(1)} ${y(point.y).toFixed(1)}`;
  }).join("");
}

function FormulaGraph({ tree, visual, values, variable, range, onMove }) {
  const plotArea = useId();
  const points = useMemo(() => sampleFormula(tree, values, variable), [tree, values, variable]);
  const starting = useMemo(() => Object.fromEntries(visual.variables.map((row) => [row.symbol, row.value])), [visual]);
  const othersMoved = visual.variables.some((row) => row.symbol !== variable.symbol && values[row.symbol] !== row.value);
  const before = useMemo(() => (othersMoved ? sampleFormula(tree, starting, variable) : null), [othersMoved, starting, tree, variable]);
  const { low, high } = range;
  const x = (value) => PLOT.left + (value - variable.min) / (variable.max - variable.min) * plotWidth;
  const y = (value) => PLOT.top + (high - value) / (high - low) * plotHeight;
  const result = evaluateFormula(tree, values);
  const at = values[variable.symbol];
  const move = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const along = ((event.clientX - box.left) / box.width * PLOT.width - PLOT.left) / plotWidth;
    onMove(variable, variable.min + Math.min(1, Math.max(0, along)) * (variable.max - variable.min));
  };
  return (
    <figure className="study-formula-graph">
      <svg
        aria-label={`Graph of ${visual.resultLabel} as ${variable.label} changes. At ${withUnit(at, variable.unit)} it is ${withUnit(result, visual.resultUnit)}.`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          move(event);
        }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) move(event); }}
        role="img"
        viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
      >
        {niceTicks(low, high).map((tick) => (
          <g className="study-graph-tick" key={tick}>
            <line className={tick === 0 ? "is-zero" : ""} x1={PLOT.left} x2={PLOT.width - PLOT.right} y1={y(tick)} y2={y(tick)} />
            <text textAnchor="end" x={PLOT.left - 7} y={y(tick) + 3.5}>{formatQuantity(tick)}</text>
          </g>
        ))}
        {[variable.min, variable.max].map((tick, index) => (
          <text className="study-graph-end" key={tick} textAnchor={index ? "end" : "start"} x={x(tick)} y={PLOT.height - 20}>{formatQuantity(tick)}</text>
        ))}
        <text className="study-graph-name" textAnchor="middle" x={PLOT.left + plotWidth / 2} y={PLOT.height - 6}>
          {variable.label}{variable.unit ? ` (${variable.unit})` : ""}
        </text>
        <clipPath id={plotArea}><rect height={plotHeight + 4} width={plotWidth + 4} x={PLOT.left - 2} y={PLOT.top - 2} /></clipPath>
        <g clipPath={`url(#${plotArea})`}>
          {before && <path className="study-graph-before" d={linePath(before, x, y)} />}
          <path className="study-graph-line" d={linePath(points, x, y)} />
        </g>
        {Number.isFinite(result) && result >= low && result <= high && (
          <>
            <path className="study-graph-guide" d={`M${x(at)} ${y(Math.max(low, 0))}V${y(result)}H${PLOT.left}`} />
            <circle cx={x(at)} cy={y(result)} r="6" />
          </>
        )}
      </svg>
      {before && <figcaption><span className="is-now">Now</span><span className="is-before">With the starting values</span></figcaption>}
    </figure>
  );
}

/** The graph starts on the quantity its title names, such as "Energy vs Speed", or else on the first one. */
const firstGraphed = ({ title, variables }) => variables.find(({ label }) => (
  label.length > 2 && title.toLowerCase().includes(label.toLowerCase())
)) ?? variables[0];

export default function FormulaVisual({ visual }) {
  const tree = useMemo(() => parseFormula(visual.expression), [visual.expression]);
  const starting = useMemo(() => Object.fromEntries(visual.variables.map((row) => [row.symbol, row.value])), [visual]);
  const [values, setValues] = useState(starting);
  const [graphed, setGraphed] = useState(() => firstGraphed(visual).symbol);
  // The curve for the starting values stays on the graph, so the scale has to fit both.
  const fit = (next, row, current = null) => fitRange([...sampleFormula(tree, starting, row), ...sampleFormula(tree, next, row)], current);
  const [range, setRange] = useState(() => fit(starting, firstGraphed(visual)));
  const variable = visual.variables.find((row) => row.symbol === graphed);
  const result = evaluateFormula(tree, values);
  const first = evaluateFormula(tree, starting);
  const moved = visual.variables.some((row) => values[row.symbol] !== row.value);
  const ratio = first > 0 && result > 0 && moved ? result / first : null;

  const change = (row, wanted) => {
    const value = Number((row.min + Math.round((wanted - row.min) / row.step) * row.step).toPrecision(10));
    const next = { ...values, [row.symbol]: Math.min(row.max, Math.max(row.min, value)) };
    setValues(next);
    setGraphed(row.symbol);
    setRange(fit(next, row, row.symbol === graphed ? range : null));
  };
  const reset = () => {
    setValues(starting);
    setRange(fit(starting, variable));
  };

  return (
    <div className="study-formula">
      <div className="study-formula-panel">
        <div className="study-formula-written">
          <MathText display tex={`${plainLatex(visual.resultLabel)} = ${formulaLatex(tree)}`} />
          <MathText display tex={`= ${formulaLatex(tree, values)}`} />
        </div>
        <p aria-live="polite" className="study-formula-result">
          <strong>{formatQuantity(result)}{Number.isFinite(result) && <small>{unitAfter(visual.resultUnit)}</small>}</strong>
          <span>{ratio === null ? visual.resultLabel : `${formatQuantity(ratio)} times the starting value`}</span>
        </p>
        {visual.variables.map((row) => (
          <label className={row.symbol === graphed ? "study-slider is-graphed" : "study-slider"} key={row.symbol}>
            <span><MathText tex={symbolLatex(row.symbol)} />{row.label !== row.symbol && <b>{row.label}</b>}</span>
            <output>{withUnit(values[row.symbol], row.unit)}</output>
            <input
              aria-label={row.label}
              aria-valuetext={withUnit(values[row.symbol], row.unit)}
              max={row.max}
              min={row.min}
              onChange={(event) => change(row, Number(event.target.value))}
              step={row.step}
              style={{ "--fill": (values[row.symbol] - row.min) / (row.max - row.min) }}
              type="range"
              value={values[row.symbol]}
            />
          </label>
        ))}
        <div className="study-visual-controls">
          <button disabled={!moved} onClick={reset} type="button"><RotateCcw aria-hidden="true" size={14} />Reset</button>
          <span>Move a slider, or drag along the graph</span>
        </div>
      </div>
      <FormulaGraph onMove={change} range={range} tree={tree} values={values} variable={variable} visual={visual} />
    </div>
  );
}
