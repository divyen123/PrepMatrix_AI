import { firstTiles, nextTile, numbers, pick, plural } from "./shared.js";

const ROOM = 6;
const ready = (state, random) => nextTile(state, numbers(random, 1, { not: state.nodes.map((node) => node.value) })[0]);

function create(random, size = 4) {
  const nodes = firstTiles(numbers(random, size));
  return ready({
    nodes,
    head: nodes[0].id,
    links: Object.fromEntries(nodes.map((node, index) => [node.id, nodes[index + 1]?.id ?? null])),
    lifted: null,
    chosen: nodes[2].id,
    made: size,
  }, random);
}

const nodeOf = (state, id) => state.nodes.find((node) => node.id === id);
const nameOf = (state, id) => (id ? nodeOf(state, id).value : "null");

/** Follows the links from head until `stop` says so, one frame for every node on the way. */
function walk(state, stop) {
  const frames = [];
  const seen = {};
  for (let id = state.head, steps = 1; id; id = state.links[id], steps += 1) {
    const { value } = nodeOf(state, id);
    frames.push({ state, looks: { ...seen, [id]: "active" }, steps, note: steps === 1 ? `Start at head, which points to ${value}.` : `Follow the link to ${value}.` });
    if (stop(id)) break;
    seen[id] = "seen";
  }
  return frames;
}

function addFront(state, random) {
  const { next, head } = state;
  const made = { ...state, nodes: [next, ...state.nodes], links: { ...state.links, [next.id]: null }, lifted: next.id };
  const pointed = { ...made, links: { ...made.links, [next.id]: head } };
  return [
    { state: made, looks: { [next.id]: "active" }, steps: 0, note: `First make a node for ${next.value}.` },
    { state: pointed, looks: { [next.id]: "active" }, steps: 1, note: head ? `Point it at the first node, ${nameOf(state, head)}. If head moved before this, the rest of the list would be lost.` : "It points to null, because the list is empty." },
    { state: ready({ ...pointed, head: next.id, lifted: null, chosen: state.chosen ?? next.id }, random), looks: { [next.id]: "active" }, steps: 2, note: `Now move head to ${next.value}. Only two links were set, however long the list is.` },
  ];
}

function addEnd(state, random) {
  const { next, nodes, head } = state;
  if (!head) return addFront(state, random);
  const last = nodes.at(-1);
  const frames = walk(state, (id) => !state.links[id]);
  const steps = frames.length;
  frames.at(-1).note = `${frames.length === 1 ? `Start at head. ${last.value}` : `Follow the link to ${last.value}. It`} points to null, so it is the last node.`;
  const made = { ...state, nodes: [...nodes, next], links: { ...state.links, [next.id]: null }, lifted: next.id };
  return [
    ...frames,
    { state: made, looks: { [last.id]: "active", [next.id]: "active" }, steps, note: `Make a node for ${next.value}. It points to null, because nothing comes after it.` },
    {
      state: ready({ ...made, links: { ...made.links, [last.id]: next.id }, lifted: null }, random),
      looks: { [next.id]: "active" },
      steps: steps + 1,
      note: `Point ${last.value} at ${next.value}. Most of the work was the walk to the end, past ${plural(steps, "node")}.`,
    },
  ];
}

function remove(state, id) {
  const gone = nodeOf(state, id);
  const after = state.links[id];
  const nodes = state.nodes.filter((node) => node.id !== id);
  const { [id]: _dropped, ...links } = state.links;
  const chosen = after ?? nodes.at(-1)?.id ?? null;
  const freed = `Nothing points to ${gone.value} any more, so its memory can be freed.`;
  if (id === state.head) {
    return [
      { state: { ...state, head: after, lifted: id }, looks: { [id]: "stop" }, steps: 1, note: after ? `${gone.value} is the first node, so head moves on to ${nameOf(state, after)}.` : `${gone.value} is the only node, so head now points to null.` },
      { state: { ...state, nodes, links, head: after, chosen }, steps: 1, note: freed },
    ];
  }
  const frames = walk(state, (node) => state.links[node] === id);
  const before = nodeOf(state, Object.keys(state.links).find((node) => state.links[node] === id));
  const steps = frames.length;
  frames.at(-1).looks[id] = "stop";
  frames.at(-1).note += ` Its link leads to ${gone.value}, so this is the link to change.`;
  return [
    ...frames,
    { state: { ...state, links: { ...state.links, [before.id]: after }, lifted: id }, looks: { [before.id]: "active", [id]: "stop" }, steps: steps + 1, note: `Point ${before.value} past it, ${after ? `straight at ${nameOf(state, after)}` : "at null"}.` },
    { state: { ...state, nodes, links: { ...links, [before.id]: after }, chosen }, looks: { [before.id]: "active" }, steps: steps + 1, note: freed },
  ];
}

