import { useMemo, useState } from "react";
import { shuffle } from "../utils/liveModels/shared.js";
import { visualQuestions } from "../utils/visualQuestions.js";

const MOST = 6;

/** A short test on one visual. The student answers by tapping the visual itself. */
export default function useVisualQuiz(visual) {
  const questions = useMemo(() => visualQuestions(visual), [visual]);
  const [test, setTest] = useState(null);
  const question = test?.queue[test.place] ?? null;
  const waiting = Boolean(question) && test.picked === null;
  const start = () => setTest({ queue: shuffle(Math.random, questions).slice(0, MOST), place: 0, picked: null, right: 0 });
  return {
    answer: (key) => { if (waiting) setTest({ ...test, picked: key, right: test.right + Number(key === question.answer) }); },
    isRight: Boolean(question) && test.picked === question.answer,
    /** The questions answered so far, the one on show included. */
    answered: test ? test.queue.slice(0, test.place + Number(!waiting)) : [],
    last: Boolean(test) && test.place === test.queue.length - 1,
    /** How an item looks once the student has answered. */
    lookOf: (key) => (!question || waiting ? "" : key === question.answer ? " is-good" : key === test.picked ? " is-stop" : ""),
    next: () => setTest({ ...test, place: test.place + 1, picked: null }),
    place: test?.place ?? 0,
    question,
    ready: questions.length > 1,
    right: test?.right ?? 0,
    start,
    stop: () => setTest(null),
    testing: Boolean(test),
    total: test?.queue.length ?? 0,
    waiting,
  };
}
