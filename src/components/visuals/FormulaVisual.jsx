import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Crosshair, Pause, Play, RotateCcw } from "lucide-react";
import {
  evaluateFormula,
  formatQuantity,
  formulaLatex,
  niceTicks,
  parseFormula,
  sampleFormula,
  symbolLatex,
} from "../../utils/formulaExpression.js";
import { aimAt, pickTarget, snapVariable, sweepValue } from "../../utils/formulaPlay.js";
import { SIDE_HUES } from "../../utils/studyVisualHues.js";
import MathText from "./MathText.jsx";

const PLOT = { width: 340, height: 272, left: 46, right: 14, top: 14, bottom: 38 };
const plotWidth = PLOT.width - PLOT.left - PLOT.right;
const plotHeight = PLOT.height - PLOT.top - PLOT.bottom;

const unitAfter = (unit) => (!unit ? "" : /^[°%]/u.test(unit) ? unit : ` ${unit}`);
const withUnit = (value, unit) => `${formatQuantity(value)}${unitAfter(unit)}`;
const SWEEP_MS = 7000;
/** Marks the first to fourth variable, so each keeps one colour in the formula, on its slider and on the graph. */
const paintWith = (variables) => (name, tex) => {
  const place = variables.findIndex((row) => row.symbol === name);
  return place < 0 ? tex : `\\textcolor{#0a0b0${place + 1}}{${tex}}`;
};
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