function find(state, id) {
  const frames = walk(state, (node) => node === id);
  const wanted = nodeOf(state, id).value;
  frames.slice(0, -1).forEach((frame) => { frame.note += ` That is not ${wanted}.`; });
  const last = frames.at(-1);
  last.looks = { ...last.looks, [id]: "good" };
  last.note = `Found ${wanted} after ${plural(frames.length, "node")}. A linked list has no index to jump with, so every search starts at head.`;
  return frames;
}

export const linkedList = {
  id: "linked-list",
  name: "Linked list",
  hint: "Tap a node to choose it. Then add, find or delete, and watch which links change.",
  enter: [0, -0.7],
  exit: [0, -0.9],
  start: (random) => create(random),

  draw({ nodes, links, head, lifted, chosen }) {
    const at = (index) => index + 0.5;
    const ids = nodes.map((node) => node.id);
    const shown = ids.filter((id) => id !== lifted);
    const first = ids.indexOf(head);
    return {
      columns: ROOM + 1,
      rows: 3.1,
      cell: 104,
      row: 62,
      slots: [{ id: "null", look: "null", label: "null", x: at(nodes.length), y: 1.85, name: "null" }],
      tiles: nodes.map((node, index) => ({ ...node, x: at(index), y: node.id === lifted ? 0.55 : 1.85, size: 0.68, chosen: node.id === chosen })),
      links: nodes.flatMap((node) => (node.id === lifted && !links[node.id] ? [] : [{ id: node.id, from: node.id, to: links[node.id] ?? "null" }])),
      tags: [{ id: "head", text: "head", points: "up", x: at(head ? first : nodes.length), y: 2.84, hidden: !head && shown.length > 0 }],
    };
  },

  describe: ({ nodes, head }) => (head ? `A linked list. head, then ${nodes.map((node) => node.value).join(", ")}, then null.` : "An empty linked list. head points to null."),

  actions(state) {
    const full = state.nodes.length === ROOM;
    const chosen = state.chosen && nodeOf(state, state.chosen);
    return [
      { id: "front", label: "Add at front", tile: state.next, main: true, disabled: full },
      { id: "end", label: "Add at end", tile: state.next, disabled: full },
      { id: "find", label: "Find", tile: chosen, disabled: !chosen },
      { id: "delete", label: "Delete", tile: chosen, disabled: !chosen },
    ];
  },

  run(state, action, random) {
    if (action.id === "front") return addFront(state, random);
    if (action.id === "end") return addEnd(state, random);
    if (action.id === "find") return find(state, state.chosen);
    if (action.id === "delete") return remove(state, state.chosen);
    return [{ state: { ...state, chosen: action.tile }, looks: {}, steps: 0, note: `${nameOf(state, action.tile)} is chosen. You can find it or delete it.` }];
  },

  tap: (state, id) => (nodeOf(state, id) ? { id: "choose", tile: id } : null),

  ask(random) {
    const state = create(random);
    const [first, second, third, fourth] = state.nodes;
    return pick(random, [
      {
        state: { ...state, chosen: third.id }, ask: `${third.value} is deleted. Tap the node that ${second.value} points to afterwards.`, answers: [fourth.id], then: [{ id: "delete" }],
        why: `${second.value} has to skip ${third.value} and point at what came after it, ${fourth.value}.`,
      },
      {
        state, ask: `${state.next.value} is added at the front. Tap the node it has to point to.`, answers: [first.id], then: [{ id: "front" }],
        why: `The new node points at the old first node, ${first.value}. Then head moves to the new node.`,
      },
      {
        state: { ...state, chosen: fourth.id }, ask: `The list is searched for ${fourth.value}. Tap the node that is checked first.`, answers: [first.id], then: [{ id: "find" }],
        why: "The only way in is head, so every search starts there and follows the links.",
      },
      {
        state: { ...state, chosen: first.id }, ask: `${first.value} is deleted. Tap the node that head points to afterwards.`, answers: [second.id], then: [{ id: "delete" }],
        why: `head moves to the second node, ${second.value}.`,
      },
    ]);
  },
};
