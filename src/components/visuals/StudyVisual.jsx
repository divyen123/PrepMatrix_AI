import { lazy, Suspense, useMemo } from "react";
import { CalendarRange, ChartColumn, Columns2, Lightbulb, ListOrdered, RefreshCw, SquareFunction, Workflow } from "lucide-react";
import { normalizeStudyVisual } from "../../utils/studyVisual.js";
import ComparisonVisual from "./ComparisonVisual.jsx";
import DiagramVisual from "./DiagramVisual.jsx";
import FormulaVisual from "./FormulaVisual.jsx";
import { CycleVisual, StepsVisual, TimelineVisual } from "./StageVisuals.jsx";
import "./StudyVisual.css";

const ChartVisual = lazy(() => import("./ChartVisual.jsx"));

const KINDS = {
  steps: { label: "Steps", Icon: ListOrdered, Body: StepsVisual },
  cycle: { label: "Cycle", Icon: RefreshCw, Body: CycleVisual },
  comparison: { label: "Compare", Icon: Columns2, Body: ComparisonVisual },
  timeline: { label: "Timeline", Icon: CalendarRange, Body: TimelineVisual },
  formula: { label: "Formula", Icon: SquareFunction, Body: FormulaVisual },
  chart: { label: "Chart", Icon: ChartColumn, Body: ChartVisual },
  diagram: { label: "Diagram", Icon: Workflow, Body: DiagramVisual },
};

/** One explanation the student can play with. Draws nothing when the description is not usable. */
export default function StudyVisual({ actions = null, paused = false, visual }) {
  const clean = useMemo(() => normalizeStudyVisual(visual), [visual]);
  // The same content keeps its place when the page refreshes; new content starts over.
  const content = useMemo(() => JSON.stringify(clean), [clean]);
  if (!clean) return null;
  const { Body, Icon, label } = KINDS[clean.kind];
  return (
    <figure aria-label={`${label}: ${clean.title}`} className={`study-visual is-${clean.kind}`}>
      <figcaption>
        <span><Icon aria-hidden="true" size={14} />{label}</span>
        <strong>{clean.title}</strong>
        {actions}
      </figcaption>
      <Suspense fallback={<p className="study-visual-wait">Drawing the chart…</p>}>
        <Body key={content} paused={paused} visual={clean} />
      </Suspense>
      {clean.tip && <p className="study-visual-tip"><Lightbulb aria-hidden="true" size={15} />{clean.tip}</p>}
    </figure>
  );
}
