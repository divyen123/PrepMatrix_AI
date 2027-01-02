import { CircleCheck, CircleX, GraduationCap } from "lucide-react";

export function QuizPrompt({ quiz, className = "" }) {
  const { isRight, question, waiting } = quiz;
  const Verdict = isRight ? CircleCheck : CircleX;
  return (
    <div aria-live="polite" className={`study-quiz ${className}`}>
      <span>{question.ask}</span>
      {waiting ? <p key={quiz.place}>{question.clue}</p> : (
        <p className="study-quiz-answer" key={`${quiz.place} answered`}>
          <Verdict aria-hidden="true" className={isRight ? "is-right" : "is-wrong"} size={21} />
          <span><strong>{isRight ? "Right. " : "Not that one. "}</strong>{question.why}</span>
        </p>
      )}
    </div>
  );
}

/** Answers that are not drawn on the visual itself, as coloured keys: [{ key, label, hue }]. */
export function QuizAnswers({ options, quiz }) {
  return (
    <div className="study-quiz-answers">{options.map(({ hue, key, label }) => (
      <button aria-disabled={!quiz.waiting || undefined} className={`study-bare study-tone${quiz.lookOf(key)}`} key={key} onClick={() => quiz.answer(key)} style={{ "--hue": hue }} type="button"><b className="study-tile">{label}</b></button>
    ))}</div>
  );
}

export function QuizButton({ quiz }) {
  return quiz.ready && <button className="is-test" onClick={quiz.start} type="button"><GraduationCap aria-hidden="true" size={16} />Test yourself</button>;
}

/** Takes the place of a visual's own controls during a test. */
export function QuizControls({ quiz }) {
  const { last, place, right, total, waiting } = quiz;
  const done = last && !waiting;
  return (
    <div className="study-visual-controls">
      {!waiting && <button className="is-main study-tone" onClick={done ? quiz.start : quiz.next} style={{ "--hue": 250 }} type="button">{done ? "Test again" : "Next question"}</button>}
      <button onClick={quiz.stop} type="button">{done ? "Done" : "Stop the test"}</button>
      <span aria-live="polite" className="is-score">{done ? `You got ${right} of ${total} right` : `Question ${place + 1} of ${total}`}</span>
    </div>
  );
}
