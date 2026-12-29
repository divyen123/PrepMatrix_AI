import { treeGame } from "./arcadeTrees.js";
import { graphGame } from "./arcadeGraphs.js";

export const games = {
  bst: {
    name: "Branch builder", topic: "Binary search tree", color: "#5af3cd", shape: "disk", play: treeGame,
    goal: "Find a home for every new key.",
    rule: "Compare the incoming key with the current node. Go left for smaller keys and right for larger ones. Tap an empty slot to insert it.",
    tip: "Only the nodes on your path matter. A balanced tree keeps those paths short.",
  },
  hash: {
    name: "Collision course", topic: "Hash table", color: "#ffba6b", shape: "hex", play: graphGame,
    goal: "Park keys in a ring of slots.",
    rule: "Start at the remainder of key ÷ table size. If the slot is full, tap it, then try the next slot clockwise. Wrap back to zero at the end.",
    tip: "This is linear probing. Long runs of full slots make future insertions slower.",
  },
  heap: {
    name: "Priority lift", topic: "Min-heap", color: "#a597ff", shape: "square", play: treeGame,
    goal: "Dispatch the smallest jobs first.",
    rule: "Extract the minimum at the root. When the last job moves up, swap it down with its smaller child until the parent is smallest again.",
    tip: "The root is always a minimum. Siblings need no particular order.",
  },
  bfs: {
    name: "Signal sweep", topic: "Breadth-first search", color: "#6bd5ff", shape: "disk", play: graphGame,
    goal: "Relay a signal one hop at a time.",
    rule: "Visit the front of the queue. Add each undiscovered neighbor in alphabetical order before visiting the next node. Follow the queue from left to right.",
    tip: "The first visit gives the shortest hop count in an unweighted graph.",
  },
  trie: {
    name: "Word paths", topic: "Prefix tree · Trie", color: "#ff93c1", shape: "square", play: treeGame,
    goal: "Build a dictionary from shared prefixes.",
    rule: "Follow the letters in the requested word from the root. Tap the last letter again to mark a complete word. Reuse shared prefixes.",
    tip: "A word can end in the middle of a path. A terminal marker distinguishes it from a prefix.",
  },
  union: {
    name: "Island links", topic: "Disjoint sets · Union-find", color: "#aade73", shape: "hex", play: graphGame,
    goal: "Join islands into connected groups.",
    rule: "Trace each island to its root. Choose the larger group's root first, then the other root to join them. Break size ties alphabetically.",
    tip: "Attaching smaller groups to larger ones keeps the paths to their roots short.",
  },
};

export function newRound(seed = 0) {
  return { seed, history: [], mistakes: 0, hints: 0, hint: false, error: null, stars: 0 };
}

export function boardState(engine, round, step = round.history.length) {
  return engine.view(step ? round.history[step - 1].state : engine.initial);
}

// Only legal moves enter the timeline. Watching it again never changes a score.
export function takeTurn(engine, round, key) {
  if (round.stars) return round;
  const state = round.history.at(-1)?.state ?? engine.initial;
  const result = engine.move(state, key);
  if (result.error) {
    return { ...round, mistakes: round.mistakes + 1, error: { key, message: result.error } };
  }
  const complete = engine.view(result.state).complete;
  const stars = complete ? 1 + Number(!round.mistakes) + Number(!round.hints) : 0;
  return { ...round, history: [...round.history, { ...result, key }], error: null, hint: false, stars };
}

export function showHint(round) {
  if (round.stars || round.hint) return round;
  return { ...round, hints: round.hints + 1, hint: true, error: null };
}

export function undoTurn(round) {
  if (round.stars || !round.history.length) return round;
  return { ...round, history: round.history.slice(0, -1), error: null, hint: false };
}
