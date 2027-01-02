import { lazy, Suspense, useMemo, useState } from "react";
import { CalendarRange, ChartColumn, Columns2, Hand, Lightbulb, ListOrdered, RefreshCw, SquareFunction, Workflow } from "lucide-react";
import { normalizeStudyVisual } from "../../utils/studyVisual.js";
import ComparisonVisual from "./ComparisonVisual.jsx";
import DiagramVisual from "./DiagramVisual.jsx";
import FormulaVisual from "./FormulaVisual.jsx";
import { CycleVisual, StepsVisual, TimelineVisual } from "./StageVisuals.jsx";
import "./StudyVisual.css";

const NotLoaded = () => <p className="study-visual-wait">This part did not load. Check your connection, then reload the page.</p>;
const later = (load) => lazy(() => load().catch(() => ({ default: NotLoaded })));
const ChartVisual = later(() => import("./ChartVisual.jsx"));
const LiveModel = later(() => import("./models/LiveModel.jsx"));

const KINDS = {
  steps: { label: "Steps", hue: 250, Icon: ListOrdered, Body: StepsVisual },
  cycle: { label: "Cycle", hue: 170, Icon: RefreshCw, Body: CycleVisual },
  comparison: { label: "Compare", hue: 294, Icon: Columns2, Body: ComparisonVisual },
  timeline: { label: "Timeline", hue: 66, Icon: CalendarRange, Body: TimelineVisual },
  formula: { label: "Formula", hue: 338, Icon: SquareFunction, Body: FormulaVisual },
  chart: { label: "Chart", hue: 154, Icon: ChartColumn, Body: ChartVisual },
  diagram: { label: "Diagram", hue: 22, Icon: Workflow, Body: DiagramVisual },
};
const MODEL_HUE = 120;
const NONE = Object.freeze([]);

/**
 * One topic the student can play with: the visual the AI described, any live models that fit, or both in tabs.
 * The AI's own visual opens first unless `modelsFirst` is set. Draws nothing when there is nothing to show.
 */
export default function StudyVisual({ actions = null, models = NONE, modelsFirst = false, paused = false, visual }) {
  const clean = useMemo(() => normalizeStudyVisual(visual), [visual]);
  // The same content keeps its place when the page refreshes; new content starts over.
  const content = useMemo(() => JSON.stringify(clean), [clean]);
  const live = models.map(({ id, name, options, title }) => ({ key: id, kind: "live", label: name, title, hue: MODEL_HUE, Icon: Hand, Body: LiveModel, props: { modelId: id, options } }));
  const own = clean ? [{ ...KINDS[clean.kind], key: "visual", kind: clean.kind, title: clean.title, props: { visual: clean } }] : NONE;
  const views = modelsFirst ? [...live, ...own] : [...own, ...live];
  const [chosen, setChosen] = useState(null);
  // Views stay mounted once opened, so going back to one finds it as it was left.
  const [opened, setOpened] = useState(NONE);
  if (!views.length) return null;
  const view = views.find((item) => item.key === chosen) ?? views[0];
  const open = (key) => {
    setOpened([...new Set([...opened, view.key, key])]);
    setChosen(key);
  };
  return (
    <figure aria-label={`${view.label}: ${view.title}`} className={`study-visual is-${view.kind}`}>
      <figcaption>
        {views.length > 1 ? (
          <div aria-label="Ways to see this topic" className="study-choice study-tabs" role="group">{views.map((item) => (
            <button aria-pressed={item === view} className="study-tone" key={item.key} onClick={() => open(item.key)} style={{ "--hue": item.hue }} type="button"><i><item.Icon aria-hidden="true" size={13} /></i>{item.label}</button>
          ))}</div>
        ) : <span className="study-tone" style={{ "--hue": view.hue }}><i><view.Icon aria-hidden="true" size={14} /></i>{view.label}</span>}
        <strong>{view.title}</strong>
        {view.key === "visual" && actions}
      </figcaption>
      {views.filter((item) => item === view || opened.includes(item.key)).map((item) => (
        <div hidden={item !== view} key={item.key}>
          <Suspense fallback={<p className="study-visual-wait">Getting it ready…</p>}>
            <item.Body key={item.key === "visual" ? content : item.key} paused={paused || item !== view} {...item.props} />
          </Suspense>
        </div>
      ))}
      {view.key === "visual" && clean.tip && <p className="study-visual-tip"><Lightbulb aria-hidden="true" size={15} />{clean.tip}</p>}
    </figure>
  );
}
