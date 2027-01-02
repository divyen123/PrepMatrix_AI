import { listed, numbers, pick, plural, shuffle } from "./shared.js";

const SIZE = 8;
export const SORTS = [
  { id: "bubble", label: "Bubble" },
  { id: "selection", label: "Selection" },
  { id: "insertion", label: "Insertion" },
  { id: "merge", label: "Merge" },
  { id: "quick", label: "Quick" },
];
const ORDERS = [
  { id: "mixed", label: "Mixed" },
  { id: "nearly", label: "Nearly sorted" },
  { id: "reversed", label: "Reversed" },
];

function arrange(random, bars, order) {
  const sorted = [...bars].sort((first, second) => first.value - second.value);
  if (order === "reversed") return sorted.reverse();
  if (order === "nearly") {
    const place = 1 + Math.floor(random() * (SIZE - 3));
    return sorted.toSpliced(place, 2, sorted[place + 1], sorted[place]);
  }
  const mixed = shuffle(random, sorted);
  return mixed.every((bar, index) => bar === sorted[index]) ? sorted.reverse() : mixed;
}

function create(random, { method = "bubble", order = "mixed" } = {}) {
  const values = numbers(random, SIZE, { low: 12, high: 98, apart: 6 }).sort((first, second) => first - second);
  // The colours run from the smallest to the biggest, so sorted numbers also look sorted.
  const bars = values.map((value, rank) => ({ id: `n${rank}`, value, hue: (215 + rank * 42) % 360 }));
  return { method, order, bars: arrange(random, bars, order), aside: {}, done: [], range: null };
}

/** Records every comparison and move of one sort, so it can be played, paused and stepped through. */
function recorder(state) {
  const bars = [...state.bars];
  const done = new Set();
  const frames = [];
  let comparisons = 0;
  let moves = 0;
  const moveWord = state.method === "merge" ? "move" : "swap";
  const log = {
    bars,
    done,
    show(note, { looks = {}, range = null, aside = {} } = {}) {
      frames.push({
        state: { ...state, bars: [...bars], done: [...done], range, aside: { ...aside } },
        looks,
        note,
        cost: `${plural(comparisons, "comparison")}, ${plural(moves, moveWord)}`,
      });
    },
    compare(first, second) {
      comparisons += 1;
      return first.value - second.value;
    },
    swap(first, second) {
      moves += 1;
      [bars[first], bars[second]] = [bars[second], bars[first]];
    },
    moved: () => { moves += 1; },
    finish(extra = "") {
      bars.forEach((bar) => done.add(bar.id));
      log.show(`Sorted with ${plural(comparisons, "comparison")} and ${plural(moves, moveWord)}.${extra}`);
      return frames;
    },
  };
  return log;
}

const both = (first, second) => ({ [first.id]: "active", [second.id]: "active" });

function bubble(log) {
  const { bars, done } = log;
  for (let end = SIZE - 1; end > 0; end -= 1) {
    let swapped = false;
    for (let index = 0; index < end; index += 1) {
      const [left, right] = [bars[index], bars[index + 1]];
      if (log.compare(left, right) > 0) {
        log.show(`${left.value} is bigger than ${right.value}, so they swap.`, { looks: both(left, right) });
        log.swap(index, index + 1);
        swapped = true;
        log.show(`${left.value} moves one place to the right.`, { looks: both(left, right) });
      } else {
        log.show(`${left.value} and ${right.value} are already in order.`, { looks: both(left, right) });
      }
    }
    done.add(bars[end].id);
    if (!swapped) return log.finish(" The last pass swapped nothing, so bubble sort could stop early.");
    log.show(`The pass is over. ${bars[end].value} is the biggest of the rest, so it is in its final place.`);
  }
  return log.finish();
}

function selection(log) {
  const { bars, done } = log;
  for (let start = 0; start < SIZE - 1; start += 1) {
    let smallest = start;
    log.show(`${bars[start].value} is the smallest so far. Compare it with the rest.`, { looks: { [bars[start].id]: "active" } });
    for (let index = start + 1; index < SIZE; index += 1) {
      const [best, bar] = [bars[smallest], bars[index]];
      const smaller = log.compare(bar, best) < 0;
      log.show(smaller ? `${bar.value} is smaller than ${best.value}, so it is the smallest so far.` : `${bar.value} is not smaller than ${best.value}.`, { looks: both(best, bar) });
      if (smaller) smallest = index;
    }
    const found = bars[smallest];
    if (smallest !== start) log.swap(start, smallest);
    done.add(found.id);
    log.show(smallest === start ? `${found.value} is the smallest left and already in place.` : `${found.value} is the smallest left, so it swaps into place ${start + 1}.`, { looks: { [found.id]: "active" } });
  }
  return log.finish();
}

