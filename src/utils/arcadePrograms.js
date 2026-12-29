import { systemPrograms } from "./arcadeSystemPrograms.js";
import { databasePrograms } from "./arcadeDatabasePrograms.js";

// Use only the engine's generated numbers and letters. Each program solves
// the original board from its inputs, independently of the student's moves.
const literal = value => JSON.stringify(value).replaceAll(",", ", ");

function bst({ tree, keys }) {
  const values = literal(tree);
  return {
    focus: "tree",
    lesson: "The root is at index 0. The children of index i are at 2 × i + 1 and 2 × i + 2. Follow i to the first empty slot.",
    experiment: "Reverse the order of the incoming keys. Do they reach the same slots?",
    python: `tree = ${values.replaceAll("null", "None")}
keys = ${literal(keys)}
for key in keys:
    i = 0
    while tree[i] is not None:
        if key < tree[i]:
            i = 2 * i + 1
        else:
            i = 2 * i + 2
    tree[i] = key
    print(i)`,
    javascript: `const tree = ${values};
const keys = ${literal(keys)};
for (const key of keys) {
  let i = 0;
  while (tree[i] != null) {
    if (key < tree[i]) {
      i = 2 * i + 1;
    } else {
      i = 2 * i + 2;
    }
  }
  tree[i] = key;
  console.log(i);
}`,
  };
}

function hash({ size, keys }) {
  return {
    focus: "slots",
    lesson: "Compare the starting remainder with the printed slot index. Every full slot adds a probe, and modulo wraps the search around.",
    experiment: "Change the first two keys to the table size and twice the table size. Where does the second key land?",
    python: `slots = [None] * ${size}
keys = ${literal(keys)}
for key in keys:
    i = key % len(slots)
    for probe in range(len(slots)):
        if slots[i] is None:
            slots[i] = key
            print(i)
            break
        i = (i + 1) % len(slots)`,
    javascript: `const slots = Array(${size}).fill(null);
const keys = ${literal(keys)};
for (const key of keys) {
  let i = key % slots.length;
  for (let probe = 0; probe < slots.length; probe++) {
    if (slots[i] === null) {
      slots[i] = key;
      console.log(i);
      break;
    }
    i = (i + 1) % slots.length;
  }
}`,
  };
}

function heap({ heap, count }) {
  return {
    focus: "heap",
    lesson: "The heap is stored one level at a time. Each print dispatches the minimum. Follow i as the replacement moves down.",
    experiment: "Run one more extraction. Predict the next root before the last swap.",
    python: `heap = ${literal(heap)}
for turn in range(${count}):
    print(heap[0])
    heap[0] = heap.pop()
    i = 0
    while 2 * i + 1 < len(heap):
        child = 2 * i + 1
        right = child + 1
        if right < len(heap) and heap[right] < heap[child]:
            child = right
        if heap[i] <= heap[child]:
            break
        heap[i], heap[child] = heap[child], heap[i]
        i = child`,
    javascript: `const heap = ${literal(heap)};
for (let turn = 0; turn < ${count}; turn++) {
  console.log(heap[0]);
  heap[0] = heap.pop();
  let i = 0;
  while (2 * i + 1 < heap.length) {
    let child = 2 * i + 1;
    const right = child + 1;
    if (right < heap.length && heap[right] < heap[child]) {
      child = right;
    }
    if (heap[i] <= heap[child]) break;
    [heap[i], heap[child]] = [heap[child], heap[i]];
    i = child;
  }
}`,
  };
}

function bfs({ adjacent, start }) {
  // The letters in each string are the neighboring vertices in tie-break order.
  const graph = JSON.stringify(Object.fromEntries(Object.entries(adjacent).map(([id, list]) => [id, list.join("")])), null, 2);
  return {
    focus: "queue",
    lesson: "Each string lists neighbors in alphabetical order. Mark them seen as they join the queue. Select order to watch visits accumulate.",
    experiment: "Change the starting node. Which vertices now take just one hop to reach?",
    python: `queue = ["${start}"]
seen = queue.copy()
order = []
graph = ${graph}
while queue:
    node = queue.pop(0)
    order.append(node)
    for neighbor in graph[node]:
        if neighbor not in seen:
            seen.append(neighbor)
            queue.append(neighbor)
print(" ".join(order))`,
    javascript: `const queue = ["${start}"];
const seen = [...queue];
const order = [];
const graph = ${graph};
while (queue.length) {
  const node = queue.shift();
  order.push(node);
  for (const neighbor of graph[node]) {
    if (!seen.includes(neighbor)) {
      seen.push(neighbor);
      queue.push(neighbor);
    }
  }
}
console.log(order.join(" "));`,
  };
}

function trie({ words }) {
  return {
    focus: "prefixes",
    lesson: "Each new edge creates one prefix. Reusing an edge adds nothing. The end marker stores a whole word even when children follow it.",
    experiment: "Add a word that shares the first two letters. Count how many new nodes it creates.",
    python: `words = ${literal(words)}
root = {}
prefixes = []
for word in words:
    node = root
    prefix = ""
    for letter in word:
        prefix += letter
        if letter not in node:
            node[letter] = {}
            prefixes.append(prefix)
        node = node[letter]
    node["end"] = True
    print(word)`,
    javascript: `const words = ${literal(words)};
const root = {};
const prefixes = [];
for (const word of words) {
  let node = root;
  let prefix = "";
  for (const letter of word) {
    prefix += letter;
    if (!(letter in node)) {
      node[letter] = {};
      prefixes.push(prefix);
    }
    node = node[letter];
  }
  node.end = true;
  console.log(word);
}`,
  };
}

function union({ ids, requests }) {
  const nodes = ids.slice().sort();
  const parent = literal(Object.fromEntries(nodes.map(id => [id,id])));
  const sizes = literal(Object.fromEntries(nodes.map(id => [id,1])));
  const pairs = literal(requests.map(pair => pair.join("")));
  return {
    focus: "parent",
    lesson: "Each pair names two islands. Follow parent links to the roots. Size is meaningful only at roots. Equal sizes favor the earlier letter.",
    experiment: "Reverse each pair. Does it change which root survives?",
    python: `parent = ${parent}
size = ${sizes}
pairs = ${pairs}
def find(node):
    while parent[node] != node:
        node = parent[node]
    return node

for a, b in pairs:
    x, y = find(a), find(b)
    if x == y:
        continue
    if size[x] < size[y] or (size[x] == size[y] and x > y):
        x, y = y, x
    parent[y] = x
    size[x] += size[y]
    print(x)`,
    javascript: `const parent = ${parent};
const size = ${sizes};
const pairs = ${pairs};
function find(node) {
  while (parent[node] !== node) {
    node = parent[node];
  }
  return node;
}
for (const [a, b] of pairs) {
  let x = find(a), y = find(b);
  if (x === y) continue;
  if (size[x] < size[y] || (size[x] === size[y] && x > y)) {
    [x, y] = [y, x];
  }
  parent[y] = x;
  size[x] += size[y];
  console.log(x);
}`,
  };
}

const programs = { bst, hash, heap, bfs, trie, union, ...systemPrograms, ...databasePrograms };

export function arcadeProgram(id, title, level, seed, inputs) {
  return {
    ...programs[id](inputs),
    game: id,
    key: ["arcade", id, level, seed].join("."),
    title: title + " · " + level[0].toUpperCase() + level.slice(1),
  };
}
