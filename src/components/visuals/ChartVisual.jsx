import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ChartColumn, Table2 } from "lucide-react";
import { formatQuantity, niceTicks } from "../../utils/formulaExpression.js";

const colourOf = (index) => `var(--series-${index + 1})`;
// Every step of a scale is a round number already, so it is written in full unless that takes too many digits.
const tickLabel = (value) => (value && (Math.abs(value) >= 1e7 || Math.abs(value) < 1e-3)
  ? formatQuantity(value)
  : value.toLocaleString("en-US", { maximumFractionDigits: 10 }));
const withUnit = (value, unit) => `${formatQuantity(value)}${unit ? (unit === "%" ? "%" : ` ${unit}`) : ""}`;

/** The scale of the number axis. Bars are read by their length, so they start at zero; a line may close in on small changes. */
function numberScale(chartType, values) {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const spread = highest - lowest;
  const closeIn = chartType === "line" && spread > 0 && spread < Math.max(Math.abs(lowest), Math.abs(highest)) * 0.3;
  const ticks = niceTicks(
    closeIn ? lowest : Math.min(0, lowest),
    closeIn ? highest : Math.max(0, highest) || (lowest < 0 ? 0 : 1),
    { cover: true, whole: values.every(Number.isInteger) },
  );
  return { domain: [ticks[0], ticks.at(-1)], ticks };
}

/** What the student has picked, in a sentence. Times are only said when both numbers are above zero. */
function compareMarks(marks, unit) {
  if (!marks.length) return "";
  const [big, small] = [...marks].sort((first, second) => second.value - first.value);
  if (!small) return `${big.name}: ${withUnit(big.value, unit)}. Tap another to compare.`;
  const values = `${withUnit(big.value, unit)} and ${withUnit(small.value, unit)}`;
  if (big.value === small.value) return `${big.name} and ${small.name} are the same, ${withUnit(big.value, unit)}.`;
  const times = small.value > 0 ? big.value / small.value : null;
  if (times && times >= 1.05) return `${big.name} is ${formatQuantity(Number(times.toPrecision(2)))} times ${small.name} (${values}).`;
  return `${big.name} is ${withUnit(big.value - small.value, unit)} more than ${small.name} (${values}).`;
}

function ChartTooltip({ active, label, payload, unit }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="study-chart-tooltip">
      <span>{label ?? payload[0].payload?.label}</span>
      {payload.map((row) => (
        <p key={row.dataKey ?? row.name}><i style={{ background: row.payload?.fill || row.color }} /><strong>{withUnit(row.value, unit)}</strong>{payload.length > 1 && row.name}</p>
      ))}
    </div>
  );
}

