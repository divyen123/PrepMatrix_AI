import { firstTiles, nextTile, numbers, pick } from "./shared.js";

const MOST = 10;
const KINDS = [{ id: "max", label: "Biggest on top" }, { id: "min", label: "Smallest on top" }];
const parentOf = (index) => Math.floor((index - 1) / 2);
const childrenOf = (index, size) => [2 * index + 1, 2 * index + 2].filter((child) => child < size);
const swapped = (items, first, second) => items.with(first, items[second]).with(second, items[first]);
const words = (kind) => (kind === "max"
  ? { more: "bigger", most: "biggest", wins: (first, second) => first.value > second.value }
  : { more: "smaller", most: "smallest", wins: (first, second) => first.value < second.value });

const ready = (state, random) => nextTile(state, numbers(random, 1, { not: state.items.map((item) => item.value) })[0]);

function create(random, { kind = "max" } = {}) {
  const { wins } = words(kind);
  const sorted = firstTiles(numbers(random, 6, { apart: 3 })).sort((first, second) => (wins(first, second) ? -1 : 1));
  // Sorted numbers are already a heap. This order is one too, and shows that a heap is not simply sorted.
  const items = pick(random, [[0, 2, 1, 5, 4, 3], [0, 1, 2, 4, 3, 5]]).map((rank) => sorted[rank]);
  return ready({ kind, items, made: 6 }, random);
}

function insert(state, random) {
  const { items, next, kind } = state;
  const { more, wins } = words(kind);
  let now = [...items, next];
  let index = now.length - 1;
  const frames = [{ state: { ...state, items: now }, looks: { [next.id]: "active" }, steps: 1, note: `${next.value} takes the next free place, index ${index}, so the tree has no gaps.` }];
  while (index > 0) {
    const parent = now[parentOf(index)];
    if (!wins(next, parent)) {
      frames.push({ state: { ...state, items: now }, looks: { [next.id]: "active", [parent.id]: "active" }, steps: frames.length + 1, note: `${next.value} is not ${more} than its parent ${parent.value}, so it stays here.` });
      break;
    }
    now = swapped(now, index, parentOf(index));
    index = parentOf(index);
    frames.push({ state: { ...state, items: now }, looks: { [next.id]: "active", [parent.id]: "seen" }, steps: frames.length + 1, note: `${next.value} is ${more} than its parent ${parent.value}, so they swap.${index === 0 ? ` ${next.value} has reached the top.` : ""}` });
  }
  frames.at(-1).state = ready(frames.at(-1).state, random);
  return frames;
}

function removeTop(state) {
  const { items, kind } = state;
  const { more, most, wins } = words(kind);
  const top = items[0];
  if (items.length === 1) return [{ state: { ...state, items: [] }, steps: 1, note: `${top.value} leaves. The heap is empty now.` }];
  const last = items.at(-1);
  let now = [last, ...items.slice(1, -1)];
  const frames = [
    { state, looks: { [top.id]: "good" }, steps: 0, note: `${top.value} is the ${most}, so it is the one that leaves.` },
    { state: { ...state, items: now }, looks: { [last.id]: "active" }, steps: 1, note: `The last value, ${last.value}, moves to the top, so the tree has no gaps.` },
  ];
  for (let index = 0; ;) {
    const children = childrenOf(index, now.length);
    if (!children.length) {
      if (index) frames.at(-1).note += ` ${last.value} has nothing below it now, so it stops.`;
      break;
    }
    const best = children.length === 2 && wins(now[children[1]], now[children[0]]) ? children[1] : children[0];
    const child = now[best];
    if (!wins(child, last)) {
      frames.push({ state: { ...state, items: now }, looks: { [last.id]: "active", [child.id]: "seen" }, steps: frames.length, note: `No child of ${last.value} is ${more}, so it stays here.` });
      break;
    }
    now = swapped(now, index, best);
    index = best;
    frames.push({ state: { ...state, items: now }, looks: { [last.id]: "active", [child.id]: "seen" }, steps: frames.length, note: `${child.value} is ${children.length === 2 ? `the ${more} child and ` : ""}${more} than ${last.value}, so they swap.` });
  }
  return frames;
}

