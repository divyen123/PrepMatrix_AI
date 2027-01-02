import { useEffect, useState } from "react";

const SHORTEST_STOP = 2400;
const LONGEST_STOP = 7000;

/** Moves through the stages of a process by hand or by itself, leaving time to read each one. */
export default function useStagePlayer(items, { loop = false, paused = false } = {}) {
  const last = items.length - 1;
  // In a loop this keeps counting, so a ring that plays always turns forwards.
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const index = ((position % items.length) + items.length) % items.length;
  const atEnd = !loop && position >= last;
  const reading = items[index].label.length + (items[index].detail?.length || 0);

  useEffect(() => {
    if (!playing || paused) return undefined;
    const wait = Math.min(LONGEST_STOP, Math.max(SHORTEST_STOP, 900 + reading * 42));
    const timer = window.setTimeout(() => {
      setPosition(position + 1);
      if (!loop && position + 1 >= last) setPlaying(false);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [last, loop, paused, playing, position, reading]);

  const stopAt = (next) => {
    setPlaying(false);
    setPosition(next);
  };
  return {
    index,
    position,
    playing,
    atStart: !loop && position === 0,
    atEnd,
    back: () => stopAt(position - 1),
    next: () => stopAt(position + 1),
    goTo: (target) => {
      const ahead = (target - index + items.length) % items.length;
      // A ring turns the short way round, so it can be dragged back as well as forwards.
      stopAt(loop ? position + (ahead > items.length / 2 ? ahead - items.length : ahead) : target);
    },
    toggle: () => {
      if (!playing && atEnd) setPosition(0);
      setPlaying(!playing);
    },
  };
}
