import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion as Motion, useAnimate, useReducedMotion } from "motion/react";

const MOVE = { type: "spring", stiffness: 330, damping: 29, mass: 0.9 };
const AT_ONCE = { duration: 0 };

function useWidth(start) {
  const ref = useRef(null);
  const [width, setWidth] = useState(start);
  useLayoutEffect(() => {
    const element = ref.current;
    const measure = () => { if (element.clientWidth) setWidth(element.clientWidth); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Where a line from the middle of one shape leaves its edge, on the way to another point. */
function edgeOf({ x, y, width, height, round }, toX, toY, gap) {
  const dx = toX - x;
  const dy = toY - y;
  const length = Math.hypot(dx, dy) || 1;
  const reach = round ? width / 2 : Math.min(width / 2 / (Math.abs(dx) || 1e-6), height / 2 / (Math.abs(dy) || 1e-6)) * length;
  const part = Math.min(reach + gap, length / 2) / length;
  return [x + dx * part, y + dy * part];
}

/**
 * Draws one moment of a live model. Everything has a fixed identity, so a change of place becomes a movement.
 * With `onTap`, tiles are buttons, and with `asking` the empty places are too. With `held` they stay buttons that
 * do nothing for now, so the keyboard keeps its place.
 */
export default function Board({ asking = false, enter = [0, -1], exit = [0, -1], held = false, label, looks = {}, onTap, stopKey = 0, view }) {
  const arrow = useId();
  const still = useReducedMotion();
  const [ref, width] = useWidth(320);
  const [scope, animate] = useAnimate();
  const move = still ? AT_ONCE : MOVE;
  const cell = Math.min(view.cell, width / view.columns);
  const row = view.row * (0.45 + 0.55 * Math.min(1, cell / view.cell));
  const most = view.most ?? 54;

  useEffect(() => {
    if (stopKey && !still) animate(scope.current, { x: [0, -7, 6, -4, 3, 0] }, { duration: 0.36 });
  }, [animate, scope, still, stopKey]);

  const Tile = onTap || held ? "button" : "div";
  const press = (id, name) => (Tile === "div" ? {} : { "aria-disabled": held || undefined, "aria-label": name, onClick: () => !held && onTap(id), type: "button" });

  const shape = (item) => {
    const place = { x: item.x * cell, y: item.y * row, round: item.round };
    if (item.bar) return { ...place, width: cell * 0.78, height: item.height * row };
    if (item.width) return { ...place, width: item.width * cell, height: (item.height ?? 0.86) * row };
    const side = Math.min((item.size ?? 0.84) * cell, most);
    return { ...place, width: side, height: item.low ? Math.min(side, row * 0.78) : side };
  };
  const shapes = new Map([...(view.slots || []), ...view.tiles].map((item) => [item.id, shape(item)]));
  const line = ({ from, to, plain }) => {
    const [start, end] = [shapes.get(from), shapes.get(to)];
    const [x1, y1] = edgeOf(start, end.x, end.y, plain ? -2 : 2);
    const [x2, y2] = edgeOf(end, start.x, start.y, plain ? -2 : 5);
    return { x1, y1, x2, y2 };
  };

  return (
    <div className="live-board" ref={ref}>
      <div aria-label={label} className={asking ? "live-board-area is-asking" : "live-board-area"} ref={scope} role="group" style={{ width: view.columns * cell, height: view.rows * row, "--live-text": `${Math.max(11, Math.min(18, Math.min(cell, most) * 0.4))}px` }}>
        {(view.boxes || []).map((box) => {
          const { x, y, width: wide, height } = shape(box);
          return <Motion.div animate={{ x: x - wide / 2, y: y - height / 2, width: wide, height }} className={`live-box is-${box.look}`} initial={false} key={box.id} transition={move} />;
        })}
        {(view.slots || []).map((slot) => {
          const { x, y, width: wide, height } = shapes.get(slot.id);
          const Slot = asking && slot.look !== "cell" && slot.look !== "null" ? "button" : "div";
          const tone = slot.hue === undefined ? "" : " study-tone";
          return (
            <Slot
              className={`live-slot is-${slot.look || "place"}${tone}${looks[slot.id] ? ` is-${looks[slot.id]}` : ""}${slot.chosen ? " is-chosen" : ""}`}
              key={slot.id}
              style={{ left: x - wide / 2, top: y - height / 2, width: wide, height, "--hue": slot.hue }}
              {...(Slot === "button" ? press(slot.id, slot.name) : {})}
            >
              {slot.text !== undefined && <b>{slot.text}</b>}
              {slot.label !== undefined && <small>{slot.label}</small>}
            </Slot>
          );
        })}
        {view.links?.length > 0 && (
          <svg aria-hidden="true" className="live-links">
            <defs>
              <marker id={arrow} markerHeight="9" markerUnits="userSpaceOnUse" markerWidth="9" orient="auto" refX="6" refY="4.5" viewBox="0 0 9 9"><path d="M1 1L7.5 4.5L1 8Z" /></marker>
            </defs>
            <AnimatePresence initial={false}>
              {view.links.map((link) => (
                <Motion.line
                  animate={{ ...line(link), opacity: 1 }}
                  className={link.used ? "is-used" : ""}
                  exit={{ opacity: 0 }}
                  initial={{ ...line(link), opacity: 0 }}
                  key={link.id}
                  markerEnd={link.plain ? undefined : `url(#${arrow})`}
                  transition={move}
                />
              ))}
            </AnimatePresence>
          </svg>
        )}
        <AnimatePresence initial={false}>
          {view.tiles.map((tile) => {
            const { x, y, width: wide, height } = shapes.get(tile.id);
            const place = { x: x - wide / 2, y: y - height / 2 };
            const away = ([across, down]) => ({ x: place.x + across * cell, y: place.y + down * row, opacity: 0 });
            const flags = ["bar", "round", "closed", "pale", "faded", "done", "chosen"].filter((flag) => tile[flag]).map((flag) => ` is-${flag}`).join("");
            return (
              <Motion.div
                animate={{ ...place, opacity: 1 }}
                className={`live-tile study-tone${flags}${looks[tile.id] ? ` is-${looks[tile.id]}` : ""}`}
                exit={away(exit)}
                initial={away(enter)}
                key={tile.id}
                style={{ width: wide, height, "--hue": tile.hue }}
                transition={move}
              >
                <Tile className="study-bare" {...press(tile.id, tile.name ?? String(tile.value))}>
                  <b className="study-tile">{tile.closed ? "?" : tile.value}</b>
                </Tile>
                {tile.badge && <span aria-hidden="true" className="live-tile-badge">{tile.badge}</span>}
                {tile.index !== undefined && <small aria-hidden="true">{tile.index}</small>}
              </Motion.div>
            );
          })}
        </AnimatePresence>
        {(view.tags || []).filter((tag) => !tag.hidden).map((tag) => (
          <Motion.div animate={{ x: tag.x * cell, y: tag.y * row }} aria-hidden="true" className={`live-tag points-${tag.points}`} initial={false} key={tag.id} transition={move}><span>{tag.text}</span></Motion.div>
        ))}
      </div>
    </div>
  );
}