function FormulaGraph({ tree, visual, values, variable, range, target, onMove }) {
  const plotArea = useId();
  const shade = useId();
  const points = useMemo(() => sampleFormula(tree, values, variable), [tree, values, variable]);
  const starting = useMemo(() => Object.fromEntries(visual.variables.map((row) => [row.symbol, row.value])), [visual]);
  const othersMoved = visual.variables.some((row) => row.symbol !== variable.symbol && values[row.symbol] !== row.value);
  const before = useMemo(() => (othersMoved ? sampleFormula(tree, starting, variable) : null), [othersMoved, starting, tree, variable]);
  const { low, high } = range;
  const x = (value) => PLOT.left + (value - variable.min) / (variable.max - variable.min) * plotWidth;
  const y = (value) => PLOT.top + (high - value) / (high - low) * plotHeight;
  const result = evaluateFormula(tree, values);
  const at = values[variable.symbol];
  const line = linePath(points, x, y);
  const ground = y(Math.min(high, Math.max(low, 0)));
  const whole = points.every((point) => point.y !== null);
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
        <defs>
          <linearGradient gradientUnits="userSpaceOnUse" id={shade} x1="0" x2="0" y1={PLOT.top} y2={ground}>
            <stop offset="0" stopColor="var(--tone)" stopOpacity="0.38" /><stop offset="1" stopColor="var(--tone)" stopOpacity="0.03" />
          </linearGradient>
        </defs>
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
          {whole && <path className="study-graph-shade" d={`${line}V${ground}H${x(variable.min)}Z`} fill={`url(#${shade})`} />}
          {before && <path className="study-graph-before" d={linePath(before, x, y)} />}
          <path className="study-graph-line" d={line} />
        </g>
        {target && (
          <g className={`study-graph-target is-${aimAt(target, result)}`}>
            <path d={`M${PLOT.left} ${y(target.value)}H${PLOT.width - PLOT.right}`} />
            <text textAnchor="end" x={PLOT.width - PLOT.right} y={y(target.value) - 6}>Target</text>
          </g>
        )}
        {Number.isFinite(result) && result >= low && result <= high && (
          <>
            <path className="study-graph-guide" d={`M${x(at)} ${y(Math.max(low, 0))}V${y(result)}H${PLOT.left}`} />
            <circle cx={x(at)} cy={y(result)} r="7" />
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

const AIM = { low: "Too low", high: "Too high", off: "No result here", hit: "You hit it" };

export default function FormulaVisual({ paused = false, visual }) {
  const { variables } = visual;
  const tree = useMemo(() => parseFormula(visual.expression), [visual.expression]);
  const paint = useMemo(() => paintWith(variables), [variables]);
  const starting = useMemo(() => Object.fromEntries(variables.map((row) => [row.symbol, row.value])), [variables]);
  const [values, setValues] = useState(starting);
  const [graphed, setGraphed] = useState(() => firstGraphed(visual).symbol);
  const [target, setTarget] = useState(null);
  // While a sweep plays: { symbol, from, done }, with the part that was already played before a pause.
  const [sweep, setSweep] = useState(null);
  const [playing, setPlaying] = useState(false);
  const reached = useRef(0);
  // The curve for the starting values stays on the graph, so the scale has to fit both, and the target too.
  const fit = (next, row, current = null, aim = target) => fitRange([
    ...sampleFormula(tree, starting, row), ...sampleFormula(tree, next, row), ...(aim ? [{ y: aim.value }] : []),
  ], current);
  const [range, setRange] = useState(() => fit(starting, firstGraphed(visual)));
  const variable = variables.find((row) => row.symbol === graphed);
  const hueOf = (row) => SIDE_HUES[variables.indexOf(row)];
  const result = evaluateFormula(tree, values);
  const first = evaluateFormula(tree, starting);
  const moved = variables.some((row) => values[row.symbol] !== row.value);
  const ratio = first > 0 && result > 0 && moved ? result / first : null;
  const aim = target && aimAt(target, result);

  useEffect(() => {
    if (!playing || paused || !sweep) return undefined;
    const row = variables.find((item) => item.symbol === sweep.symbol);
    const began = performance.now() - reached.current * SWEEP_MS;
    let request = window.requestAnimationFrame(function draw(now) {
      reached.current = Math.min(1, Math.max(0, (now - began) / SWEEP_MS));
      setValues((current) => ({ ...current, [row.symbol]: sweepValue(row, sweep.from, reached.current) }));
      if (reached.current < 1) request = window.requestAnimationFrame(draw);
      else { setPlaying(false); setSweep(null); }
    });
    return () => window.cancelAnimationFrame(request);
  }, [paused, playing, sweep, variables]);

  const stopSweep = () => { setPlaying(false); setSweep(null); };
  const change = (row, wanted) => {
    const next = { ...values, [row.symbol]: snapVariable(row, wanted) };
    stopSweep();
    setValues(next);
    setGraphed(row.symbol);
    setRange(fit(next, row, row.symbol === graphed ? range : null));
  };
  const reset = () => {
    stopSweep();
    setValues(starting);
    setRange(fit(starting, variable));
  };
  const toggle = () => {
    if (!sweep) { reached.current = 0; setSweep({ symbol: graphed, from: values[graphed] }); }
    setPlaying(!playing);
  };
  const aimFor = (next) => {
    stopSweep();
    setTarget(next);
    setRange(fit(values, variable, null, next));
  };

  return (
    <div className="study-formula study-tone" style={{ "--hue": hueOf(variable) }}>
      <div className="study-formula-panel">
        <div className="study-formula-written">
          <MathText display tex={`${plainLatex(visual.resultLabel)} = ${formulaLatex(tree, null, paint)}`} />
          <MathText display tex={`= ${formulaLatex(tree, values, paint)}`} />
        </div>
        <p aria-live={playing ? "off" : "polite"} className="study-formula-result">
          <strong>{formatQuantity(result)}{Number.isFinite(result) && <small>{unitAfter(visual.resultUnit)}</small>}</strong>
          <span>{ratio === null ? visual.resultLabel : `${formatQuantity(ratio)} times the starting value`}</span>
        </p>
        {variables.map((row) => (
          <label className={`study-slider study-tone${row.symbol === graphed ? " is-graphed" : ""}`} key={row.symbol} style={{ "--hue": hueOf(row) }}>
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
      </div>
      <div className="study-stage" style={{ "--stage-hue": hueOf(variable) }}>
        <FormulaGraph onMove={change} range={range} target={target} tree={tree} values={values} variable={variable} visual={visual} />
      </div>
      {target && (
        <p aria-live="polite" className={`study-formula-aim is-${aim}`}>
          <Crosshair aria-hidden="true" size={18} />
          <span>Make {visual.resultLabel} <strong>{withUnit(target.value, visual.resultUnit)}</strong></span>
          <b>{AIM[aim]}</b>
        </p>
      )}
      <div className="study-visual-controls">
        {target ? (
          <>
            <button className={aim === "hit" ? "is-main study-tone" : ""} onClick={() => aimFor(pickTarget(tree, variables, values))} type="button">Next target</button>
            <button onClick={() => aimFor(null)} type="button">Done</button>
          </>
        ) : (
          <button className="is-main study-tone" onClick={toggle} type="button">
            {playing ? <Pause aria-hidden="true" size={14} /> : <Play aria-hidden="true" size={14} />}{playing ? "Pause" : `Play ${variable.label}`}
          </button>
        )}
        <button disabled={!moved} onClick={reset} type="button"><RotateCcw aria-hidden="true" size={14} />Reset</button>
        {!target && <button className="is-test" onClick={() => aimFor(pickTarget(tree, variables, values))} type="button"><Crosshair aria-hidden="true" size={15} />Hit a target</button>}
      </div>
    </div>
  );
}
