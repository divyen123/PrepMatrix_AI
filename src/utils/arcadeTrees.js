import { shuffler } from "./arcadeShuffle.js";

const parent = i => Math.floor((i - 1) / 2);
const left = i => 2 * i + 1;
const level = i => Math.floor(Math.log2(i + 1));
const basic = [50, 22, 78, 4, 36, 64, 96];
const finished = { error: "This round is complete. Start a new board to play again." };

function ancestors(cursor) {
  const route = [];
  for (let i = cursor; i >= 0; i = parent(i)) route.unshift(i);
  return route;
}

function binaryBoard(prefix, positions, values, cursor, done = []) {
  const route = ancestors(cursor);
  const nodes = [], edges = [];
  values.forEach((value, i) => {
    if (positions[i] == null) return;
    const empty = value == null;
    const side = i % 2 ? "left" : "right";
    const label = empty ? "+" : String(value);
    const id = prefix + i;
    nodes.push({
      id, label, x: positions[i], y: level(i) * 100 / level(positions.length - 1),
      active: i === cursor, empty, done: done.includes(i),
      aria: i ? `${empty ? "Empty slot" : label}, ${side} child of ${values[parent(i)]}` : `Root ${label}`,
    });
    if (i) edges.push({ from: prefix + parent(i), to: id, lit: route.includes(i) });
  });
  return { nodes, edges };
}

function searchTree(shuffle, numbers, hard) {
  // Assign sorted keys in order, then remove the leaves. Every open slot
  // belongs to one unique interval and earlier inserts preserve the others.
  const shallow = shuffle([4, 5])[0];
  const positions = hard ? [
    50, shallow === 4 ? 20 : 30, shallow === 4 ? 70 : 80,
    ...(shallow === 4 ? [10, 30, 50, 90] : [10, 50, 70, 90]),
  ] : basic;
  if (hard) {
    let x = 0;
    for (let i = 7; i < 15; i++) {
      positions[i] = parent(i) === shallow ? null : x;
      if (positions[i] != null) x += 20;
    }
  }
  const sorted = numbers.slice(0, positions.filter(x => x != null).length).sort((a, b) => a - b);
  const values = Array(positions.length).fill(null);
  const leaves = [];
  function assign(i) {
    if (positions[i] == null) return;
    assign(left(i));
    const value = sorted.shift();
    if (positions[left(i)] == null) leaves.push(value);
    else values[i] = value;
    assign(left(i) + 1);
  }
  assign(0);
  const goals = shuffle(leaves).slice(0, hard ? 5 : 3);
  const tasks = goals.map(String);
  const initial = { values, index: 0, cursor: 0, placed: [] };

  function view({ values, index, cursor, placed }) {
    const complete = index === tasks.length;
    const board = binaryBoard("b", positions, values, complete ? -1 : cursor, placed);
    const target = goals[index];
    const current = values[cursor];
    const smaller = target < current;
    const next = left(cursor) + Number(!smaller);
    const side = smaller ? "left" : "right";
    const child = values[next] ?? "the empty slot";
    const path = ancestors(cursor).map(i => String(values[i]));
    return {
      ...board, tasks, index, complete, answer: complete ? "" : "b" + next,
      prompt: complete ? "All keys inserted" : `Insert ${target}. Which way from ${current}?`,
      detail: complete ? `${index} keys inserted in ${placed.reduce((sum, i) => sum + level(i), 0)} comparisons.` :
        "Smaller keys go left and larger keys go right. Follow one edge at a time. Select + to insert.",
      hint: complete ? "" : `${target} ${smaller ? "<" : ">"} ${current}. Choose ${child} on the ${side}.`,
      strip: complete ? { label: "Inserted", values: tasks } : { label: "Search path", values: path, active: path.length - 1 },
      summary: "Each comparison ruled out one branch. The number of comparisons depends on the height of the tree.",
    };
  }
  function move(state, key) {
    const { values, index, cursor, placed } = state;
    if (index === tasks.length) return finished;
    const target = goals[index];
    const smaller = target < values[cursor];
    const next = left(cursor) + Number(!smaller);
    if (key !== "b" + next) {
      if (key !== "b" + left(cursor) && key !== "b" + (left(cursor) + 1)) {
        return { error: `Choose a direct child of ${values[cursor]}. Follow the branches in order.` };
      }
      return { error: `${target} is ${smaller ? "smaller" : "larger"} than ${values[cursor]}. That branch holds ${smaller ? "larger" : "smaller"} keys.` };
    }
    const side = smaller ? "left" : "right";
    if (values[next] != null) {
      return { state: { ...state, cursor: next }, message: `Moved ${side} from ${values[cursor]} to ${values[next]}.` };
    }
    const updated = values.slice();
    updated[next] = target;
    return {
      state: { values: updated, index: index + 1, cursor: 0, placed: [...placed, next] },
      message: `Inserted ${target} as the ${side} child of ${values[cursor]}.`,
    };
  }
  return { initial, view, move, inputs: { tree: values, keys: goals } };
}

