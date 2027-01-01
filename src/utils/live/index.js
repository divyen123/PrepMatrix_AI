import cpu from "./cpu.js";
import linked from "./linked.js";
import lru from "./lru.js";
import networks from "./networks.js";
import queue from "./queue.js";
import search from "./search.js";
import sorting from "./sorting.js";
import stack from "./stack.js";
import { makeLevel } from "./liveRules.js";

const engines = { stack: [stack, stack, stack], queue: [queue, queue, queue], linked: [linked, linked, lru], sorting: [sorting, sorting, sorting],
  networks: [networks, networks, networks], search: [search, search, search], cpu: [cpu, cpu, cpu] };
export const engineFor = (id, index) => engines[id][index];
export const liveLevels = id => engines[id].map((engine, i) => engine.levels[i]);
const dealt = new Map();
// Dealing plays every strategy, so keep the last few levels.
export function levelFor(id, index, seed) {
  const key = id + index + "." + seed;
  if (!dealt.has(key)) { if (dealt.size > 24) dealt.clear(); dealt.set(key, makeLevel(engineFor(id, index), index, seed)); }
  return dealt.get(key);
}
