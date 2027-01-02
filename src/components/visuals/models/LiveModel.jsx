import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CircleCheck, CircleX, GraduationCap, Pause, Play, RotateCcw } from "lucide-react";
import { LIVE_MODELS } from "../../../utils/liveModels/index.js";
import { plural } from "../../../utils/liveModels/shared.js";
import Board from "./Board.jsx";
import "./LiveModel.css";

const SPEEDS = [{ id: 1, label: "Slow" }, { id: 1.8, label: "Medium" }, { id: 3.2, label: "Fast" }];
const SHORTEST_HOLD = 750;
/** The colour of a main button that has no tile of its own to show. */
const PLAIN_HUE = 250;

/** Long enough to read the sentence once. Long runs, such as a sort, can be sped up. */
const holdFor = (frame, speed) => Math.max(SHORTEST_HOLD, 500 + frame.note.length * 24) / speed;

const choicesOf = (model, state) => Object.fromEntries((model.options?.(state) || []).map((option) => [option.id, option.value]));

/** What the model shows first: a finished moment, or a whole run waiting for Play. */
function opening(model, state, random) {
  if (model.auto) return model.run(state, { id: model.auto }, random);
  return [{ state, note: model.hint || "Choose an action and watch what happens." }];
}

/** A working copy of a data structure or algorithm. The student runs it, and can be tested on what it does next. */
export default function LiveModel({ modelId, options, paused = false }) {
  const model = LIVE_MODELS[modelId];
  const [run, setRun] = useState(() => ({ frames: opening(model, model.start(Math.random, options), Math.random), index: 0, number: 0 }));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // While testing: { question, answer, right, total }. Without an answer the model waits for a tap.
  const [test, setTest] = useState(null);

  const { frames, index, number } = run;
  const last = frames.length - 1;
  const frame = frames[index];
  const { state } = frame;
  const settled = frames[last].state;
  const waiting = test && !test.answer;
  const steppable = frames.length > 1 && !waiting;
  const atEnd = index === last && last > 0;

  useEffect(() => {
    if (!playing || paused) return undefined;
    const timer = window.setTimeout(() => {
      setRun((current) => ({ ...current, index: Math.min(index + 1, last) }));
      if (index + 1 >= last) setPlaying(false);
    }, holdFor(frame, model.auto ? speed : 1));
    return () => window.clearTimeout(timer);
  }, [frame, index, last, model.auto, paused, playing, speed]);

  const show = (next, play = next.length > 1) => {
    setRun({ frames: next, index: 0, number: number + 1 });
    setPlaying(play);
  };
  // A new action starts from where the last one ends, even when it is still being shown.
  const act = (action) => show(model.run(settled, action, Math.random), !model.auto);
  const choose = (option, value) => {
    const next = model.choose?.(settled, option, value, Math.random) ?? model.start(Math.random, { ...choicesOf(model, settled), [option]: value });
    show(opening(model, next, Math.random), false);
  };
  const goTo = (target) => {
    setPlaying(false);
    setRun({ ...run, index: Math.min(last, Math.max(0, target)) });
  };
  const toggle = () => {
    if (!playing && index === last) setRun({ ...run, index: 0 });
    setPlaying(!playing);
  };

  const ask = (score = { right: 0, total: 0 }) => {
    let question;
    for (let tries = 0; tries < 6; tries += 1) {
      question = model.ask(Math.random, choicesOf(model, settled));
      if (question.ask !== test?.question.ask) break;
    }
    setTest({ question, answer: null, ...score });
    show([{ state: question.state, looks: question.looks, note: question.ask }]);
  };
  const answer = (id) => {
    const { question } = test;
    const right = question.answers.includes(id);
    const note = question.why;
    const verdict = { state: question.state, looks: { ...question.looks, [question.answers[0]]: "good", ...(right ? { [id]: "good" } : { [id]: "stop" }) }, note };
    const shown = [verdict];
    for (const action of question.then || []) shown.push(...model.run(shown.at(-1).state, action, Math.random));
    shown.push(...(question.frames || []));
    setTest({ ...test, answer: { id, right }, right: test.right + Number(right), total: test.total + 1 });
    show(shown.map((item) => ({ ...item, note })));
  };
  const leave = () => {
    setTest(null);
    show(opening(model, model.start(Math.random, choicesOf(model, settled)), Math.random), false);
  };

  const tap = waiting ? answer : test || !model.tap ? undefined : (id) => {
    const action = model.tap(settled, id);
    if (action) act(action);
  };
  const view = model.draw(state);
  // The light on the stage takes the colour of what the sentence is about.
  const light = view.tiles.find((tile) => ["active", "good"].includes(frame.looks?.[tile.id]) && !tile.closed)?.hue;
  const cost = test ? "" : frame.cost ?? (frame.steps > 0 ? plural(frame.steps, "step") : "");
  const Verdict = test?.answer ? (test.answer.right ? CircleCheck : CircleX) : null;

  const steps = (steppable || model.auto) && (
    <div aria-label="Go through it step by step" className="live-steps" role="group">
      <button aria-label="Previous step" disabled={index === 0} onClick={() => goTo(index - 1)} type="button"><ChevronLeft aria-hidden="true" size={17} /></button>
      <button className={model.auto ? "is-main study-tone" : ""} onClick={toggle} style={model.auto ? { "--hue": PLAIN_HUE } : undefined} type="button">
        {playing ? <Pause aria-hidden="true" size={14} /> : atEnd ? <RotateCcw aria-hidden="true" size={14} /> : <Play aria-hidden="true" size={14} />}
        {playing ? "Pause" : atEnd ? "Replay" : "Play"}
      </button>
      <button aria-label="Next step" disabled={index === last} onClick={() => goTo(index + 1)} type="button"><ChevronRight aria-hidden="true" size={17} /></button>
    </div>
  );

  return (
    <div className={`live-model is-${model.id}${model.layout === "side" ? " has-side" : ""}`}>
      {!test && model.options && (
        <div className="live-options">
          {model.options(settled).map((option) => (
            <div aria-label={option.label} className="study-choice" key={option.id} role="group">
              {option.values.map((value) => (
                <button aria-pressed={value.id === option.value} key={value.id} onClick={() => choose(option.id, value.id)} type="button">{value.label}</button>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="live-scene">
        <div className="study-stage" style={light === undefined ? undefined : { "--stage-hue": light }}>
          {view.wanted && <p className="live-wanted">{view.wanted.label}<b>{view.wanted.value}</b></p>}
          <Board
            asking={Boolean(waiting)}
            enter={model.enter}
            exit={model.exit}
            held={Boolean(test?.answer)}
            label={model.describe(state)}
            looks={frame.looks}
            onTap={tap}
            stopKey={frame.stop || (test?.answer && !test.answer.right && index === 0) ? number : 0}
            view={view}
          />
        </div>
        <div className="live-panel">
          <div className="live-words">
            <p aria-live={playing && !test ? "off" : "polite"} className="live-note">
              {Verdict && <Verdict aria-hidden="true" className={test.answer.right ? "is-right" : "is-wrong"} size={21} />}
              <span>{test?.answer && <strong>{test.answer.right ? "Right. " : "Not that one. "}</strong>}{frame.note}</span>
            </p>
            {view.output?.length > 0 && (
              <dl className="live-output">{view.output.map((item) => (
                <div key={item.label}><dt>{item.label}</dt><dd>{item.values.length ? item.values.map((value, place) => <b key={place}>{value}</b>) : item.empty}</dd></div>
              ))}</dl>
            )}
            {cost && <p className="live-cost">{cost}</p>}
          </div>
          {test ? (
            <div className="study-visual-controls">
              {test.answer && <button className="is-main study-tone" onClick={() => ask(test)} style={{ "--hue": PLAIN_HUE }} type="button">Next question</button>}
              <button onClick={leave} type="button">Stop the test</button>
              <span aria-live="polite" className="is-score">{test.total ? `${test.right} of ${test.total} right` : "Tap your answer on the model"}</span>
            </div>
          ) : (
            <div className="study-visual-controls">
              {model.auto && steps}
              {model.auto && last > 12 && (
                <div aria-label="Speed" className="study-choice" role="group">{SPEEDS.map((item) => (
                  <button aria-pressed={speed === item.id} key={item.id} onClick={() => setSpeed(item.id)} type="button">{item.label}</button>
                ))}</div>
              )}
              {model.actions(settled).map((action) => (
                <button
                  className={action.main ? "is-main study-tone" : ""}
                  disabled={action.disabled}
                  key={action.id}
                  onClick={() => act({ id: action.id })}
                  style={action.main ? { "--hue": action.tile?.hue ?? PLAIN_HUE } : undefined}
                  type="button"
                >
                  {action.label}
                  {action.tile && <i className="live-value study-tone" style={{ "--hue": action.tile.hue }}>{action.tile.value}</i>}
                </button>
              ))}
              {!model.auto && steps}
              <button className="is-test" onClick={() => ask()} type="button"><GraduationCap aria-hidden="true" size={16} />Test yourself</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
