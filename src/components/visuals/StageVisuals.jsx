import { useMemo, useState } from "react";
import useStagePlayer from "../../hooks/useStagePlayer.js";
import useVisualQuiz from "../../hooks/useVisualQuiz.js";
import { hueOf } from "../../utils/studyVisualHues.js";
import { placeEvents, timeSince } from "../../utils/timelineScale.js";
import StageControls from "./StageControls.jsx";
import { QuizAnswers, QuizPrompt } from "./VisualQuiz.jsx";

function StageList({ items, player, quiz, rail = false }) {
  return (
    <ol className={`study-stages${rail ? " has-rail" : ""}${quiz.testing ? " is-testing" : ""}`}>
      {items.map((item, index) => {
        const active = !quiz.testing && index === player.index;
        const done = !quiz.testing && rail && index < player.index;
        return (
          <li
            className={`study-tone${active ? " is-active" : done ? " is-done" : ""}${quiz.lookOf(index)}`}
            key={index}
            style={{ "--hue": hueOf(index, items.length), "--next-hue": hueOf(index + 1, items.length) }}
          >
            <button aria-current={active ? "step" : undefined} onClick={() => (quiz.testing ? quiz.answer(index) : player.goTo(index))} type="button">
              <i aria-hidden="true">{index + 1}</i><strong>{item.label}</strong>
            </button>
            {item.detail && !quiz.testing && <div aria-hidden={!active} className="study-stages-detail"><p>{item.detail}</p></div>}
          </li>
        );
      })}
    </ol>
  );
}

const KEY_GAP = 106;

/** The same steps as a belt of keys that can be dragged along. Wide cards only; the words below it are the current step's. */
function StepBelt({ items, player }) {
  const [drag, setDrag] = useState(null);
  const last = items.length - 1;
  const scaleOf = (element) => element.getBoundingClientRect().width / element.offsetWidth || 1;
  const release = (event) => {
    if (!drag) return;
    const box = event.currentTarget.getBoundingClientRect();
    const scale = scaleOf(event.currentTarget);
    const moved = Math.abs(drag.by) > 6
      ? Math.round(-drag.by / KEY_GAP)
      : Math.round((event.clientX - box.left - box.width / 2) / scale / KEY_GAP);
    setDrag(null);
    const target = Math.min(last, Math.max(0, player.index + moved));
    if (target !== player.index) player.goTo(target);
  };
  return (
    <div className="study-stage study-belt" style={{ "--stage-hue": hueOf(player.index, items.length) }}>
      <div
        aria-hidden="true"
        className={drag ? "study-belt-track is-dragged" : "study-belt-track"}
        onPointerCancel={() => setDrag(null)}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          setDrag({ from: event.clientX, by: 0 });
        }}
        onPointerMove={(event) => { if (drag) setDrag({ ...drag, by: (event.clientX - drag.from) / scaleOf(event.currentTarget) }); }}
        onPointerUp={release}
      >
        <div style={{ transform: `translateX(${(drag?.by || 0) - player.index * KEY_GAP}px)` }}>
          <i style={{ width: last * KEY_GAP, background: `linear-gradient(90deg, ${items.map((_, index) => `oklch(0.76 0.145 ${hueOf(index, items.length)})`).join(", ")})` }} />
          {items.map((_, index) => {
            const away = Math.abs(index - player.index);
            return (
              <span className={`study-tone${away ? away > 1 ? " is-far" : " is-near" : ""}`} key={index} style={{ left: index * KEY_GAP, "--hue": hueOf(index, items.length) }}>
                <b className="study-tile">{index + 1}</b>
              </span>
            );
          })}
        </div>
      </div>
      <div className="study-belt-words">
        {items.map((item, index) => (
          <div
            aria-hidden={index !== player.index}
            className={`study-tone${index === player.index ? " is-active" : index < player.index ? " is-before" : ""}`}
            key={index}
            style={{ "--hue": hueOf(index, items.length) }}
          ><strong>{item.label}</strong>{item.detail && <p>{item.detail}</p>}</div>
        ))}
      </div>
    </div>
  );
}

export function StepsVisual({ visual, paused }) {
  const { items } = visual;
  const quiz = useVisualQuiz(visual);
  const player = useStagePlayer(items, { paused: paused || quiz.testing });
  return (
    <>
      <div className="study-steps">
        <StageList items={items} player={player} quiz={quiz} rail />
        {quiz.testing ? <div className="study-stage"><QuizPrompt quiz={quiz} /></div> : <StepBelt items={items} player={player} />}
      </div>
      <StageControls count={items.length} noun="Step" player={player} quiz={quiz} />
    </>
  );
}

const RING = { size: 300, radius: 116, node: 25 };

function ringPoint(turn, radius = RING.radius) {
  const angle = turn * Math.PI * 2 - Math.PI / 2;
  return [RING.size / 2 + Math.cos(angle) * radius, RING.size / 2 + Math.sin(angle) * radius].map((value) => Number(value.toFixed(2)));
}

