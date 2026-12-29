import { shuffler } from "./arcadeShuffle.js";

function ring(i, count) {
  const angle = 2 * Math.PI * i / count;
  return { x: Math.round(50 + 50 * Math.sin(angle)), y: Math.round(50 - 50 * Math.cos(angle)) };
}

function hashTable(shuffle, hard) {
  const size = hard ? 9 : 7;
  // Every round includes a collision at the boundary. Distinct quotients
  // let us vary the keys while preserving the desired collision patterns.
  const middle = shuffle([2, 3, 4])[0];
  const homes = hard ? [middle, 7, 8, 7, middle, 0, 8] : [middle, 6, middle, 6, 0];
  const quotients = shuffle([2, 3, 4, 5, 6, 7, 8, 9]);
  const keys = homes.map((slot, i) => quotients[i] * size + slot);
  const tasks = keys.map(String);
  const initial = { slots: Array(size).fill(null), index: 0, probes: [], collisions: 0 };
  const nextSlot = ({ index, probes }) => probes.length ? (probes.at(-1) + 1) % size : keys[index] % size;

  function view(state) {
    const { slots, index, probes, collisions } = state;
    const complete = index === keys.length;
    const value = keys[index];
    const slot = complete ? null : nextSlot(state);
    const last = probes.at(-1);
    const previous = last ?? slots.indexOf(keys[index - 1]);
    const nodes = slots.map((key, i) => ({
      id: String(i), label: key === null ? "+" : String(key), tag: "[" + i + "]",
      ...ring(i, size), empty: key === null, done: key !== null, active: previous === i,
      aria: "Slot " + i + (key === null ? ", empty" : ", holds " + key),
    }));
    const edges = nodes.map(({ id }, i) => ({
      from: id, to: String((i + 1) % size), lit: probes.includes(i) && i !== last,
    }));
    return {
      nodes, edges, tasks, index, complete, answer: complete ? "" : String(slot),
      prompt: complete ? "All keys stored" : probes.length ? "Probe the next slot for " + value + "." :
        "Find the starting slot for " + value + ".",
      detail: complete ? keys.length + " insertions · " + collisions + " collisions" :
        probes.length ? "Move one slot clockwise. After [" + (size - 1) + "], wrap to [0]." :
          "Use " + value + " % " + size + ". Tap the remainder even if that slot is full.",
      hint: complete ? "" : probes.length ?
        "Slot [" + last + "] holds " + slots[last] + ". The next probe goes to [" + slot + "]." :
        value + " = " + size + " × " + Math.floor(value / size) + " + " + slot + ". Start at [" + slot + "].",
      strip: complete ? { label: "Inserted", values: tasks } :
        { label: "Probe path", values: [...probes.map(i => "[" + i + "]"), "?"], active: probes.length },
      summary: "Linear probing checks consecutive slots until one is free. A long cluster means more work per insertion.",
    };
  }

  function move(state, id) {
    const { slots, index, probes, collisions } = state;
    if (index === keys.length) return { error: "Every key is already stored." };
    const i = nextSlot(state);
    if (id !== String(i)) {
      if (!probes.length) return { error: "Divide " + keys[index] + " by " + size + ". The remainder gives the first slot." };
      if (probes.at(-1) === size - 1) return { error: "The table wraps around. The slot after [" + (size - 1) + "] is [0]." };
      return { error: "Probe one slot past [" + probes.at(-1) + "]. Check every slot in order, even occupied ones." };
    }
    if (slots[i] !== null) return {
      state: { ...state, probes: [...probes, i], collisions: collisions + 1 },
      message: "Collision at [" + i + "]. Keep " + slots[i] + " there and continue clockwise.",
    };
    const filled = slots.slice();
    filled[i] = keys[index];
    return {
      state: { ...state, slots: filled, index: index + 1, probes: [] },
      message: keys[index] + " stored at [" + i + "] after " + (probes.length + 1) + (probes.length ? " probes." : " probe."),
    };
  }
  return { initial, view, move, inputs: { size, keys } };
}

