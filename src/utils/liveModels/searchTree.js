import { firstTiles, nextTile, numbers, pick, plural } from "./shared.js";

const MOST = 10;
const DEEPEST = 4;
const ORDERS = [
  { id: "in", label: "In-order" },
  { id: "pre", label: "Pre-order" },
  { id: "post", label: "Post-order" },
  { id: "level", label: "Level order" },
];

const add = (node, tile) => {
  if (!node) return { ...tile, left: null, right: null };
  return tile.value < node.value ? { ...node, left: add(node.left, tile) } : { ...node, right: add(node.right, tile) };
};
const leftmost = (node) => (node.left ? leftmost(node.left) : node);
const drop = (node, value) => {
  if (!node) return null;
  if (value < node.value) return { ...node, left: drop(node.left, value) };
  if (value > node.value) return { ...node, right: drop(node.right, value) };
  if (!node.left || !node.right) return node.left || node.right;
  const next = leftmost(node.right);
  return { ...next, left: node.left, right: drop(node.right, next.value) };
};
/** The nodes passed on the way to a value, or to the free place where it belongs. */
const path = (node, value) => (!node ? [] : [node, ...(value === node.value ? [] : path(value < node.value ? node.left : node.right, value))]);

const inOrder = (node) => (node ? [...inOrder(node.left), node, ...inOrder(node.right)] : []);
const ORDER = {
  in: inOrder,
  pre: (node) => (node ? [node, ...ORDER.pre(node.left), ...ORDER.pre(node.right)] : []),
  post: (node) => (node ? [...ORDER.post(node.left), ...ORDER.post(node.right), node] : []),
  level(node) {
    const line = node ? [node] : [];
    for (let place = 0; place < line.length; place += 1) line.push(...[line[place].left, line[place].right].filter(Boolean));
    return line;
  },
};
const VISIT = {
  in: { each: (value) => `Visit ${value}. Everything smaller is already listed.`, end: "An in-order visit lists a search tree from small to big." },
  pre: { each: (value) => `Visit ${value}, before anything below it.`, end: "A pre-order visit lists every parent before its children." },
  post: { each: (value) => `Visit ${value}. Everything below it is already listed.`, end: "A post-order visit lists every parent after its children." },
  level: { each: (value) => `Visit ${value}, the next one from left to right.`, end: "A level-order visit goes down one level at a time." },
};

function ready(state, random) {
  const values = inOrder(state.root).map((node) => node.value);
  const fits = Array.from({ length: 40 }, () => numbers(random, 1, { not: values })[0]).find((value) => path(state.root, value).length <= DEEPEST);
  return nextTile(state, fits ?? numbers(random, 1, { not: values })[0]);
}

function create(random, { order = "in" } = {}) {
  const values = numbers(random, 7, { low: 12, high: 96, apart: 5 }).sort((first, second) => first - second);
  const balanced = [3, 1, 5, 0, 2, 4, 6].map((rank) => values[rank]);
  const root = firstTiles(balanced).reduce(add, null);
  return ready({ root, order, output: [], chosen: root.right.left.id, made: 7 }, random);
}

const chosenNode = (state) => inOrder(state.root).find((node) => node.id === state.chosen);

/** One frame for every comparison on the way down. */
function descend(state, value) {
  const seen = {};
  return path(state.root, value).map((node, index) => {
    const frame = {
      state: { ...state, output: [] },
      looks: { ...seen, [node.id]: "active" },
      steps: index + 1,
      note: value === node.value ? `This is ${value}.` : `${value} is ${value < node.value ? "smaller" : "bigger"} than ${node.value}, so go ${value < node.value ? "left" : "right"}.`,
    };
    seen[node.id] = "seen";
    return frame;
  });
}

function insert(state, random) {
  const { next, root } = state;
  const frames = descend(state, next.value);
  const parent = path(root, next.value).at(-1);
  return [...frames, {
    state: ready({ ...state, root: add(root, next), output: [], chosen: next.id }, random),
    looks: { [next.id]: "active" },
    steps: frames.length,
    note: parent
      ? `Nothing is there, so ${next.value} becomes the ${next.value < parent.value ? "left" : "right"} child of ${parent.value}. It took ${plural(frames.length, "comparison")}.`
      : `The tree was empty, so ${next.value} becomes the root.`,
  }];
}

function find(state) {
  const { value, id } = chosenNode(state);
  const total = inOrder(state.root).length;
  const frames = descend(state, value);
  const last = frames.at(-1);
  last.looks[id] = "good";
  last.note = `Found ${value} in ${plural(frames.length, "look")}. The tree holds ${plural(total, "value")}, but each turn skips a whole side.`;
  return frames;
}

function remove(state) {
  const node = chosenNode(state);
  const { value, id } = node;
  const frames = descend(state, value);
  const steps = frames.length;
  const after = { ...state, root: drop(state.root, value), output: [] };
  after.chosen = inOrder(after.root)[0]?.id ?? null;
  frames.at(-1).looks[id] = "stop";
  if (node.left && node.right) {
    const heir = leftmost(node.right);
    frames.at(-1).note = `${value} has two children, so the next bigger value has to take its place.`;
    return [
      ...frames,
      { state: { ...state, output: [] }, looks: { [id]: "stop", [heir.id]: "active" }, steps: steps + 1, note: `Go right once, then left as far as possible. The next bigger value is ${heir.value}.` },
      { state: after, looks: { [heir.id]: "active" }, steps: steps + 2, note: `${heir.value} takes the place of ${value}. Everything on its left is still smaller and everything on its right still bigger.` },
    ];
  }
  const child = node.left || node.right;
  frames.at(-1).note = child ? `${value} has one child, ${child.value}.` : `${value} has no children.`;
  return [...frames, {
    state: after, looks: child ? { [child.id]: "active" } : {}, steps: steps + 1,
    note: child ? `${child.value} moves up and takes the place of ${value}.` : `Nothing hangs below ${value}, so it is simply removed.`,
  }];
}

