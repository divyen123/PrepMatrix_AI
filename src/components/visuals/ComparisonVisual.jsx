import { useState } from "react";
import useVisualQuiz from "../../hooks/useVisualQuiz.js";
import { SIDE_HUES } from "../../utils/studyVisualHues.js";
import { QuizButton, QuizControls, QuizPrompt } from "./VisualQuiz.jsx";

/** One fact at a time. Each goes under the heading it belongs to, so the table builds up again. */
function FactSorter({ columns, quiz }) {
  return (
    <div className="study-sorter">
      <div className="study-stage"><QuizPrompt quiz={quiz} /></div>
      <div className="study-sorter-columns" style={{ "--columns": columns.length }}>
        {columns.map((column, index) => (
          <section className="study-tone" key={column} style={{ "--hue": SIDE_HUES[index] }}>
            <button aria-disabled={!quiz.waiting || undefined} className={`study-bare${quiz.lookOf(index)}`} onClick={() => quiz.answer(index)} type="button"><b className="study-tile">{column}</b></button>
            {quiz.answered.filter((question) => question.answer === index).map((question) => (
              <p key={`${question.ask} ${question.fact}`}><span>{question.ask}</span>{question.fact}</p>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

export default function ComparisonVisual({ visual }) {
  const { columns, rows } = visual;
  const quiz = useVisualQuiz(visual);
  const [chosen, setChosen] = useState(null);
  if (quiz.testing) return <><FactSorter columns={columns} quiz={quiz} /><QuizControls quiz={quiz} /></>;
  const toneOf = (index) => `study-tone${chosen !== null && chosen !== index ? " is-quiet" : ""}`;
  return (
    <>
      <div aria-label={visual.title} className="study-compare" role="table" style={{ "--columns": columns.length }}>
        <div className="is-head" role="row">
          <span aria-label="Compared on" role="columnheader" />
          {columns.map((column, index) => (
            <div className={toneOf(index)} key={column} role="columnheader" style={{ "--hue": SIDE_HUES[index] }}>
              <button aria-pressed={chosen === index} className="study-bare" onClick={() => setChosen(chosen === index ? null : index)} type="button"><b className="study-tile">{column}</b></button>
            </div>
          ))}
        </div>
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} role="row">
            <span role="rowheader">{row.aspect}</span>
            {row.cells.map((cell, index) => <div className={toneOf(index)} key={index} role="cell" style={{ "--hue": SIDE_HUES[index] }}>{cell}</div>)}
          </div>
        ))}
      </div>
      <div className="study-visual-controls">
        <span>Tap a heading to read one side at a time</span>
        <QuizButton quiz={quiz} />
      </div>
    </>
  );
}