// The only possible violation after extracting the root lies on the path
// of the displaced last item. Move it down until both children are larger.
function smallerChild(values, i) {
  const a = left(i), b = a + 1;
  if (a >= values.length) return null;
  const child = b < values.length && values[b] < values[a] ? b : a;
  return values[child] < values[i] ? child : null;
}

function minHeap(numbers, hard) {
  const positions = hard ? [50, 27, 81, 9, 45, 69, 94, 0, 18, 36, 54] : basic;
  const values = numbers.slice(0, positions.length);
  for (let i = parent(values.length - 1); i >= 0; i--) {
    let cursor = i;
    for (let child = smallerChild(values, cursor); child != null; child = smallerChild(values, cursor)) {
      [values[cursor], values[child]] = [values[child], values[cursor]];
      cursor = child;
    }
  }
  const tasks = values.slice().sort((a, b) => a - b).slice(0, hard ? 5 : 3).map(String);
  const initial = { values, index: 0, cursor: null };
  function view({ values, index, cursor }) {
    const complete = index === tasks.length;
    const extracting = cursor == null;
    const next = extracting ? 0 : smallerChild(values, cursor);
    return {
      ...binaryBoard("h", positions, values, complete ? -1 : cursor ?? 0),
      tasks, index, complete, answer: complete ? "" : "h" + next,
      prompt: complete ? "Heap restored" : extracting ? "Extract the minimum." : `Which child should swap with ${values[cursor]}?`,
      detail: complete ? `${index} jobs dispatched. The new minimum is ${values[0]}.` :
        extracting ? `Select the root. The last job, ${values.at(-1)}, takes its place.` :
          "Sift down by selecting the smaller child. The swap sequence ends once the parent is smallest.",
      hint: complete ? "" : extracting ? `${values[0]} is at the top. Every parent is smaller than its children.` :
        `Choose ${values[next]}. It is the smallest child and belongs above ${values[cursor]}.`,
      strip: { label: "Heap array", values: values.map(String), active: cursor ?? 0 },
      summary: "Each extraction removed the smallest key. Sifting down restored heap order along a single path.",
    };
  }
  function move(state, key) {
    const { index, cursor } = state;
    if (index === tasks.length) return finished;
    const values = state.values.slice();
    const extracting = cursor == null;
    const next = extracting ? 0 : smallerChild(values, cursor);
    if (key !== "h" + next) {
      if (extracting) return { error: "The minimum is always at the root. Start there." };
      const other = next === left(cursor) ? next + 1 : next - 1;
      if (values[other] != null && key === "h" + other) {
        return { error: `Moving ${values[other]} up would leave a smaller child beneath it. Compare both children.` };
      }
      return { error: `Only a direct child of ${values[cursor]} can swap with it. Follow one edge down.` };
    }
    let message;
    if (extracting) {
      message = `Removed ${values[0]}. Moved ${values.at(-1)} to the root.`;
      values[0] = values.pop();
    } else {
      message = `Swapped ${values[cursor]} with ${values[next]}.`;
      [values[next], values[cursor]] = [values[cursor], values[next]];
    }
    const settled = smallerChild(values, next) == null;
    return {
      state: { values, index: index + Number(settled), cursor: settled ? null : next },
      message: message + (settled ? " Heap order restored." : ""),
    };
  }
  return { initial, view, move, inputs: { heap: values, count: tasks.length } };
}