function insertion(log) {
  const { bars } = log;
  for (let place = 1; place < SIZE; place += 1) {
    const taken = bars[place];
    log.show(`The first ${place === 1 ? "bar is" : `${place} bars are`} in order. Take the next one, ${taken.value}.`, { looks: { [taken.id]: "active" }, range: [0, place - 1] });
    let index = place;
    while (index > 0 && log.compare(bars[index - 1], taken) > 0) {
      const bigger = bars[index - 1];
      log.swap(index - 1, index);
      index -= 1;
      log.show(`${bigger.value} is bigger than ${taken.value}, so it moves right to make room.`, { looks: both(bigger, taken), range: [0, place] });
    }
    log.show(index === 0 ? `${taken.value} is the smallest so far, so it goes first.` : `${bars[index - 1].value} is smaller than ${taken.value}, so ${taken.value} ${index === place ? "stays where it is" : "goes in right after it"}.`, { looks: { [taken.id]: "active" }, range: [0, place] });
  }
  return log.finish();
}

function merge(log) {
  const { bars } = log;
  const sort = (low, high) => {
    if (low === high) return;
    const middle = Math.floor((low + high) / 2);
    sort(low, middle);
    sort(middle + 1, high);
    const left = bars.slice(low, middle + 1);
    const right = bars.slice(middle + 1, high + 1);
    const aside = {};
    const range = [low, high];
    const values = (list) => listed(list.map((bar) => bar.value));
    log.show(`Merge ${values(left)} with ${values(right)}. Each side is already in order.`, { range });
    const merged = [];
    const take = (side) => {
      const bar = side.shift();
      aside[bar.id] = low + merged.length;
      merged.push(bar);
      log.moved();
      return bar;
    };
    while (left.length && right.length) {
      const [first, second] = [left[0], right[0]];
      const fromLeft = log.compare(first, second) <= 0;
      const bar = take(fromLeft ? left : right);
      log.show(`${first.value} or ${second.value}? ${bar.value} is smaller, so it comes next.`, { looks: both(first, second), range, aside });
    }
    const rest = [...left, ...right];
    while (left.length || right.length) take(left.length ? left : right);
    log.show(`One side is empty, so ${values(rest)} ${rest.length === 1 ? "follows" : "follow"} without comparing.`, { range, aside });
    bars.splice(low, merged.length, ...merged);
    log.show(`${values(merged)} are in order now.`, { range });
  };
  sort(0, SIZE - 1);
  return log.finish(" Merge sort needs a second row of space, but it stays fast on any order.");
}

function quick(log) {
  const { bars, done } = log;
  const sort = (low, high) => {
    if (low > high) return;
    if (low === high) {
      done.add(bars[low].id);
      log.show(`${bars[low].value} is on its own, so it is in its final place.`, { looks: { [bars[low].id]: "active" } });
      return;
    }
    const pivot = bars[high];
    const range = [low, high];
    const marked = (looks = {}) => ({ looks: { ...looks, [pivot.id]: "pivot" }, range });
    log.show(`${pivot.value} is the pivot. Smaller numbers go to its left, bigger ones to its right.`, marked());
    let border = low;
    for (let index = low; index < high; index += 1) {
      const bar = bars[index];
      if (log.compare(bar, pivot) < 0) {
        if (border !== index) log.swap(border, index);
        log.show(`${bar.value} is smaller than ${pivot.value}, so it ${border === index ? "stays in" : "moves to"} the left part.`, marked({ [bar.id]: "active" }));
        border += 1;
      } else {
        log.show(`${bar.value} is bigger than ${pivot.value}, so it belongs on the right.`, marked({ [bar.id]: "active" }));
      }
    }
    if (border !== high) log.swap(border, high);
    done.add(pivot.id);
    log.show(`${pivot.value} goes between the two parts. That is its final place.`, { looks: { [pivot.id]: "active" }, range });
    sort(low, border - 1);
    sort(border + 1, high);
  };
  sort(0, SIZE - 1);
  return log.finish(" The pivots decide the speed: one near the middle splits the work in half.");
}

const SORT_WITH = { bubble, selection, insertion, merge, quick };