function breadthFirst(shuffle, hard) {
  const ids = shuffle(hard ? "ABCDEFGHI" : "ABCDEF");
  const layout = hard ? ids.map((_, i) => [50 * (i % 3), 50 * Math.floor(i / 3)]) :
    [[0, 50], [32, 6], [32, 94], [68, 6], [68, 94], [100, 50]];
  const diagonal = shuffle([true, false])[0];
  const links = hard ? [
    [0, 1], [1, 2], [3, 4], [4, 5], [6, 7], [7, 8], [0, 3], [1, 4], [2, 5], [3, 6], [4, 7], [5, 8],
    diagonal ? [0, 4] : [1, 3], diagonal ? [5, 7] : [4, 8],
  ] : [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5], diagonal ? [1, 4] : [2, 3]];
  const edges = links.map(([a, b]) => ({ from: ids[a], to: ids[b] }));
  const adjacent = Object.fromEntries(ids.map(id => [id, []]));
  for (const { from, to } of edges) {
    adjacent[from].push(to);
    adjacent[to].push(from);
  }
  for (const list of Object.values(adjacent)) list.sort();
  const tasks = ids.map((_, i) => String(i + 1));
  const start = ids[0];
  const initial = { queue: [start], current: null, visited: [], hops: { [start]: 0 }, parent: {} };

  // Mark at enqueue time. Otherwise two vertices could both enqueue the
  // same neighbor while it is waiting for its turn in the queue.
  function neighbors({ current, hops }) {
    return current ? adjacent[current].filter(id => !Object.hasOwn(hops, id)) : [];
  }
  function view(state) {
    const { queue, current, visited, hops, parent } = state;
    const complete = visited.length === ids.length;
    const pending = neighbors(state);
    const nodes = ids.map((id, i) => {
      const distance = Object.hasOwn(hops, id) ? hops[id] + (hops[id] === 1 ? " hop" : " hops") : "";
      const status = id === current ? "processing" : visited.includes(id) ? "visited" : queue.includes(id) ? "queued" : "unseen";
      return {
        id, label: id, x: layout[i][0], y: layout[i][1], active: id === current, done: visited.includes(id),
        tag: distance,
        aria: id + ", " + status + (distance ? ", " + distance + " from " + start : "") + ". Neighbors " + adjacent[id].join(", "),
      };
    });
    return {
      nodes, edges: edges.map(e => ({ ...e, lit: parent[e.from] === e.to || parent[e.to] === e.from })),
      tasks, index: visited.length, complete, answer: complete ? "" : current ? pending[0] : queue[0],
      prompt: complete ? "Every node visited" : current ? "Queue an unseen neighbor of " + current + "." : "Visit the front of the queue.",
      detail: complete ? "Farthest node from " + start + " · " + Math.max(...Object.values(hops)) + " hops" :
        current ? "Choose A–Z. Skip nodes that already have a hop count." : "First in, first out. Remove the leftmost node, then explore its neighbors.",
      hint: complete ? "" : current ? "From " + current + " you can still reach " + pending.join(", ") + ". Queue " + pending[0] + " next." :
        queue[0] + " has waited the longest. Tap it to take it out of the queue.",
      strip: complete ? { label: "Visit order", values: visited } :
        { label: "Queue", values: queue.length ? queue : ["Empty"], ...(!current && { active: 0 }) },
      summary: "BFS visits nodes in order of distance from " + start + ". The first path to each node uses the fewest edges.",
    };
  }
  function move(state, id) {
    const { queue, current, visited, hops, parent } = state;
    if (visited.length === ids.length) return { error: "All nodes have been visited." };
    if (visited.includes(id)) return { error: id + " was already visited. Process each node just once." };
    let next, message;
    if (!current) {
      if (queue[0] !== id) return { error: queue.includes(id) ?
        id + " is still waiting. Visit the front before newer arrivals." : "Only a queued node can be visited. Check the left end of the queue." };
      next = { ...state, current: id, queue: queue.slice(1) };
      message = "Removed " + id + " from the front.";
    } else {
      const pending = neighbors(state);
      if (id === current) return { error: "You are already exploring " + current + ". Check the nodes connected to it." };
      if (queue.includes(id)) return { error: id + " is already queued. Its hop count was set when it first joined." };
      if (!pending.includes(id)) return { error: "There is no direct edge from " + current + " to " + id + "." };
      if (id !== pending[0]) return { error: "Another unseen neighbor of " + current + " comes before " + id + " alphabetically." };
      next = {
        ...state, queue: [...queue, id], hops: { ...hops, [id]: hops[current] + 1 }, parent: { ...parent, [id]: current },
      };
      message = "Added " + id + " at the back via " + current + ".";
    }
    if (!neighbors(next).length) {
      message += " Finished " + next.current + ".";
      next = { ...next, visited: [...visited, next.current], current: null };
    }
    return { state: next, message };
  }
  return { initial, view, move, inputs: { adjacent, start } };
}