function visit(state) {
  const { each, end } = VISIT[state.order];
  const nodes = ORDER[state.order](state.root);
  const seen = {};
  return nodes.map((node, index) => {
    const frame = {
      state: { ...state, output: nodes.slice(0, index + 1).map((item) => item.value) },
      looks: { ...seen, [node.id]: "active" },
      steps: index + 1,
      note: index === nodes.length - 1 ? `Visit ${node.value}. ${end}` : each(node.value),
    };
    seen[node.id] = "seen";
    return frame;
  });
}

export const searchTree = {
  id: "search-tree",
  name: "Binary search tree",
  layout: "side",
  hint: "Insert a number and watch the turns it takes. Tap any value to choose it for Find or Delete.",
  enter: [0, -0.8],
  exit: [0, 0.6],
  start: create,

  options: (state) => [{ id: "order", label: "Visiting order", values: ORDERS, value: state.order }],
  choose: (state, _option, order) => ({ ...state, order, output: [] }),

  draw({ root, chosen, output }) {
    const nodes = inOrder(root);
    const columns = Math.max(8, nodes.length + 0.6);
    const edge = (columns - nodes.length) / 2;
    const depth = (id, node = root, level = 0) => (!node ? -1 : node.id === id ? level : Math.max(depth(id, node.left, level + 1), depth(id, node.right, level + 1)));
    const placed = nodes.map((node, rank) => ({ id: node.id, value: node.value, hue: node.hue, x: edge + rank + 0.5, y: 0.75 + depth(node.id) * 1.2, size: 1.28, round: true, chosen: node.id === chosen }));
    return {
      columns,
      rows: Math.max(4.9, ...placed.map((tile) => tile.y + 0.75)),
      cell: 46,
      row: 46,
      most: 42,
      tiles: placed,
      links: nodes.flatMap((node) => [node.left, node.right].filter(Boolean).map((child) => ({ id: `${child.id}-up`, from: node.id, to: child.id, plain: true }))),
      output: output.length ? [{ label: "Visited", values: output }] : [],
    };
  },

  describe({ root }) {
    const nodes = ORDER.level(root);
    return nodes.length ? `A binary search tree with root ${nodes[0].value}. ${nodes.filter((node) => node.left || node.right).map((node) => `Under ${node.value}: ${[node.left && `left ${node.left.value}`, node.right && `right ${node.right.value}`].filter(Boolean).join(", ")}`).join(". ")}.` : "An empty tree.";
  },

  actions(state) {
    const chosen = chosenNode(state);
    return [
      { id: "insert", label: "Insert", tile: state.next, main: true, disabled: inOrder(state.root).length >= MOST },
      { id: "find", label: "Find", tile: chosen, disabled: !chosen },
      { id: "delete", label: "Delete", tile: chosen, disabled: !chosen },
      { id: "visit", label: "Visit all", disabled: !state.root },
    ];
  },

  run(state, action, random) {
    if (action.id === "insert") return insert(state, random);
    if (action.id === "find") return find(state);
    if (action.id === "delete") return remove(state);
    if (action.id === "visit") return visit(state);
    const node = inOrder(state.root).find((item) => item.id === action.tile);
    return [{ state: { ...state, chosen: node.id, output: [] }, steps: 0, note: `${node.value} is chosen. You can find it or delete it.` }];
  },

  tap: (state, id) => ({ id: "choose", tile: id }),

  ask(random) {
    const state = create(random);
    const { root, next } = state;
    const parent = path(root, next.value).at(-1);
    const order = pick(random, ["in", "post"]);
    const first = ORDER[order](root)[0];
    const target = pick(random, [root.left.left, root.left.right, root.right.left, root.right.right]);
    return pick(random, [
      {
        state, ask: `${next.value} is inserted. Tap the value that becomes its parent.`, answers: [parent.id], then: [{ id: "insert" }],
        why: `Going left for smaller and right for bigger ends at ${parent.value}, where the ${next.value < parent.value ? "left" : "right"} side is free.`,
      },
      {
        state: { ...state, order }, ask: `The tree is visited ${order === "in" ? "in-order" : "post-order"}. Tap the value that is visited first.`, answers: [first.id], then: [{ id: "visit" }],
        why: `${order === "in" ? "An in-order" : "A post-order"} visit goes left as far as it can before it lists anything.`,
      },
      {
        state: { ...state, chosen: target.id }, ask: `The tree is searched for ${target.value}. Tap the value checked right after the root.`, answers: [(target.value < root.value ? root.left : root.right).id], then: [{ id: "find" }],
        why: `${target.value} is ${target.value < root.value ? "smaller" : "bigger"} than ${root.value}, so the search goes ${target.value < root.value ? "left" : "right"}.`,
      },
      {
        state: { ...state, chosen: root.id }, ask: `${root.value} is deleted, and the next bigger value replaces it. Tap that value.`, answers: [leftmost(root.right).id], then: [{ id: "delete" }],
        why: "Go right once, then left as far as possible.",
      },
    ]);
  },
};
