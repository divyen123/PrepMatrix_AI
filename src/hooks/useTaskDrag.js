import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const LIFT_DELAY = 260;
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 10;
const EDGE = 56;
const MAX_SCROLL_STEP = 16;
const MISS_MARGIN = 80;
const COLUMN_GAP = 10;

/**
 * An element's place on screen in its own CSS pixels. Wide screens draw the app
 * at 90%, where those differ from the pointer's.
 */
export function measureBlock(element) {
  const box = element.getBoundingClientRect();
  const zoom = box.width / element.offsetWidth || 1;
  return {
    height: element.offsetHeight,
    left: box.left / zoom,
    top: box.top / zoom,
    width: element.offsetWidth,
    zoom,
  };
}

/** The day under the pointer, or the nearest one when it is only just outside the columns. */
function dayAt(track, point) {
  const box = track.getBoundingClientRect();
  const x = Math.min(box.right - 1, Math.max(box.left + 1, point.x));
  const y = Math.min(box.bottom, Math.max(box.top, point.y));
  if (Math.hypot(point.x - x, point.y - y) > MISS_MARGIN) return null;
  const column = [...track.querySelectorAll("[data-workload-day]")].find((element) => {
    const { left, right } = element.getBoundingClientRect();
    return x >= left - COLUMN_GAP / 2 && x <= right + COLUMN_GAP / 2;
  });
  return column ? Number(column.dataset.workloadDay) : null;
}

/** The release of a drag also counts as a click, which must not tick the task off. */
function ignoreNextClick() {
  const ignore = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", ignore, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", ignore, true), 0);
}

/**
 * Drags a task block between day columns. A mouse lifts it after a few pixels,
 * and touch after a long press, so a swipe still scrolls. Near the edges the
 * columns scroll along. Returns the pointerdown handler for the track.
 */
export function useTaskDrag({ ghostRef, onDrop, onHover, onLift, trackRef }) {
  const handlers = useRef(null);
  const cancel = useRef(null);
  const lifted = useRef(false);

  useEffect(() => { handlers.current = { onDrop, onHover, onLift }; });

  // A layout effect, so a drag is over before the columns it follows are gone.
  useLayoutEffect(() => {
    const track = trackRef.current;
    // The browser decides whether a touch scrolls before any later listener is
    // added, so this one is always there and only acts during a drag.
    const holdStill = (event) => { if (lifted.current) event.preventDefault(); };
    track.addEventListener("touchmove", holdStill, { passive: false });
    track.addEventListener("contextmenu", holdStill);
    return () => {
      track.removeEventListener("touchmove", holdStill);
      track.removeEventListener("contextmenu", holdStill);
      cancel.current?.();
    };
  }, [trackRef]);

  return useCallback((event) => {
    const block = event.target.closest("[data-workload-key]");
    if (!block || !event.isPrimary || event.button !== 0) return;
    cancel.current?.();

    const isTouch = event.pointerType === "touch";
    const { pointerId } = event;
    const key = block.dataset.workloadKey;
    const start = { x: event.clientX, y: event.clientY };
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let point = start;
    let box = null;
    let over = null;
    let frame = 0;
    let timer = 0;
    let refused = false;

    const position = () => ({
      left: box.left + (point.x - start.x) / box.zoom,
      top: box.top + (point.y - start.y) / box.zoom,
    });
    const stop = () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      listeners.abort();
      cancel.current = null;
      lifted.current = false;
    };
    const finish = (dropped) => {
      const wasLifted = lifted.current;
      stop();
      if (dropped && (wasLifted || refused)) ignoreNextClick();
      if (wasLifted) handlers.current.onDrop(key, dropped ? over : null, position());
    };
    const follow = () => {
      const track = trackRef.current;
      const { left, right } = track.getBoundingClientRect();
      const pull = Math.min(0, point.x - left - EDGE) + Math.max(0, point.x - right + EDGE);
      if (pull) track.scrollLeft += Math.max(-MAX_SCROLL_STEP, Math.min(MAX_SCROLL_STEP, pull / 3));
      const place = position();
      if (ghostRef.current) ghostRef.current.style.transform = `translate(${place.left}px, ${place.top}px)`;
      const day = dayAt(track, point);
      if (day !== over) {
        over = day;
        handlers.current.onHover(day);
      }
      frame = window.requestAnimationFrame(follow);
    };
    const lift = () => {
      box = measureBlock(block);
      // A task that has to stay still sees its press out, so the release is not a click.
      refused = !handlers.current.onLift(key, box);
      if (refused) return;
      lifted.current = true;
      block.setPointerCapture(pointerId);
      follow();
    };

    window.addEventListener("pointermove", (move) => {
      if (move.pointerId !== pointerId) return;
      point = { x: move.clientX, y: move.clientY };
      if (lifted.current || refused) return;
      const distance = Math.hypot(point.x - start.x, point.y - start.y);
      if (isTouch && distance > TOUCH_SLOP) stop();
      else if (!isTouch && distance > MOUSE_SLOP) lift();
    }, options);
    window.addEventListener("pointerup", (up) => {
      if (up.pointerId !== pointerId) return;
      point = { x: up.clientX, y: up.clientY };
      over = dayAt(trackRef.current, point);
      finish(true);
    }, options);
    window.addEventListener("pointercancel", (gone) => { if (gone.pointerId === pointerId) finish(false); }, options);
    window.addEventListener("blur", () => finish(false), options);
    window.addEventListener("keydown", (press) => {
      if (press.key !== "Escape" || !lifted.current) return;
      press.preventDefault();
      press.stopPropagation();
      finish(false);
    }, { ...options, capture: true });
    if (isTouch) timer = window.setTimeout(lift, LIFT_DELAY);
    cancel.current = () => finish(false);
  }, [ghostRef, trackRef]);
}
