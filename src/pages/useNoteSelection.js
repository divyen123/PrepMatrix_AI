import { useCallback, useEffect, useRef, useState } from "react";

// The same gesture can end on a folder (move the original note or group)
// or on the board (select everything intersecting the rectangle).
export function useNoteSelection(cardRefs, onMove) {
  const [selected, setSelected] = useState(() => new Set());
  const [drag, setDrag] = useState(null);
  const cancelDrag = useRef(null);
  const clear = useCallback(() => {
    cancelDrag.current?.();
    setSelected(new Set());
  }, []);

  useEffect(() => {
    const escape = event => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector('[aria-modal="true"], dialog[open]')) return;
      if (cancelDrag.current) cancelDrag.current();
      else clear();
    };
    document.addEventListener("keydown", escape);
    return () => {
      cancelDrag.current?.();
      document.removeEventListener("keydown", escape);
    };
  }, [clear]);

  const toggle = id => setSelected(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const onPointerDown = event => {
    if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch"
      || event.target.closest("button, input, select, a")) return;
    cancelDrag.current?.();
    const board = event.currentTarget;
    const card = event.target.closest(".note-card");
    const origin = card && [...cardRefs.current].find(([, el]) => el === card)?.[0];
    const moving = origin != null && selected.has(origin) ? selected : new Set([origin]);
    const base = event.ctrlKey || event.metaKey || event.shiftKey ? selected : [];
    const { pointerId, clientX: startX, clientY: startY } = event;
    const offsetY = startY - board.getBoundingClientRect().top;
    const listeners = new AbortController();
    const { signal } = listeners;
    let x = startX, y = startY, frame = 0, active = false;

    const measure = () => {
      const anchorY = board.getBoundingClientRect().top + offsetY;
      const destination = origin != null
        ? document.elementFromPoint(x, y)?.closest("[data-note-destination]")?.dataset.noteDestination
        : undefined;
      if (destination !== undefined) return { ids: moving, destination, x, y };
      const left = Math.min(startX, x), top = Math.min(anchorY, y);
      const width = Math.abs(x - startX), height = Math.abs(y - anchorY);
      const ids = new Set(base);
      for (const [id, el] of cardRefs.current) {
        const rect = el.getBoundingClientRect();
        if (rect.left <= left + width && rect.right >= left && rect.top <= top + height && rect.bottom >= top) ids.add(id);
      }
      return { ids, rect: { left, top, width, height } };
    };
    const draw = () => {
      frame = 0;
      const next = measure();
      setDrag(next);
      // Reveal offscreen folders when dragging a note to the end of the row.
      const row = origin != null && document.elementFromPoint(x, y)?.closest(".note-folder-grid");
      if (row && row.scrollWidth > row.clientWidth && y >= row.firstElementChild.getBoundingClientRect().top) {
        const { left, right } = row.getBoundingClientRect();
        const dx = x < left + 32 ? -10 : x > right - 32 ? 10 : 0;
        const previous = row.scrollLeft;
        row.scrollLeft += dx;
        if (previous !== row.scrollLeft) frame = requestAnimationFrame(draw);
        return;
      }
      if (next.destination !== undefined) return;
      const dy = y < 56 ? -14 : y > window.innerHeight - 56 ? 14 : 0;
      if (!dy) return;
      const previous = window.scrollY;
      window.scrollBy(0, dy);
      if (window.scrollY !== previous) frame = requestAnimationFrame(draw);
    };
    const finish = () => {
      listeners.abort();
      cancelAnimationFrame(frame);
      if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId);
      cancelDrag.current = null;
      setDrag(null);
    };
    const move = e => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (!active) {
        if (Math.hypot(x - startX, y - startY) < 5) return;
        // Capturing only after the threshold keeps a plain card click intact.
        board.setPointerCapture(pointerId);
        active = true;
      }
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const end = e => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      const result = active && measure();
      finish();
      if (!result) {
        if (!card) clear();
      } else if (result.destination !== undefined) onMove(result.ids, result.destination);
      else setSelected(result.ids);
    };
    cancelDrag.current = finish;
    window.addEventListener("pointermove", move, { signal });
    window.addEventListener("pointerup", end, { signal });
    window.addEventListener("pointercancel", finish, { signal });
    window.addEventListener("blur", finish, { signal });
    board.addEventListener("lostpointercapture", finish, { signal });
  };

  return { selected, highlighted: drag?.ids || selected, drag, toggle, clear, onPointerDown, setSelected };
}
