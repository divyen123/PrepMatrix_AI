import { numbers, pick, plural, shuffle } from "./shared.js";

const SIZE = 11;
const middleOf = ({ low, high }) => Math.floor((low + high) / 2);
const METHODS = [{ id: "binary", label: "Binary" }, { id: "linear", label: "Linear" }];

function create(random, { method = "binary" } = {}) {
  const values = numbers(random, SIZE);
  if (method === "binary") values.sort((first, second) => first - second);
  const boxes = (method === "linear" ? shuffle(random, values) : values)
    .map((value, index, all) => ({ id: `b${index}`, value, hue: (215 + all.filter((other) => other < value).length * 30) % 360 }));
  // A target near the middle would be found by luck, so the first look never ends the search.
  const target = pick(random, boxes.filter((_, index) => index !== (SIZE - 1) / 2 && index > 1)).value;
  return { method, boxes, target, opened: [], low: 0, high: SIZE - 1, found: null };
}

function open(state, index) {
  const { boxes, target, method, low, high } = state;
  const { value, id } = boxes[index];
  const opened = [...state.opened, index];
  const looks = plural(opened.length, "look");
  const before = high - low + 1;
  if (value === target) {
    const other = method === "binary" ? index + 1 : null;
    return {
      state: { ...state, opened, found: index }, looks: { [id]: "good" }, steps: opened.length,
      note: `Found ${target} in ${looks}. ${other
        ? (other > opened.length ? `Checking from the left would have taken ${other}.` : "Checking from the left would have been no slower this time.")
        : "The numbers are not in order, so there was no way to skip ahead."}`,
    };
  }
  if (method === "linear") {
    return { state: { ...state, opened }, looks: { [id]: "active" }, steps: opened.length, note: `${value} is not ${target}. Nothing is in order, so that rules out this box only.` };
  }
  const next = value < target ? { low: index + 1, high } : { low, high: index - 1 };
  const left = next.high - next.low + 1;
  const best = Math.max(middleOf(state) - low, high - middleOf(state));
  return {
    state: { ...state, ...next, opened }, looks: { [id]: "active" }, steps: opened.length,
    note: `${value} is too ${value < target ? "small, so everything to its left is" : "big, so everything to its right is"} out. ${before} boxes became ${left}.${left > best ? ` The middle box would have left ${best} at most.` : ""}`,
  };
}

const nextPlace = (state) => (state.method === "binary" ? middleOf(state) : state.boxes.findIndex((_, index) => !state.opened.includes(index)));

export const searching = {
  id: "searching",
  name: "Searching",
  hint: "Tap any box to open it, or let the search choose. Find the number in as few looks as you can.",
  start: create,

  options: (state) => [{ id: "method", label: "Search", values: METHODS, value: state.method }],

  draw(state) {
    const { boxes, opened, low, high, found, method } = state;
    const open = (index) => found !== null || opened.includes(index);
    const searching = method === "binary" && found === null && low <= high;
    return {
      columns: SIZE,
      rows: 3,
      cell: 70,
      row: 56,
      tiles: boxes.map((box, index) => ({
        ...box,
        x: index + 0.5,
        y: 1.4,
        closed: !open(index),
        index,
        faded: index !== found && (method === "binary" ? index < low || index > high : opened.includes(index)),
        name: open(index) ? `Box ${index}, ${box.value}` : `Box ${index}, closed`,
      })),
      tags: searching ? [
        { id: "low", text: "low", points: "up", x: low + 0.5, y: 2.66 },
        ...(low === high ? [] : [{ id: "high", text: "high", points: "up", x: high + 0.5, y: 2.66 }]),
      ] : [],
      wanted: { label: "Looking for", value: state.target },
    };
  },

  describe: ({ method, target, low, high, opened, boxes, found }) => (found !== null
    ? `Found ${target} in box ${found}.`
    : `Looking for ${target} in ${boxes.length} closed boxes${method === "binary" ? `, in order from small to big. It can only be in boxes ${low} to ${high}` : ", in no order"}. ${opened.length} opened.`),

  actions: (state) => [
    { id: "next", label: state.method === "binary" ? "Open the middle box" : "Open the next box", main: true, disabled: state.found !== null },
    { id: "new", label: "New numbers" },
  ],

  run(state, action, random) {
    if (action.id === "new") return [{ state: create(random, state), steps: 0, note: "New numbers are in the boxes. Choose where to look first." }];
    const place = action.id === "next" ? nextPlace(state) : action.place;
    if (state.found !== null) return [{ state, steps: state.opened.length, note: `${state.target} is already found. Choose New numbers to play again.` }];
    if (state.opened.includes(place)) return [{ state, steps: state.opened.length, note: "That box is already open." }];
    if (state.method === "binary" && (place < state.low || place > state.high)) {
      return [{ state, stop: true, steps: state.opened.length, note: `${state.target} can't be there. That side is already ruled out.` }];
    }
    return [open(state, place)];
  },

  tap: (state, id) => ({ id: "open", place: state.boxes.findIndex((box) => box.id === id) }),

  ask(random, { method = "binary" } = {}) {
    const state = create(random, { method });
    if (method === "linear") {
      return {
        state, ask: `Linear search looks for ${state.target}. Tap the box it opens first.`, answers: ["b0"], then: [{ id: "next" }],
        why: "Linear search starts at one end and checks every box in turn.",
      };
    }
    const second = open(state, middleOf(state)).state;
    return pick(random, [
      {
        state, ask: `Binary search looks for ${state.target} in boxes 0 to 10. Tap the box it opens first.`, answers: ["b5"], then: [{ id: "next" }],
        why: "(0 + 10) ÷ 2 is 5. Opening the middle rules out half the boxes, whatever is inside.",
      },
      {
        state: second, ask: `${state.target} is in boxes ${second.low} to ${second.high}. Tap the box binary search opens next.`, answers: [`b${middleOf(second)}`], then: [{ id: "next" }],
        why: `(${second.low} + ${second.high}) ÷ 2 is ${middleOf(second)}.`,
      },
    ]);
  },
};
