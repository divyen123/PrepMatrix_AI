import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, Check, Minus, X } from "lucide-react";
import { buildExamResultMap } from "../utils/examResultMap";

const STATUS = {
  wrong: { label: "Wrong", Icon: X },
  blank: { label: "Not answered", Icon: Minus },
  right: { label: "Right", Icon: Check },
};

function Answer({ question }) {
  const ref = useRef(null);
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The whole topic, so the square that was tapped stays in sight above a long answer.
    ref.current.parentElement.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
  }, []);
  return (
    <div className="exam-result-answer" id="exam-result-answer" ref={ref}>
      <small>Question {question.number}{question.difficulty ? ` · ${question.difficulty}` : ""}{question.status === "blank" ? " · Not answered" : ""}</small>
      <h4>{question.question}</h4>
      <ul>
        {(question.options || []).map((option, index) => {
          const correct = index === question.correctOptionIndex;
          const chosen = index === question.selectedOptionIndex;
          return (
            <li className={correct ? "is-right" : chosen ? "is-wrong" : ""} key={index}>
              <i aria-hidden="true">{correct ? <Check size={13} /> : chosen ? <X size={13} /> : String.fromCharCode(65 + index)}</i>
              <span>{option}</span>
              {(correct || chosen) && <small>{correct && chosen ? "Your answer, correct" : correct ? "Correct answer" : "Your answer"}</small>}
            </li>
          );
        })}
      </ul>
      {question.explanation && <p>{question.explanation}</p>}
    </div>
  );
}

/** One square per question, grouped by topic with the weakest first. */
export default function ExamResultMap({ isPlanned, onPlan, questions }) {
  const topics = useMemo(() => buildExamResultMap(questions), [questions]);
  const [openNumber, setOpenNumber] = useState(0);
  const all = topics.flatMap((topic) => topic.questions);

  return (
    <div className="exam-result-map">
      <p className="exam-result-map-key">
        {Object.entries(STATUS).map(([status, look]) => (
          <span className={`is-${status}`} key={status}><look.Icon aria-hidden="true" size={13} />{look.label} <b>{all.filter((question) => question.status === status).length}</b></span>
        ))}
        <span>Tap a question to see its answer.</span>
      </p>
      <ol aria-label="Topics, weakest first">
        {topics.map((topic, row) => {
          const open = topic.questions.find((question) => question.number === openNumber);
          const planned = isPlanned(topic);
          return (
            <li key={topic.key}>
              <div className="exam-result-topic">
                <h3>{topic.name}<small>{topic.right} of {topic.questions.length} right</small></h3>
                <div className="exam-result-squares">
                  {topic.questions.map((question, index) => {
                    const { Icon, label } = STATUS[question.status];
                    const expanded = question === open;
                    return (
                      <button aria-controls={expanded ? "exam-result-answer" : undefined} aria-expanded={expanded} aria-label={`Question ${question.number}, ${label.toLowerCase()}`}
                        className={`is-${question.status}`} key={question.number} onClick={() => setOpenNumber(expanded ? 0 : question.number)}
                        style={{ animationDelay: `${Math.min(row * 50 + index * 25, 600)}ms` }} type="button">
                        {question.number}<Icon aria-hidden="true" size={12} strokeWidth={3} />
                      </button>
                    );
                  })}
                </div>
                {topic.right < topic.questions.length && (
                  <div aria-live="polite">
                    <button aria-label={planned ? `${topic.name} is in your plan` : `Add ${topic.name} to planner`} className="exam-result-plan" disabled={planned} onClick={() => onPlan(topic)} type="button">
                      {planned ? <><Check aria-hidden="true" size={14} /> In your plan</> : <><CalendarPlus aria-hidden="true" size={14} /> Add to planner</>}
                    </button>
                  </div>
                )}
              </div>
              {open && <Answer key={open.number} question={open} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
