/*
 * Finds the live models that fit a topic, from its title and text alone. Small enough to load with every notebook;
 * the models themselves load only when one is shown.
 *
 * `needs` has to appear somewhere in the topic, because many of these words have other meanings:
 * a protocol stack, heap memory, a graph of a function.
 */
const RULES = [
  {
    id: "stack", name: "Stack", title: /\bstacks?\b/u,
    needs: /\b(?:push(?:ed|es|ing)?|pop(?:ped|s|ping)?|lifo|last[ -]in[, -]+first[ -]out)\b/u,
    not: /\b(?:protocol|network|tcp|osi|tech(?:nology)?|full|mean|mern|software|web)[ -]stacks?\b|\bstack (?:overflow attack|exchange)/u,
  },
  {
    id: "queue", name: "Queue", title: /\b(?:de)?queues?\b/u,
    needs: /\b(?:enqueue[ds]?|dequeue[ds]?|fifo|first[ -]in[, -]+first[ -]out|rear)\b/u,
    not: /\b(?:priority|message|job|task|ready|print|double[ -]ended) queues?\b|\bdeques?\b|\bqueu(?:e|ing|eing) theory\b/u,
  },
  { id: "linked-list", name: "Linked list", title: /\blinked[ -]lists?\b/u, not: /\b(?:doubly|circular|skip)\b/u },
  {
    id: "array", name: "Array", title: /\barrays?\b/u, needs: /\b(?:index(?:es|ed|ing)?|indices|elements?)\b/u,
    not: /\b(?:2[ -]?d|3[ -]?d|two|three|multi)[ -]?dimensional|\b(?:2|3)[ -]?d\b|\b(?:antenna|solar|phased|disk|gate|logic|sensor|micro|suffix)[ -]?arrays?\b|\bassociative\b/u,
  },
  { id: "searching", name: "Binary search", options: { method: "binary" }, title: /\bbinary search(?!\s+trees?\b)/u },
  { id: "searching", name: "Linear search", options: { method: "linear" }, title: /\b(?:linear|sequential) search/u },
  { id: "searching", name: "Searching", title: /\bsearch(?:ing)? (?:algorithms?|techniques?|methods?)\b|^searching\b/u, needs: /\b(?:binary|linear|sequential) search/u },
  ...["bubble", "selection", "insertion", "merge", "quick"].map((method) => ({
    id: "sorting", name: `${method[0].toUpperCase()}${method.slice(1)} sort`, options: { method }, title: new RegExp(`\\b${method}[ -]?sort(?:ing)?\\b`, "u"),
  })),
  { id: "sorting", name: "Sorting", title: /\bsorting\b/u, needs: /\b(?:bubble|selection|insertion|merge|quick)[ -]?sort/u },
  { id: "search-tree", name: "Binary search tree", title: /\bbinary search trees?\b|\bbsts?\b/u },
  ...Object.entries({ in: "In-order", pre: "Pre-order", post: "Post-order", level: "Level-order" }).map(([order, name]) => ({
    id: "search-tree", name: `${name} visit`, options: { order }, title: new RegExp(`\\b${order}[ -]?order (?:tree )?(?:traversal|visit)`, "u"),
  })),
  {
    id: "search-tree", name: "Binary tree", title: /\bbinary trees?\b|\btree traversals?\b/u,
    needs: /\b(?:left|right) (?:child|children|sub-?trees?)\b|\b(?:in|pre|post)[ -]?order\b/u,
  },
  {
    id: "heap", name: "Heap", title: /\b(?:(?:binary|max|min)[ -])?heaps?\b|\bheap[ -]?sort|\bpriority queues?\b/u,
    needs: /\b(?:heapify|(?:max|min)[ -]?heaps?|complete binary tree|parent|highest priority|root)\b/u,
    not: /\bheap (?:memory|allocation|space|dump|corruption)\b|\b(?:fibonacci|binomial)\b/u,
  },
  {
    id: "hash-table", name: "Hash table", title: /\bhash(?:ing| tables?| maps?| functions?)?\b|\bhashmaps?\b/u,
    needs: /\b(?:buckets?|collisions?|slots?)\b/u,
    not: /\b(?:cryptograph\w*|passwords?|sha-?\d*|md5|digests?|digital signatures?|blockchain)\b/u,
  },
  { id: "graph", name: "Breadth-first search", options: { method: "bfs" }, title: /\bbfs\b|\bbreadth[ -]first\b/u },
  { id: "graph", name: "Depth-first search", options: { method: "dfs" }, title: /\bdfs\b|\bdepth[ -]first\b/u },
  {
    id: "graph", name: "Graph search", title: /\bgraph (?:traversals?|search(?:es|ing)?|algorithms?|theory|data structures?)\b|\bgraphs\b/u,
    needs: /\b(?:bfs|dfs|breadth[ -]first|depth[ -]first|(?:vertex|vertices|nodes)\b[\s\S]{0,200}\bedges?)\b/u,
  },
];
const MOST = 3;
/** What a student can do with each model. */
const TITLES = {
  array: "Insert into and delete from an array",
  graph: "Explore a graph",
  "hash-table": "Fill a hash table",
  heap: "Build a heap",
  "linked-list": "Rewire a linked list",
  queue: "Run your own queue",
  "search-tree": "Grow a binary search tree",
  searching: "Find the hidden number",
  sorting: "Watch a sort, step by step",
  stack: "Push and pop your own stack",
};

/** The live models for a topic, in the order its title names them: [{ id, name, options, title }]. */
export function liveModelsFor({ title = "", text = "" } = {}) {
  const heading = String(title).toLowerCase();
  const all = `${heading}\n${String(text).toLowerCase()}`;
  const places = new Map();
  for (const rule of RULES) {
    const place = heading.search(rule.title);
    if (place < 0 || (rule.needs && !rule.needs.test(all)) || rule.not?.test(heading)) continue;
    const other = places.get(rule.id);
    // "Linear and binary search" opens on the one named first, and "Sorting with quick sort" on quick sort.
    const better = !other || (rule.options && (!other.rule.options || place < other.place));
    places.set(rule.id, { rule: better ? rule : other.rule, place: Math.min(place, other?.place ?? place) });
  }
  return [...places.values()]
    .sort((first, second) => first.place - second.place)
    .slice(0, MOST)
    .map(({ rule: { id, name, options = {} } }) => ({ id, name, options, title: TITLES[id] }));
}
