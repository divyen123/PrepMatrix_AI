import { HUES, listed, pick } from "./shared.js";

const METHODS = [{ id: "bfs", label: "Breadth-first" }, { id: "dfs", label: "Depth-first" }];
const PLACES = { A: [0.8, 2], B: [2.6, 0.8], C: [2.6, 3.2], D: [4.6, 0.8], E: [4.6, 2.2], F: [4.6, 3.7], G: [6.6, 1.2], H: [6.6, 3] };
const ROADS = ["AB", "AC", "BD", "BE", "CE", "CF", "DG", "EH", "FH"];
const NAMES = Object.keys(PLACES);
const neighbours = (name) => ROADS.filter((road) => road.includes(name)).map((road) => road.replace(name, "")).sort();

/** One frame for every node, in the order the search visits them. */
function play(state) {
  const { start, method } = state;
  const visited = [];
  const roads = [];
  const frames = [{ state: { ...state, visited: [], waiting: [start], roads: [] }, looks: { [start]: "waiting" }, note: `Play a ${method === "bfs" ? "breadth-first" : "depth-first"} search from ${start}, or tap another place to start there.` }];
  const show = (name, waiting, note) => frames.push({
    state: { ...state, visited: [...visited], waiting: [...waiting], roads: [...roads] },
    looks: { ...(method === "bfs" ? Object.fromEntries(waiting.map((item) => [item, "waiting"])) : {}), [name]: "active" },
    steps: visited.length,
    note,
  });
  if (method === "bfs") {
    const line = [start];
    const known = new Set(line);
    while (line.length) {
      const name = line.shift();
      visited.push(name);
      const fresh = neighbours(name).filter((other) => !known.has(other));
      fresh.forEach((other) => { known.add(other); line.push(other); roads.push([name, other]); });
      show(name, line, `Visit ${name}. ${fresh.length ? `${listed(fresh)} ${fresh.length === 1 ? "is a new neighbour and joins" : "are new neighbours and join"} the queue.` : "It has no new neighbours."}`);
    }
  } else {
    const way = [];
    const go = (name) => {
      visited.push(name);
      way.push(name);
      for (;;) {
        const other = neighbours(name).find((item) => !visited.includes(item));
        const back = way.at(-2);
        show(name, way, `${visited.at(-1) === name ? `Visit ${name}. ` : `Back at ${name}. `}${other ? `${other} is not visited yet, so go deeper to it.` : back && visited.length < NAMES.length ? `Every neighbour is visited, so go back to ${back}.` : "Every place is visited."}`);
        if (!other) break;
        roads.push([name, other]);
        go(other);
        if (visited.length === NAMES.length) return;
      }
      way.pop();
    };
    go(start);
  }
  frames.at(-1).note = `Visit ${visited.at(-1)}. Every place is visited. ${method === "bfs" ? "Breadth-first search takes the nearest places first, level by level." : "Depth-first search follows one path to its end before it tries the next."}`;
  return frames;
}

const create = (_random, { method = "bfs", start = "A" } = {}) => ({ method, start, visited: [], waiting: [], roads: [] });

export const graph = {
  id: "graph",
  name: "Graph search",
  layout: "side",
  auto: "search",
  start: create,

  options: (state) => [{ id: "method", label: "Search", values: METHODS, value: state.method }],
  choose: (state, _option, method) => create(null, { ...state, method }),

  draw({ method, visited, waiting, roads }) {
    const used = (road) => roads.some(([from, to]) => road.includes(from) && road.includes(to));
    return {
      columns: 7.4,
      rows: 4.5,
      cell: 62,
      row: 60,
      most: 46,
      tiles: NAMES.map((name, index) => ({ id: name, value: name, hue: HUES[index % HUES.length], x: PLACES[name][0], y: PLACES[name][1], size: 0.8, round: true, pale: !visited.includes(name), badge: visited.includes(name) ? visited.indexOf(name) + 1 : null, name: `Place ${name}` })),
      links: ROADS.map((road) => ({ id: road, from: road[0], to: road[1], plain: true, used: used(road) })),
      output: [
        { label: method === "bfs" ? "Queue" : "Path", values: waiting, empty: "empty" },
        { label: "Visited", values: visited, empty: "none yet" },
      ],
    };
  },

  describe: ({ method, start }) => `Eight places joined by roads: ${ROADS.map((road) => `${road[0]} to ${road[1]}`).join(", ")}. ${method === "bfs" ? "Breadth-first" : "Depth-first"} search starts at ${start}.`,

  actions: () => [],

  run: (state, action) => play(action.id === "start" ? create(null, { ...state, start: action.tile }) : state),

  tap: (_state, id) => ({ id: "start", tile: id }),

  ask(random, { method = "bfs" } = {}) {
    const frames = play(create(random, { method, start: pick(random, ["A", "C", "D", "H"]) }));
    const stops = frames.slice(1).map((frame, index) => ({ frame, index: index + 1 })).filter(({ frame, index }) => index < frames.length - 1
      && frames[index + 1].state.visited.length > frame.state.visited.length && frame.state.visited.length > 1 && frame.state.visited.length < NAMES.length - 1);
    const { frame, index } = pick(random, stops);
    const next = frames[index + 1].state.visited.at(-1);
    const { visited, waiting } = frame.state;
    return {
      state: frame.state, looks: frame.looks, frames: [frames[index + 1]],
      ask: `${method === "bfs" ? "Breadth-first" : "Depth-first"} search has visited ${listed(visited)}, taking neighbours in alphabetical order. Tap the place it visits next.`,
      answers: [next],
      why: method === "bfs"
        ? `${next} has waited longest in the queue${waiting.length > 1 ? `, ahead of ${listed(waiting.slice(1))}` : ""}.`
        : `${next} is the first place next to ${waiting.at(-1)} that is not visited yet.`,
    };
  },
};