export default function ChartVisual({ visual }) {
  const { chartType, labels, series, unit, xLabel, yLabel } = visual;
  const [hidden, setHidden] = useState([]);
  const [asTable, setAsTable] = useState(false);
  // Up to two bars or slices, as "series:label".
  const [picked, setPicked] = useState([]);
  const rows = labels.map((label, index) => ({
    label, ...Object.fromEntries(series.map((row, place) => [`s${place}`, row.values[index]])),
  }));
  const shown = series.map((row, place) => ({ ...row, place })).filter((row) => !hidden.includes(row.place));
  const total = chartType === "pie" ? series[0].values.reduce((sum, value) => sum + value, 0) : 0;
  // Long names stay readable as rows; short ones read best as columns.
  const sideways = chartType === "bar" && (labels.some((label) => label.length > 11) || labels.length > 9);
  const axis = { axisLine: false, tickLine: false, tick: { fill: "var(--text-muted)", fontSize: 11 } };
  const numbers = { ...axis, ...numberScale(chartType, shown.flatMap((row) => row.values)), tickFormatter: tickLabel };
  const names = { ...axis, dataKey: "label", interval: sideways ? 0 : "preserveStartEnd" };
  const motion = typeof window !== "undefined" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const canPick = chartType !== "line";
  const pick = (place, index) => {
    const key = `${place}:${index}`;
    setPicked(picked.includes(key) ? picked.filter((item) => item !== key) : [...picked, key].slice(-2));
  };
  const pickedMarks = picked.map((key) => key.split(":").map(Number)).filter(([place]) => !hidden.includes(place)).map(([place, index]) => ({
    name: series.length > 1 ? `${series[place].name}, ${labels[index]}` : labels[index], value: series[place].values[index],
  }));
  const strengthOf = (place, index) => (pickedMarks.length && !picked.includes(`${place}:${index}`) ? 0.35 : 1);
  const marks = shown.map((row) => (chartType === "line"
    ? <Line activeDot={{ r: 5 }} dataKey={`s${row.place}`} dot={labels.length <= 12 ? { r: 3.5, fill: colourOf(row.place), strokeWidth: 0 } : false} isAnimationActive={motion} key={row.place} name={row.name} stroke={colourOf(row.place)} strokeWidth={2} type="linear" />
    : (
      <Bar cursor="pointer" dataKey={`s${row.place}`} fill={colourOf(row.place)} isAnimationActive={motion} key={row.place} maxBarSize={24} name={row.name} onClick={(_, index) => pick(row.place, index)} radius={sideways ? [0, 4, 4, 0] : [4, 4, 0, 0]}>
        {labels.map((label, index) => <Cell fill={colourOf(row.place)} fillOpacity={strengthOf(row.place, index)} key={label} style={{ fill: colourOf(row.place) }} />)}
      </Bar>
    )));

  return (
    <div className="study-chart">
      {(xLabel || yLabel) && chartType !== "pie" && (
        <p className="study-chart-axes">{yLabel}{yLabel && unit ? ` (${unit})` : ""}{yLabel && xLabel ? " by " : ""}{xLabel && (yLabel ? xLabel.toLocaleLowerCase() : xLabel)}</p>
      )}
      {asTable ? (
        <div className="study-chart-table" role="region" aria-label={`${visual.title} as a table`} tabIndex={0}>
          <table>
            <thead><tr><th scope="col">{xLabel || "Item"}</th>{series.map((row) => <th key={row.name} scope="col">{row.name}</th>)}</tr></thead>
            <tbody>{labels.map((label, index) => (
              <tr key={index}><th scope="row">{label}</th>{series.map((row) => <td key={row.name}>{withUnit(row.values[index], unit)}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="study-chart-plot study-stage" role="img" aria-label={`${visual.title}. The same numbers are in the table view.`} style={{ height: sideways ? Math.max(200, labels.length * (18 + shown.length * 14) + 40) : 240 }}>
          <ResponsiveContainer height="100%" initialDimension={{ width: 320, height: 240 }} width="100%">
            {chartType === "pie" ? (
              <PieChart>
                <Pie cornerRadius={4} data={rows.map((row, index) => ({ ...row, name: row.label, fill: colourOf(index) }))} cursor="pointer" dataKey="s0" innerRadius="58%" isAnimationActive={motion} nameKey="label" onClick={(_, index) => pick(0, index)} outerRadius="92%" paddingAngle={2} stroke="none">
                  {rows.map((row, index) => <Cell fill={colourOf(index)} fillOpacity={strengthOf(0, index)} key={row.label} />)}
                </Pie>
                <Tooltip content={<ChartTooltip unit={unit} />} />
              </PieChart>
            ) : chartType === "line" ? (
              <LineChart data={rows} margin={{ top: 10, right: 14, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis {...names} tickMargin={8} /><YAxis {...numbers} width="auto" />
                <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ stroke: "var(--text-muted)", strokeOpacity: 0.5 }} />
                {marks}
              </LineChart>
            ) : (
              <BarChart barGap={2} data={rows} layout={sideways ? "vertical" : "horizontal"} margin={{ top: 10, right: 14, bottom: 0, left: 0 }}>
                <CartesianGrid horizontal={!sideways} stroke="var(--border)" vertical={sideways} />
                {sideways ? <XAxis {...numbers} type="number" /> : <XAxis {...names} tickMargin={8} />}
                {sideways ? <YAxis {...names} type="category" width={Math.min(132, Math.max(...labels.map((label) => label.length)) * 6.6 + 12)} /> : <YAxis {...numbers} width="auto" />}
                <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: "var(--text-muted)", fillOpacity: 0.09 }} />
                {marks}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {!asTable && chartType === "pie" && (
        <ul className="study-chart-key">{labels.map((label, index) => (
          <li key={label}><i style={{ background: colourOf(index) }} />{label}<strong>{Math.round(series[0].values[index] / total * 100)}%</strong></li>
        ))}</ul>
      )}
      {canPick && !asTable && <p aria-live="polite" className="study-chart-compare">{compareMarks(pickedMarks, unit) || `Tap two ${chartType === "pie" ? "slices" : "bars"} to compare them.`}</p>}
      <div className="study-visual-controls">
        <button onClick={() => setAsTable(!asTable)} type="button">{asTable ? <ChartColumn aria-hidden="true" size={14} /> : <Table2 aria-hidden="true" size={14} />}{asTable ? "Chart" : "Table"}</button>
        {!asTable && series.length > 1 && (
          <div aria-label="Show or hide a line" className="study-chart-series" role="group">{series.map((row, place) => {
            const visible = !hidden.includes(place);
            return (
              <button
                aria-pressed={visible}
                disabled={visible && shown.length === 1}
                key={row.name}
                onClick={() => setHidden(visible ? [...hidden, place] : hidden.filter((value) => value !== place))}
                type="button"
              ><i style={{ background: colourOf(place) }} />{row.name}</button>
            );
          })}</div>
        )}
      </div>
    </div>
  );
}