// Every three-letter stem is itself a word. Advanced rounds place a word
// ending inside another word, so reaching a leaf cannot replace marking it.
const dictionaries = [
  ["CARD", "CART", "COWS", "BAND", "BANK", "BOWL"],
  ["PANE", "PANT", "PINE", "RAMP", "RANK", "RIBS"],
  ["FARM", "FARE", "FINS", "TAPE", "TAPS", "TINS"],
  ["BARK", "BARS", "BEDS", "MANY", "MANE", "MOPS"],
];

function prefixTree(shuffle, hard) {
  const words = shuffle(dictionaries)[0];
  const stems = [...new Set(words.map(word => word.slice(0, 3)))];
  const leaves = hard ? words : stems;
  const choices = shuffle(leaves);
  const tasks = hard ? [choices[0].slice(0, 3), choices[1], choices[0], choices[2]] : choices.slice(0, 3);
  const prefixes = new Map();
  leaves.forEach((word, i) => {
    for (let depth = 0; depth <= word.length; depth++) {
      const prefix = word.slice(0, depth);
      if (!prefixes.has(prefix)) prefixes.set(prefix, []);
      prefixes.get(prefix).push(i * 100 / (leaves.length - 1));
    }
  });
  const initial = { index: 0, prefix: "" };
  function view({ index, prefix }) {
    const complete = index === tasks.length;
    const word = tasks[index];
    const marking = prefix === word;
    const nodes = [], edges = [];
    for (const [path, xs] of prefixes) {
      const id = "t" + path;
      const done = tasks.slice(0, index).includes(path);
      nodes.push({
        id, label: path.at(-1) || "•", active: path === prefix && !complete, done,
        x: (xs[0] + xs.at(-1)) / 2, y: 100 * path.length / leaves[0].length,
        aria: path ? `${path.at(-1)}, prefix ${path}${done ? ", word end" : ""}` : "Root, empty prefix",
      });
      if (path) edges.push({ from: "t" + path.slice(0, -1), to: id, lit: prefix.startsWith(path) });
    }
    return {
      nodes, edges, tasks, index, complete,
      answer: complete ? "" : "t" + word.slice(0, prefix.length + 1),
      prompt: complete ? "All words marked" : marking ? `Mark the end of ${word}.` : `Follow the next letter of ${word}.`,
      detail: complete ? `${index} words saved. Each marked node is a word end.` :
        marking ? `Tap the active ${prefix.at(-1)} again to save the word. A word can end before a leaf.` :
          "Follow one edge per letter, starting at the dot. Tap the final letter twice to mark a word end.",
      hint: complete ? "" : marking ? `Select ${prefix.at(-1)} again. You have matched all of ${word}.` :
        `From ${prefix || "the root"}, choose the child labeled ${word[prefix.length]}.`,
      strip: complete ? { label: "Words", values: tasks } :
        { label: "Matched", values: [...word].map((c, i) => i < prefix.length ? c : "·"), active: Math.min(prefix.length, word.length - 1) },
      summary: "Shared prefixes reuse the same path. A word end marks an exact match even when a longer word continues below it.",
    };
  }
  function move({ index, prefix }, key) {
    const word = tasks[index];
    if (!word) return finished;
    const next = word.slice(0, prefix.length + 1);
    if (key !== "t" + next) {
      if (word === prefix) return { error: `You have matched every letter. Tap the active ${prefix.at(-1)} again to mark the end.` };
      if (key === "t" + prefix) return { error: `There are still letters to match. Follow the next edge for ${word}.` };
      if (typeof key === "string" && key.startsWith("t" + prefix) && key.length === prefix.length + 2) {
        return { error: `That would spell ${key.slice(1)}. Check the next letter of ${word}.` };
      }
      return { error: `Choose a direct child of ${prefix || "the root"}. Match one letter at a time.` };
    }
    if (word === prefix) {
      return { state: { index: index + 1, prefix: "" }, message: `Marked ${word} as a complete word.` };
    }
    return { state: { index, prefix: next }, message: `Matched ${next}.` };
  }
  return { initial, view, move, inputs: { words: tasks } };
}

export function treeGame(id, seed = 0, hard = false) {
  const shuffle = shuffler(seed);
  if (id === "trie") return prefixTree(shuffle, hard);
  const numbers = shuffle(Array.from({ length: 90 }, (_, i) => i + 10));
  if (id === "bst") return searchTree(shuffle, numbers, hard);
  if (id === "heap") return minHeap(numbers, hard);
  throw new RangeError("Unknown tree game");
}
