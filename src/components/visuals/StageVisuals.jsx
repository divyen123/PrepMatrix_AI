import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import useStagePlayer from "../../hooks/useStagePlayer.js";

function StageControls({ player, count, noun }) {
  const label = player.playing ? "Pause" : player.atEnd ? "Replay" : "Play";
  const Icon = player.playing ? Pause : player.atEnd ? RotateCcw : Play;
  return (
    <div className="study-visual-controls">
      <button aria-label={`Previous ${noun}`} disabled={player.atStart} onClick={player.back} type="button"><ChevronLeft aria-hidden="true" size={17} /></button>
      <button className="is-main" onClick={player.toggle} type="button"><Icon aria-hidden="true" size={14} />{label}</button>
      <button aria-label={`Next ${noun}`} disabled={player.atEnd} onClick={player.next} type="button"><ChevronRight aria-hidden="true" size={17} /></button>
      <span aria-live={player.playing ? "off" : "polite"}>{noun} {player.index + 1} of {count}</span>
    </div>
  );
}

function StageList({ items, player, rail = false }) {
  return (
    <ol className={`study-stages${rail ? " has-rail" : ""}`}>
      {items.map((item, index) => {
        const active = index === player.index;
        return (
          <li className={active ? "is-active" : rail && index < player.index ? "is-done" : ""} key={index}>
            <button aria-current={active ? "step" : undefined} onClick={() => player.goTo(index)} type="button">
              <i aria-hidden="true">{index + 1}</i><strong>{item.label}</strong>
            </button>
            {item.detail && <div aria-hidden={!active} className="study-stages-detail"><p>{item.detail}</p></div>}
          </li>
        );
      })}
    </ol>
  );
}

export function StepsVisual({ visual, paused }) {
  const player = useStagePlayer(visual.items, { paused });
  return (
    <>
      <StageList items={visual.items} player={player} rail />
      <StageControls count={visual.items.length} noun="Step" player={player} />
    </>
  );
}

const RING = { size: 240, radius: 88, node: 19 };

function ringPoint(turn, radius = RING.radius) {
  const angle = turn * Math.PI * 2 - Math.PI / 2;
  return [RING.size / 2 + Math.cos(angle) * radius, RING.size / 2 + Math.sin(angle) * radius].map((value) => Number(value.toFixed(2)));
}

export function CycleVisual({ visual, paused }) {
  const count = visual.items.length;
  const player = useStagePlayer(visual.items, { loop: true, paused });
  const space = (RING.node + 7) / (Math.PI * 2 * RING.radius);
  return (
    <>
      <div className="study-cycle">
        <div className="study-cycle-ring">
          <svg aria-hidden="true" viewBox={`0 0 ${RING.size} ${RING.size}`}>
            {visual.items.map((_, index) => {
              const start = ringPoint(index / count + space);
              const end = ringPoint((index + 1) / count - space);
              const tip = (index + 1) / count - space;
              const left = ringPoint(tip - 0.018, RING.radius + 6);
              const right = ringPoint(tip - 0.018, RING.radius - 6);
              return (
                <g className={index === player.index ? "study-cycle-arc is-next" : "study-cycle-arc"} key={index}>
                  <path d={`M${start} A${RING.radius} ${RING.radius} 0 0 1 ${end}`} />
                  <path d={`M${left} L${end} L${right}`} />
                </g>
              );
            })}
            <g className="study-cycle-marker" style={{ transform: `rotate(${player.position / count}turn)` }}>
              <circle cx={RING.size / 2} cy={RING.size / 2 - RING.radius} r={RING.node + 5} />
            </g>
            {visual.items.map((_, index) => {
              const [x, y] = ringPoint(index / count);
              return (
                <g className={index === player.index ? "study-cycle-stage is-active" : "study-cycle-stage"} key={index} onClick={() => player.goTo(index)}>
                  <circle cx={x} cy={y} r={RING.node} />
                  <text dy=".36em" textAnchor="middle" x={x} y={y}>{index + 1}</text>
                </g>
              );
            })}
          </svg>
          <strong aria-hidden="true" key={player.index}>{visual.items[player.index].label}</strong>
        </div>
        <StageList items={visual.items} player={player} />
      </div>
      <StageControls count={count} noun="Stage" player={player} />
    </>
  );
}

export function TimelineVisual({ visual, paused }) {
  const { items } = visual;
  const last = items.length - 1;
  const player = useStagePlayer(items, { paused });
  const active = items[player.index];
  return (
    <>
      <div className="study-timeline" style={{ "--reached": player.index / last }}>
        <div className="study-timeline-axis">
          <span aria-hidden="true" className="study-timeline-line" />
          {items.map((item, index) => (
            <span
              aria-hidden="true"
              className={`study-timeline-dot${index === player.index ? " is-active" : index < player.index ? " is-done" : ""}`}
              key={index}
              style={{ left: `${index / last * 100}%` }}
            />
          ))}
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
        </div>
        <div aria-hidden="true" className="study-timeline-ends"><span>{items[0].marker}</span><span>{items[last].marker}</span></div>
        <div className="study-timeline-events">
          {items.map((item, index) => (
            <article
              aria-hidden={index !== player.index}
              className={index === player.index ? "is-active" : index < player.index ? "is-before" : ""}
              key={index}
            >
              <span>{item.marker}</span>
              <div><strong>{item.label}</strong>{item.detail && <p>{item.detail}</p>}</div>
            </article>
          ))}
        </div>
      </div>
      <StageControls count={items.length} noun="Event" player={player} />
    </>
  );
}
