import { firstTiles, nextTile, numbers, pick, plural } from "./shared.js";

const ROOM = 7;
const ready = (state, random) => nextTile(state, numbers(random, 1, { not: state.items.map((item) => item.value) })[0]);
const create = (random, size = 5) => ready({ items: firstTiles(numbers(random, size)), chosen: 2, gap: null, made: size }, random);

// While elements shift, `gap` is the empty place that moves along the array.
const places = ({ items, gap }) => items.map((_, index) => (gap !== null && index >= gap ? index + 1 : index));

function insert(state, random) {
  const { items, chosen, next } = state;
  if (items.length === ROOM) return [{ state, stop: true, steps: 0, note: `All ${ROOM} places are taken. A fixed-size array can't grow, so there is no room for ${next.value}.` }];
  const frames = [];
  for (let gap = items.length - 1; gap >= chosen; gap -= 1) {
    frames.push({ state: { ...state, gap }, looks: { [items[gap].id]: "active" }, steps: frames.length + 1, note: `${items[gap].value} moves from place ${gap} to ${gap + 1}.` });
  }
  const moved = frames.length;
  return [...frames, {
    state: ready({ ...state, items: items.toSpliced(chosen, 0, next) }, random),
    looks: { [next.id]: "active" },
    steps: moved + 1,
    note: moved
      ? `${next.value} goes into place ${chosen}. ${plural(moved, "element")} had to move first.`
      : `${next.value} goes into place ${chosen}, after the last element, so nothing had to move.`,
  }];
}

function remove(state) {
  const { items, chosen } = state;
  const gone = items[chosen];
  const left = items.toSpliced(chosen, 1);
  const frames = [{ state: { ...state, items: left, gap: chosen }, steps: 1, note: `${gone.value} is taken out, which leaves a gap at place ${chosen}.` }];
  for (let index = chosen; index < left.length; index += 1) {
    frames.push({ state: { ...state, items: left, gap: index + 1 }, looks: { [left[index].id]: "active" }, steps: frames.length + 1, note: `${left[index].value} moves from place ${index + 1} to ${index}.` });
  }
  const moved = left.length - chosen;
  const last = frames.at(-1);
  last.state = { ...state, items: left, gap: null, chosen: Math.max(0, Math.min(chosen, left.length - 1)) };
  last.note += moved ? ` ${plural(moved, "element")} moved to close the gap.` : " It was the last element, so nothing had to move.";
  return frames;
}

export const array = {
  id: "array",
  name: "Array",
  hint: "Tap a place to choose it. Then read it, insert there or delete it, and watch what has to move.",
  enter: [0, -1.3],
  exit: [0, -1.3],
  start: (random) => create(random),

  draw(state) {
    const spots = places(state);
    return {
      columns: ROOM,
      rows: 2.5,
      cell: 82,
      row: 66,
      most: 64,
      slots: Array.from({ length: ROOM }, (_, index) => ({ id: `s${index}`, x: index + 0.5, y: 1.35, label: index, chosen: index === state.chosen, name: `Place ${index}` })),
      tiles: state.items.map((item, index) => ({ ...item, x: spots[index] + 0.5, y: 1.35 })),
    };
  },

  describe: ({ items }) => (items.length ? `An array. ${items.map((item, index) => `Place ${index} holds ${item.value}`).join(", ")}.` : "An empty array."),

  actions({ items, chosen, next }) {
    const taken = chosen < items.length;
    return [
      { id: "insert", label: `Insert at ${chosen}`, tile: next, main: true },
      { id: "read", label: `Read a[${chosen}]`, disabled: !taken },
      { id: "delete", label: `Delete a[${chosen}]`, disabled: !taken },
    ];
  },

  run(state, action, random) {
    const { items } = state;
    if (action.id === "insert") return insert(state, random);
    if (action.id === "delete") return remove(state);
    if (action.id === "choose") {
      const chosen = Math.min(action.place, items.length);
      return [{ state: { ...state, chosen }, steps: 0, note: chosen < items.length ? `Place ${chosen} is chosen. Read it, delete it, or insert there.` : `Place ${chosen} is the next free one. You can insert there.` }];
    }
    const item = items[state.chosen];
    return [{ state, looks: { [item.id]: "good" }, steps: 1, note: `a[${state.chosen}] is ${item.value}. The computer works out where place ${state.chosen} is and goes straight there, so any index takes 1 step.` }];
  },

  tap(state, id) {
    const place = id.startsWith("s") ? Number(id.slice(1)) : state.items.findIndex((item) => item.id === id);
    return place < 0 ? null : { id: "choose", place };
  },

  ask(random) {
    const state = create(random);
    const { items, next } = state;
    return pick(random, [
      {
        state: { ...state, chosen: 3 }, ask: "Tap a[3].", answers: [items[3].id, "s3"], then: [{ id: "read" }],
        why: "Counting starts at 0, so a[3] is the fourth element.",
      },
      {
        state: { ...state, chosen: 1 }, ask: `${next.value} is inserted at place 1. Tap the element that moves first.`, answers: [items[4].id, "s4"], then: [{ id: "insert" }],
        why: "The last element moves first. Starting anywhere else would overwrite a value that is still needed.",
      },
      {
        state: { ...state, chosen: 1 }, ask: `${items[1].value} is deleted. Tap the element that moves first.`, answers: [items[2].id, "s2"], then: [{ id: "delete" }],
        why: `The gap is at place 1, so its neighbour ${items[2].value} moves into it first.`,
      },
    ]);
  },
};
