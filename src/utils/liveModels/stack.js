import { firstTiles, nextTile, numbers, pick, plural } from "./shared.js";

const ROOM = 5;
const ready = (state, random) => nextTile(state, numbers(random, 1, { not: state.items.map((item) => item.value) })[0]);
const create = (random, size) => ready({ items: firstTiles(numbers(random, size)), made: size }, random);

export const stack = {
  id: "stack",
  name: "Stack",
  layout: "side",
  hint: "Push a few numbers, then pop them. Watch which one comes back first.",
  enter: [0, -1.6],
  exit: [0, -1.8],
  start: (random) => create(random, 3),

  draw({ items }) {
    const middle = (index) => ROOM - index + 0.45;
    return {
      columns: 5,
      rows: ROOM + 1.15,
      cell: 50,
      row: 44,
      boxes: [{ id: "cup", look: "cup", x: 2.2, y: middle(2), width: 3, height: ROOM }],
      slots: Array.from({ length: ROOM }, (_, index) => ({ id: `s${index}`, x: 2.2, y: middle(index), width: 2.6, name: `Place ${index + 1} from the bottom` })),
      tiles: items.map((item, index) => ({ ...item, x: 2.2, y: middle(index), width: 2.6 })),
      tags: items.length ? [{ id: "top", text: "top", points: "left", x: 4.3, y: middle(items.length - 1) }] : [],
    };
  },

  describe: ({ items }) => (items.length
    ? `A stack of ${items.length}. From the top: ${items.map((item) => item.value).reverse().join(", ")}.`
    : "An empty stack."),

  actions: ({ next }) => [
    { id: "push", label: "Push", tile: next, main: true },
    { id: "pop", label: "Pop" },
    { id: "peek", label: "Peek" },
    { id: "empty", label: "Is it empty?" },
  ],

  run(state, action, random) {
    const { items, next } = state;
    const top = items.at(-1);
    if (action.id === "push") {
      if (items.length === ROOM) return [{ state, stop: true, steps: 0, note: `The stack is full, so ${next.value} has nowhere to go. Pushing now is called an overflow.` }];
      return [{
        state: ready({ ...state, items: [...items, next] }, random),
        looks: { [next.id]: "active" },
        steps: 1,
        note: `${next.value} went on top. It was the last one in, so it will be the first one out.`,
      }];
    }
    if (action.id === "empty") {
      return [{ state, steps: 1, note: items.length ? `No. The stack holds ${plural(items.length, "block")}.` : "Yes. Nothing is in the stack." }];
    }
    if (!top) return [{ state, stop: true, steps: 0, note: `The stack is empty, so there is nothing to ${action.id === "pop" ? "pop. Popping now is called an underflow." : "look at."}` }];
    if (action.id === "pop") {
      const left = items.slice(0, -1);
      return [{
        state: { ...state, items: left },
        steps: 1,
        note: `${top.value} came off the top. ${left.length ? `Now ${left.at(-1).value} is on top.` : "The stack is empty now."}`,
      }];
    }
    const place = action.tile ? items.findIndex((item) => item.id === action.tile) : items.length - 1;
    const above = items.slice(place + 1);
    if (above.length) {
      return [{
        state,
        stop: true,
        looks: Object.fromEntries([[items[place].id, "stop"], ...above.map((item) => [item.id, "active"])]),
        steps: 0,
        note: `${items[place].value} is under ${plural(above.length, "other block")}. Only the top can be reached, so ${above.length === 1 ? "that has" : "those have"} to come off first.`,
      }];
    }
    return [{ state, looks: { [top.id]: "active" }, steps: 1, note: `The top is ${top.value}. Peek looks at it without taking it off.` }];
  },

  tap: (state, id) => (state.items.some((item) => item.id === id) ? { id: "peek", tile: id } : null),

  ask(random) {
    const state = create(random, 4);
    const { items, next } = state;
    return pick(random, [
      {
        state, ask: "Pop runs next. Tap the block that comes out.", answers: [items[3].id], then: [{ id: "pop" }],
        why: `${items[3].value} went in last, so it comes out first.`,
      },
      {
        state, ask: `${next.value} is pushed next. Tap the place where it lands.`, answers: ["s4"], then: [{ id: "push" }],
        why: "A push always lands on top of everything else.",
      },
      {
        state, ask: "Pop runs twice. Tap the block that is on top afterwards.", answers: [items[1].id], then: [{ id: "pop" }, { id: "pop" }],
        why: `${items[3].value} leaves, then ${items[2].value}. That uncovers ${items[1].value}.`,
      },
      {
        state, ask: "Every block is popped. Tap the one that comes out last.", answers: [items[0].id], then: [],
        why: `${items[0].value} went in first, so everything above it has to leave before it.`,
      },
    ]);
  },
};