export const heap = {
  id: "heap",
  name: "Heap",
  layout: "side",
  hint: "Insert a number or remove the top, and watch the values swap. Tap a value to see its parent and children.",
  enter: [0, 0.8],
  exit: [0, -1],
  start: create,

  options: (state) => [{ id: "kind", label: "Heap", values: KINDS, value: state.kind }],
  choose: (_state, _option, kind, random) => create(random, { kind }),

  draw({ items }) {
    const columns = 10;
    return {
      columns,
      rows: 6,
      cell: 42,
      row: 46,
      most: 42,
      tiles: items.map((item, index) => {
        const level = Math.floor(Math.log2(index + 1));
        const place = index + 1 - 2 ** level;
        return { ...item, x: (place + 0.5) * columns / 2 ** level, y: 0.75 + level * 1.18, size: level === 3 ? 1.12 : 1.28, round: true };
      }),
      links: items.slice(1).map((item, index) => ({ id: `${item.id}-up`, from: items[parentOf(index + 1)].id, to: item.id, plain: true })),
      slots: Array.from({ length: columns }, (_, index) => ({ id: `a${index}`, look: "cell", x: index + 0.5, y: 5.35, label: index, text: items[index]?.value ?? "", hue: items[index]?.hue })),
    };
  },

  describe: ({ items, kind }) => (items.length ? `A heap with the ${words(kind).most} value on top. As an array: ${items.map((item) => item.value).join(", ")}.` : "An empty heap."),

  actions: ({ items, next }) => [
    { id: "insert", label: "Insert", tile: next, main: true, disabled: items.length >= MOST },
    { id: "remove", label: "Remove the top", disabled: !items.length },
  ],

  run(state, action, random) {
    if (action.id === "insert") return insert(state, random);
    if (action.id === "remove") return removeTop(state);
    const index = state.items.findIndex((item) => item.id === action.tile);
    const children = childrenOf(index, state.items.length);
    const near = [index ? parentOf(index) : null, ...children].filter((place) => place !== null);
    return [{
      state,
      looks: Object.fromEntries([[action.tile, "active"], ...near.map((place) => [state.items[place].id, "seen"])]),
      steps: 0,
      note: `${state.items[index].value} is at index ${index}. ${index ? `Its parent is at (${index} − 1) ÷ 2, rounded down, which is ${parentOf(index)}.` : "It is the top, so it has no parent."} ${children.length ? `Its ${children.length === 1 ? "child is" : "children are"} at ${children.join(" and ")}.` : "It has no children."}`,
    }];
  },

  tap: (state, id) => (state.items.some((item) => item.id === id) ? { id: "look", tile: id } : null),

  ask(random, { kind = "max" } = {}) {
    const state = create(random, { kind });
    const { items, next } = state;
    const { more, most, wins } = words(kind);
    const risen = wins(items[2], items[1]) ? items[2] : items[1];
    const parent = items[parentOf(items.length)];
    return pick(random, [
      {
        state, ask: `The top, ${items[0].value}, is removed. Tap the value that is on top in the end.`, answers: [risen.id], then: [{ id: "remove" }],
        why: `${risen.value} is the ${most} of what is left. The ${most} value left is always one of the top's two children.`,
      },
      {
        state, ask: `The top, ${items[0].value}, is removed. Tap the value that moves up there first.`, answers: [items.at(-1).id], then: [{ id: "remove" }],
        why: `The last value fills the hole, so the tree has no gaps. Then it sinks to where it belongs.`,
      },
      {
        state, ask: `${next.value} is inserted. Tap the value it is compared with first.`, answers: [parent.id], then: [{ id: "insert" }],
        why: `It lands at index ${items.length}, and its parent there is ${parent.value}. They swap only if ${next.value} is ${more}.`,
      },
    ]);
  },
};