function play(state) {
  const log = recorder(state);
  log.show(`Play ${state.method} sort on these numbers, or go through it one step at a time.`);
  return SORT_WITH[state.method](log);
}

export const sorting = {
  id: "sorting",
  name: "Sorting",
  auto: "sort",
  start: create,

  options: (state) => [
    { id: "method", label: "Sort with", values: SORTS, value: state.method },
    { id: "order", label: "Numbers", values: ORDERS, value: state.order },
  ],
  // Another method gets the same numbers, so the two can be compared.
  choose: (state, option, value, random) => (option === "method" ? { ...state, method: value } : create(random, { ...state, order: value })),

  draw({ bars, aside, done, range, method }) {
    const rows = 5;
    const half = method === "merge";
    return {
      columns: SIZE,
      rows,
      cell: 76,
      row: 44,
      boxes: range ? [{ id: "range", look: "range", x: (range[0] + range[1] + 1) / 2, y: rows / 2, width: range[1] - range[0] + 1, height: rows }] : [],
      tiles: bars.map((bar, index) => {
        const lifted = aside[bar.id] !== undefined;
        const height = (0.55 + bar.value / 100 * (half ? 1.65 : 4.1));
        return { ...bar, bar: true, height, x: (lifted ? aside[bar.id] : index) + 0.5, y: (half && !lifted ? rows : half ? rows / 2 - 0.1 : rows) - height / 2, done: done.includes(bar.id) };
      }),
    };
  },

  describe: ({ bars, method }) => `Numbers for ${method} sort, from the left: ${bars.map((bar) => bar.value).join(", ")}.`,

  actions: () => [{ id: "new", label: "New numbers" }],

  run: (state, action, random) => play(action.id === "new" ? create(random, state) : state),

  ask(random, { method = "bubble" } = {}) {
    const state = create(random, { method });
    const sorted = [...state.bars].sort((first, second) => first.value - second.value);
    const frames = play(state);
    const first = (test, from = 0) => frames.findIndex((frame, index) => index >= from && test(frame));
    const inPlace = (count) => first((frame) => frame.state.done.length === count);
    // The question stops the sort at one frame, and the answer plays it on to another.
    const between = (from, to, question) => ({ state: frames[from].state, looks: frames[from].looks, frames: frames.slice(from + 1, to + 1), ...question });
    if (method === "bubble") {
      return between(0, inPlace(1), {
        ask: "Bubble sort makes one pass from the left. Tap the bar that is in its final place after it.", answers: [sorted.at(-1).id],
        why: `Every swap carries the bigger bar along, so the biggest, ${sorted.at(-1).value}, ends up last.`,
      });
    }
    if (method === "selection") {
      const placed = pick(random, [1, 2, 3]);
      return between(inPlace(placed), inPlace(placed + 1), {
        looks: {}, ask: `${plural(placed, "bar is", "bars are")} in place. Tap the bar that selection sort puts next to ${placed === 1 ? "it" : "them"}.`, answers: [sorted[placed].id],
        why: `Selection sort looks for the smallest number left, which is ${sorted[placed].value}.`,
      });
    }
    if (method === "insertion") {
      const place = pick(random, [2, 3, 4]);
      const taken = first((frame) => frame.state.range?.[1] === place - 1 && frame.note.includes("Take the next one"));
      const { bars } = frames[taken].state;
      return between(taken, first((frame) => /goes (in|first)|stays where/u.test(frame.note), taken + 1), {
        looks: {}, ask: `The first ${place} bars are in order. Tap the bar that is inserted next.`, answers: [bars[place].id],
        why: `Insertion sort takes the first bar after the sorted part, ${bars[place].value}, whatever its size.`,
      });
    }
    if (method === "merge") {
      const last = first((frame) => frame.state.range?.[0] === 0 && frame.state.range[1] === SIZE - 1);
      return between(last, last + 1, {
        ask: "Each half is in order. Tap the bar that comes first in the merged list.", answers: [sorted[0].id],
        why: `Only the first bar of each half can be the smallest. Of those two, ${sorted[0].value} is smaller.`,
      });
    }
    const pivot = state.bars.at(-1);
    const place = sorted.indexOf(pivot);
    return between(1, inPlace(1), {
      ask: `${pivot.value} is the pivot. Tap the bar standing where the pivot ends up.`, answers: [state.bars[place].id],
      why: `${plural(place, "number is", "numbers are")} smaller than ${pivot.value}, so it ends up in place ${place + 1}.`,
    });
  },
};
