import { firstTiles, nextTile, numbers, pick, plural } from "./shared.js";

const ROOM = 6;
const waiting = ({ slots, front, size }) => Array.from({ length: size }, (_, place) => slots[(front + place) % ROOM]);
const ready = (state, random) => nextTile(state, numbers(random, 1, { not: waiting(state).map((item) => item.value) })[0]);

// The line starts in the middle of the slots, so the rear soon has to wrap round to slot 0.
function create(random, { size = 3, front = 2 } = {}) {
  const slots = Array(ROOM).fill(null);
  firstTiles(numbers(random, size)).forEach((tile, place) => { slots[(front + place) % ROOM] = tile; });
  return ready({ slots, front, size, made: size }, random);
}

export const queue = {
  id: "queue",
  name: "Queue",
  hint: "Add a few numbers and serve a few. Keep adding, and watch where the rear goes after the last slot.",
  enter: [0, 1.3],
  exit: [0, -1.3],
  start: (random) => create(random),

  draw({ slots, front, size }) {
    const at = (slot) => slot + 0.5;
    const rear = (front + size - 1) % ROOM;
    return {
      columns: ROOM,
      rows: 3,
      cell: 84,
      row: 62,
      most: 62,
      slots: slots.map((_, slot) => ({ id: `s${slot}`, x: at(slot), y: 1.5, label: slot, name: `Slot ${slot}` })),
      tiles: slots.flatMap((tile, slot) => (tile ? [{ ...tile, x: at(slot), y: 1.5 }] : [])),
      tags: size ? [
        { id: "front", text: "front", points: "down", x: at(front), y: 0.62 },
        { id: "rear", text: "rear", points: "up", x: at(rear), y: 2.66 },
      ] : [],
    };
  },

  describe: (state) => (state.size
    ? `A queue of ${state.size}. From the front: ${waiting(state).map((item) => item.value).join(", ")}.`
    : "An empty queue."),

  actions: ({ next }) => [
    { id: "enqueue", label: "Enqueue", tile: next, main: true },
    { id: "dequeue", label: "Dequeue" },
    { id: "front", label: "Front" },
    { id: "empty", label: "Is it empty?" },
  ],

  run(state, action, random) {
    const { slots, front, size, next } = state;
    const first = slots[front];
    if (action.id === "enqueue") {
      if (size === ROOM) return [{ state, stop: true, steps: 0, note: `All ${ROOM} slots are taken, so ${next.value} can't join. Adding now is called an overflow.` }];
      const slot = (front + size) % ROOM;
      const wrapped = size > 0 && slot === 0;
      return [{
        state: ready({ ...state, slots: slots.with(slot, next), size: size + 1 }, random),
        looks: { [next.id]: "active" },
        steps: 1,
        note: wrapped
          ? `Slot ${ROOM - 1} was the last one, so the rear wrapped round and ${next.value} took slot 0. That is what makes a queue circular.`
          : `${next.value} joined at the rear, in slot ${slot}. ${size ? `${size === 1 ? "1 is" : `${size} are`} ahead of it.` : "It is also the front."}`,
      }];
    }
    if (action.id === "empty") return [{ state, steps: 1, note: size ? `No. ${size === 1 ? "1 is" : `${size} are`} waiting.` : "Yes. Nobody is waiting." }];
    if (!size) return [{ state, stop: true, steps: 0, note: `The queue is empty, so there is nothing ${action.id === "dequeue" ? "to remove. Removing now is called an underflow." : "at the front."}` }];
    if (action.id === "dequeue") {
      const after = (front + 1) % ROOM;
      const moved = size === 1 ? "The queue is empty now." : after === 0
        ? `The front wrapped round to slot 0, where ${slots[0].value} is next.`
        : `Now ${slots[after].value} is at the front.`;
      return [{
        state: { ...state, slots: slots.with(front, null), front: after, size: size - 1 },
        steps: 1,
        note: `${first.value} left from the front, because it had waited longest. ${moved}`,
      }];
    }
    const ahead = action.tile ? waiting(state).findIndex((item) => item.id === action.tile) : 0;
    if (ahead > 0) {
      const line = waiting(state);
      return [{
        state,
        stop: true,
        looks: Object.fromEntries([[action.tile, "stop"], ...line.slice(0, ahead).map((item) => [item.id, "active"])]),
        steps: 0,
        note: `${line[ahead].value} has ${ahead} ahead of it. A queue always serves the front first.`,
      }];
    }
    return [{ state, looks: { [first.id]: "active" }, steps: 1, note: `${first.value} is at the front, so it leaves next.` }];
  },

  tap: (state, id) => (waiting(state).some((item) => item.id === id) ? { id: "front", tile: id } : null),

  ask(random) {
    const state = create(random, { size: 4, front: pick(random, [1, 2, 3]) });
    const line = waiting(state);
    const slot = (state.front + 4) % ROOM;
    return pick(random, [
      {
        state, ask: "Dequeue runs next. Tap the one that leaves.", answers: [line[0].id], then: [{ id: "dequeue" }],
        why: `${line[0].value} joined first, so it is served first.`,
      },
      {
        state, ask: `${state.next.value} joins the queue. Tap the slot it takes.`, answers: [`s${slot}`], then: [{ id: "enqueue" }],
        why: slot < state.front ? `The rear is past the last slot, so it wraps round to slot ${slot}.` : `The rear moves one slot on, to slot ${slot}.`,
      },
      {
        state, ask: "Dequeue runs twice. Tap the one at the front afterwards.", answers: [line[2].id], then: [{ id: "dequeue" }, { id: "dequeue" }],
        why: `${line[0].value} leaves, then ${line[1].value}. ${line[2].value} was next in line.`,
      },
      {
        state, ask: "Tap the one that is served last.", answers: [line[3].id], then: [],
        why: `${line[3].value} joined last, so ${plural(3, "other")} go before it.`,
      },
    ]);
  },
};