function disjointSets(shuffle, hard) {
  const ids = shuffle(hard ? "ABCDEFGH" : "ABCDEF");
  const [a, b] = ids.slice(0, 2).sort();
  const [c, d] = ids.slice(2, 4).sort();
  const [e, f] = ids.slice(4, 6).sort();
  const [g, h] = ids.slice(6);
  // The requests deliberately include non-root members. Place each final
  // branch together so nodes stay put and newly added edges never cross.
  const pairs = hard ? [[a, b], [c, d], [e, f], [f, g], [b, d], [g, d], [f, h]] :
    [[a, b], [c, d], [b, e], [e, d], [d, f]];
  const requests = pairs.map(shuffle);
  const center = hard && c < a ? c : a;
  const [branch, leaf] = center === a ? [c, d] : [a, b];
  const outer = hard ? [center === a ? b : d, branch, leaf, h, f, e, g] : [b, c, d, f, e];
  const rotation = outer.indexOf(shuffle(outer)[0]);
  const positions = outer.map((id, i) => ({ id, ...ring(i + rotation, outer.length) }));
  positions.push({ id: center, x: 50, y: 50 });
  const tasks = requests.map(pair => pair.join("+"));
  const initial = { parent: Object.fromEntries(ids.map(id => [id, id])), index: 0, selected: null };

  function roots({ parent, index }) {
    const find = id => {
      while (parent[id] !== id) id = parent[id];
      return id;
    };
    const groups = {};
    for (const id of ids.slice().sort()) (groups[find(id)] ??= []).push(id);
    const size = id => groups[id].length;
    const [keep, attach] = (requests[index] || []).map(find).sort((x, y) => size(y) - size(x) || x.localeCompare(y));
    return { find, groups, size, keep, attach };
  }
  function view(state) {
    const { parent, index, selected } = state;
    const { groups, size, keep, attach } = roots(state);
    const complete = index === tasks.length;
    const nodes = positions.map(node => {
      const { id } = node;
      const root = parent[id] === id;
      const description = root ? "size " + size(id) : "parent " + parent[id];
      return {
        ...node, label: id, tag: root ? description : "→ " + parent[id], active: selected === id, done: !root,
        aria: id + ", " + description,
      };
    });
    const edges = ids.filter(id => parent[id] !== id).map(id => ({ from: id, to: parent[id], lit: true }));
    const [left, right] = requests[index] || [];
    return {
      nodes, edges, tasks, index, complete, answer: complete ? "" : selected ? attach : keep,
      prompt: complete ? "All nodes connected" : selected ? "Attach the other root to " + keep + "." :
        "Join " + left + " and " + right + ". Pick the root to keep.",
      detail: complete ? ids.length + " members · root " + center : selected ?
        "Follow parent arrows to the other set’s root. Only roots can be attached." :
        "Keep the larger set’s root. For equal sizes, keep the earlier letter.",
      hint: complete ? "" : selected ? "Tap " + attach + ". It is the root of " + groups[attach].join(", ") + "." :
        keep + " has size " + size(keep) + " and " + attach + " has size " + size(attach) + ". Keep " + keep +
          (size(keep) === size(attach) ? " because it comes first alphabetically." : " because its set is larger."),
      strip: { label: "Sets", values: Object.values(groups).map(members => members.join("")) },
      summary: "Joining the smaller tree to the larger keeps paths short. A node gains depth only when its set at least doubles in size.",
    };
  }
  function move(state, id) {
    if (state.index === tasks.length) return { error: "All nodes now belong to one set." };
    const { find, keep, attach, size } = roots(state);
    if (!ids.includes(id)) return { error: "Choose a node on the board." };
    if (id !== find(id)) return { error: id + " has a parent. Follow the arrows until you reach a node marked with a size." };
    if (id !== keep && id !== attach) return { error: "That set contains neither member of the requested pair." };
    if (!state.selected) {
      if (id !== keep) return { error: size(keep) === size(attach) ?
        "Both sets have size " + size(keep) + ". Keep the root that comes first alphabetically." :
        "That set has only " + size(id) + (size(id) === 1 ? " member." : " members.") + " Keep the larger set’s root." };
      return { state: { ...state, selected: id }, message: "Keeping " + keep + " as root of the combined set." };
    }
    if (id === keep) return { error: keep + " will stay the root. Choose the other root to link to it." };
    return {
      state: { parent: { ...state.parent, [attach]: keep }, index: state.index + 1, selected: null },
      message: attach + " now points to " + keep + ". The new set has " + (size(keep) + size(attach)) + " members.",
    };
  }
  return { initial, view, move, inputs: { ids, requests } };
}

export function graphGame(id, seed = 0, hard = false) {
  const shuffle = shuffler(seed);
  if (id === "hash") return hashTable(shuffle, hard);
  if (id === "bfs") return breadthFirst(shuffle, hard);
  if (id === "union") return disjointSets(shuffle, hard);
  throw new Error("Unknown graph game");
}