export function CycleVisual({ visual, paused }) {
  const { items } = visual;
  const count = items.length;
  const quiz = useVisualQuiz(visual);
  const player = useStagePlayer(items, { loop: true, paused: paused || quiz.testing });
  const space = (RING.node + 9) / (Math.PI * 2 * RING.radius);
  const following = items[(player.index + 1) % count];
  /** The stage nearest to the pointer, all the way round the ring. */
  const nearest = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const turn = Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) / (Math.PI * 2) + 1.25;
    return Math.round((turn % 1) * count) % count;
  };
  const follow = (event) => {
    const target = nearest(event);
    if (target !== player.index) player.goTo(target);
  };
  return (
    <>
      <div className="study-cycle">
        <div className="study-stage" style={{ "--stage-hue": hueOf(player.index, count) }}>
          <div
            aria-hidden="true"
            className="study-cycle-ring"
            onPointerDown={(event) => {
              if (quiz.testing) { quiz.answer(nearest(event)); return; }
              event.currentTarget.setPointerCapture?.(event.pointerId);
              follow(event);
            }}
            onPointerMove={(event) => { if (!quiz.testing && event.currentTarget.hasPointerCapture?.(event.pointerId)) follow(event); }}
          >
            <svg viewBox={`0 0 ${RING.size} ${RING.size}`}>
              {items.map((_, index) => {
                const start = ringPoint(index / count + space);
                const tip = (index + 1) / count - space;
                const left = ringPoint(tip - 0.017, RING.radius + 7);
                const right = ringPoint(tip - 0.017, RING.radius - 7);
                return (
                  <g className={`study-cycle-arc study-tone${!quiz.testing && index === player.index ? " is-next" : ""}`} key={index} style={{ "--hue": hueOf(index, count) }}>
                    <path d={`M${start} A${RING.radius} ${RING.radius} 0 0 1 ${ringPoint(tip)}`} />
                    <path d={`M${left} L${ringPoint(tip)} L${right}`} />
                  </g>
                );
              })}
            </svg>
            {!quiz.testing && <div className="study-cycle-marker study-tone" style={{ transform: `rotate(${player.position / count}turn)`, "--hue": hueOf(player.index, count) }}><i /></div>}
            {items.map((_, index) => {
              const [x, y] = ringPoint(index / count);
              return (
                <span
                  className={`study-cycle-stage study-tone${!quiz.testing && index === player.index ? " is-active" : ""}${quiz.lookOf(index)}`}
                  key={index}
                  style={{ left: `${x / RING.size * 100}%`, top: `${y / RING.size * 100}%`, "--hue": hueOf(index, count) }}
                ><b className="study-tile">{index + 1}</b></span>
              );
            })}
            {!quiz.testing && <p key={player.index}><strong>{items[player.index].label}</strong><span>then {following.label}</span></p>}
          </div>
        </div>
        <div>
          {quiz.testing && <QuizPrompt quiz={quiz} />}
          <StageList items={items} player={player} quiz={quiz} />
        </div>
      </div>
      <StageControls count={count} noun="Stage" player={player} quiz={quiz} />
    </>
  );
}

const SHORT_MARKER = 5;

export function TimelineVisual({ visual, paused }) {
  const { items } = visual;
  const last = items.length - 1;
  const quiz = useVisualQuiz(visual);
  const player = useStagePlayer(items, { paused: paused || quiz.testing });
  const places = useMemo(() => placeEvents(items), [items]);
  const active = items[player.index];
  const shown = quiz.testing ? quiz.waiting ? null : quiz.question.answer : player.index;
  const named = items.every((item) => item.marker.length <= SHORT_MARKER);
  const follow = (event) => {
    if (quiz.testing) return;
    const box = event.currentTarget.getBoundingClientRect();
    const along = (event.clientX - box.left) / box.width;
    const target = places.reduce((best, place, index) => (Math.abs(place - along) < Math.abs(places[best] - along) ? index : best), 0);
    if (target !== player.index) player.goTo(target);
  };
  return (
    <>
      <div className={`study-timeline${named ? " has-names" : ""}`} style={{ "--stage-hue": hueOf(shown ?? 0, items.length) }}>
        <div
          className="study-timeline-axis"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            follow(event);
          }}
          onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) follow(event); }}
        >
          <span aria-hidden="true" className="study-timeline-line" style={{ "--reached": shown === null ? 0 : places[shown] }}>
            <i style={{ background: `linear-gradient(90deg, ${items.map((_, index) => `oklch(0.76 0.145 ${hueOf(index, items.length)}) ${(places[index] * 100).toFixed(1)}%`).join(", ")})` }} />
          </span>
          {items.map((item, index) => (
            <span
              aria-hidden="true"
              className={`study-timeline-dot study-tone${index === shown ? " is-active" : shown !== null && index < shown ? " is-done" : ""}`}
              key={index}
              style={{ left: `${places[index] * 100}%`, "--hue": hueOf(index, items.length) }}
            ><i />{named && <small>{item.marker}</small>}</span>
          ))}
          {!quiz.testing && (
            <input
              aria-label={`Move through ${visual.title}`}
              aria-valuetext={`${active.marker}: ${active.label}`}
              max={last}
              min={0}
              onChange={(event) => player.goTo(Number(event.target.value))}
              step={1}
              type="range"
              value={player.index}
            />
          )}
        </div>
        {!named && <div aria-hidden="true" className="study-timeline-ends"><span>{items[0].marker}</span><span>{items[last].marker}</span></div>}
        <div className="study-stage">
          {quiz.testing ? (
            <>
              <QuizPrompt quiz={quiz} />
              <QuizAnswers options={items.map((item, index) => ({ key: index, label: item.marker, hue: hueOf(index, items.length) }))} quiz={quiz} />
            </>
          ) : (
            <div className="study-timeline-events">
              {items.map((item, index) => (
                <article
                  aria-hidden={index !== player.index}
                  className={`study-tone${index === player.index ? " is-active" : index < player.index ? " is-before" : ""}`}
                  key={index}
                  style={{ "--hue": hueOf(index, items.length) }}
                >
                  <span>{item.marker}{timeSince(items, index) && <small>{timeSince(items, index)}</small>}</span>
                  <div><strong>{item.label}</strong>{item.detail && <p>{item.detail}</p>}</div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
      <StageControls count={items.length} noun="Event" player={player} quiz={quiz} />
    </>
  );
}
