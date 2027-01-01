import { shuffled } from "./liveRules.js";

// Grand prix: every algorithm pays one unit per comparison, copy or count. A
// race is decided by the work each method really does on that shipment.
export const SPEED = 9;
const PIT = 1;
export const methods = {
  insertion: { name: "Insertion", about: "Quick when items are almost in place", stable: true },
  merge: { name: "Merge", about: "Steady on anything, copies every item", stable: true },
  quick: { name: "Quick, first pivot", about: "Splits on the first item of each pile", stable: false },
  median: { name: "Quick, median of 3", about: "Picks a middling pivot for each pile", stable: false },
  heap: { name: "Heap", about: "Steady and in place", stable: false },
  counting: { name: "Counting", about: "No comparisons, but checks every possible value", stable: true },
};
const memo = new Map();

// Frames hold the arrangement after each piece of work, and the pile in play.
export function trace(keys, from, method) {
  const id = keys.join() + "|" + from.join() + "|" + method;
  if (memo.has(id)) return memo.get(id);
  const a = from.slice(), frames = [{ work: 0, order: a.slice(), span: null, pivot: null }], n = a.length, k = i => keys[a[i]];
  let work = 0;
  const show = (span = null, pivot = null) => frames.push({ work, order: a.slice(), span, pivot });
  const swap = (i, j) => { if (i !== j) { [a[i], a[j]] = [a[j], a[i]]; work += 1; } };
  if (method === "insertion") for (let i = 1; i < n; i++) {
    const item = a[i];
    let j = i;
    while (j > 0) { work++; if (keys[a[j - 1]] <= keys[item]) break; a[j] = a[j - 1]; work++; j--; }
    a[j] = item;
    show([0, i], j);
  } else if (method === "merge") {
    const sort = (lo, hi) => {
      if (hi - lo < 2) return;
      const mid = (lo + hi) >> 1;
      sort(lo, mid); sort(mid, hi);
      const left = a.slice(lo, mid), right = a.slice(mid, hi);
      for (let i = lo, l = 0, r = 0; i < hi; i++) {
        if (l < left.length && r < right.length) work++;
        a[i] = r >= right.length || (l < left.length && keys[left[l]] <= keys[right[r]]) ? left[l++] : right[r++];
        work++;
      }
      show([lo, hi - 1]);
    };
    sort(0, n);
  } else if (method === "quick" || method === "median") {
    const sort = (lo, hi) => {
      if (hi <= lo) return;
      if (method === "median" && hi - lo > 1) {
        const mid = (lo + hi) >> 1, [, pick] = [lo, mid, hi].sort((x, y) => k(x) - k(y) || x - y);
        work += 3;
        swap(lo, pick);
      }
      const pivot = a[lo];
      let wall = lo;
      for (let i = lo + 1; i <= hi; i++) { work++; if (k(i) < keys[pivot]) swap(++wall, i); }
      swap(lo, wall);
      show([lo, hi], wall);
      sort(lo, wall - 1); sort(wall + 1, hi);
    };
    sort(0, n - 1);
  } else if (method === "heap") {
    const sift = (i, size) => {
      for (;;) {
        let child = 2 * i + 1;
        if (child >= size) return;
        if (child + 1 < size) { work++; if (k(child + 1) > k(child)) child++; }
        work++;
        if (k(child) <= k(i)) return;
        swap(i, child);
        i = child;
      }
    };
    for (let i = (n >> 1) - 1; i >= 0; i--) { sift(i, n); show([i, n - 1]); }
    for (let end = n - 1; end > 0; end--) { swap(0, end); sift(0, end); show([0, end - 1], end); }
  } else {
    const low = Math.min(...keys), high = Math.max(...keys);
    work += n; show([0, n - 1]);
    work += high - low + 1; show([0, n - 1]);
    a.sort((x, y) => keys[x] - keys[y] || from.indexOf(x) - from.indexOf(y));
    work += n; show();
  }
  const result = { frames, total: Math.max(1, work) };
  if (memo.size > 4000) memo.clear();
  memo.set(id, result);
  return result;
}
export const frameAt = (run, work) => { let i = run.frames.length - 1; while (i && run.frames[i].work > work) i--; return run.frames[i]; };
export const isStable = (keys, order) => order.every((id, i) => !i || keys[order[i - 1]] !== keys[id] || order[i - 1] < id);
const lap = (keys, from, method) => Math.ceil(trace(keys, from, method).total / SPEED);
const sorted = (keys, from, method) => trace(keys, from, method).frames.at(-1).order;
const natural = load => load.keys.map((_, i) => i);
export const orderNow = (level, s) => s.method ? frameAt(trace(level.loads[s.heat].keys, s.from, s.method), s.work).order : s.from;
export const rivalFrame = (level, s) => { const load = level.loads[s.heat]; return frameAt(trace(load.keys, natural(load), load.rival), s.lap * SPEED); };

// Shapes are never named on the board. Reading them from the bars is the game.
const shapes = {
  nearly(random, n) { const keys = spread(random, n).sort((a, b) => a - b); for (let i = 0; i < 2; i++) { const at = random(n - 2); [keys[at], keys[at + 1]] = [keys[at + 1], keys[at]]; } return keys; },
  reversed: (random, n) => spread(random, n).sort((a, b) => b - a),
  random: (random, n) => spread(random, n),
  few: (random, n) => Array.from({ length: n }, () => 20 + random(5)),
  pairs(random, n) { const half = spread(random, Math.ceil(n / 2)); return shuffled([...half, ...half], random).slice(0, n); },
  nearlyPairs(random, n) { const half = spread(random, Math.ceil(n / 2)).sort((a, b) => a - b), keys = half.flatMap(key => [key, key]).slice(0, n); const at = random(n - 3); [keys[at], keys[at + 2]] = [keys[at + 2], keys[at]]; return keys; },
};
function spread(random, n) { return shuffled(Array.from({ length: 90 }, (_, i) => i + 10), random).slice(0, n); }

const always = key => ({ name: methods[key].name, title: methods[key].name + " sort every time", decide: (level, s) => s.method ? [] : [{ type: "pick", method: key }] });
const usable = (level, load, from, key) => !level.stable || isStable(load.keys, sorted(load.keys, from, key));

const engine = {
  id: "sorting", title: "Grand prix", unit: "s", pace: .62, noun: "strategy",
  levels: [
    { title: "Qualifying", autoPause: true, intro: "Look at the first shipment and choose the algorithm that suits it." },
    { title: "Grand prix", autoPause: true, intro: "Six shipments against a faster rival. Only the best choice keeps up." },
    { title: "Keep the order", boss: true, boards: [2559744, 10519342, 12994965, 18729636, 19732420, 21737988, 29415553, 30481011, 31985187, 36309693, 40728210, 41605646], autoPause: true, stable: true, intro: "Some items are equal here. They must leave in the order they came in." },
  ],
  help: [0, 1, 2].map(i => [
    "Choose an algorithm for each shipment. Both lanes do " + SPEED + " comparisons or moves a second.",
    "You can switch in the middle of a race. It costs 1 second and carries on from the current order.",
    i === 2 ? "Items with the same height and number are equal. If they swap places, the shipment is rejected." : "Finish level with the rival or ahead of it to win the shipment.",
  ]),
  deal(index, random) {
    const plans = [["nearly", "random", "few", "reversed"], ["random", "nearly", "reversed", "few", "random", "nearly"], ["pairs", "nearlyPairs", "few", "pairs", "nearlyPairs"]];
    const order = shuffled(plans[index], random), loads = [];
    for (const shape of order) {
      const n = 12 + random(5), keys = shapes[shape](random, n), from = keys.map((_, i) => i);
      const legal = Object.keys(methods).filter(key => usable({ stable: index === 2 }, { keys }, from, key));
      const times = [...new Set(legal.map(key => lap(keys, from, key)))].sort((a, b) => a - b), best = times[0];
      if (times.length < 2) return null;
      const target = index ? times[Math.min(1, times.length - 1)] : times[Math.min(2, times.length - 1)];
      // The rival beats careless picks and loses to a good one.
      const rival = Object.keys(methods).filter(key => lap(keys, from, key) === target && (index < 2 || legal.includes(key)))[0];
      if (!rival || target - best < 1) return null;
      loads.push({ keys, rival, par: target });
    }
    return { loads };
  },
  fair: (level, rivals) => rivals[0].key === "matched" && !rivals[0].result.lost && rivals.slice(1).every(rival => rival.result.lost >= (level.index ? 2 : 1))
    && (!level.stable || rivals.some(rival => rival.result.rejected)),
  start: level => ({ clock: 0, heat: 0, method: "", from: natural(level.loads[0]), work: 0, pit: 0, lap: 0, races: [] }),
  blocked: (level, s) => s.heat < level.loads.length && !s.method ? "Choose an algorithm for this shipment." : "",
  act(level, s, { method }) {
    if (!methods[method]) return { error: "Choose one of the algorithms." };
    if (s.method === method) return { error: methods[method].name + " is already running." };
    const switching = Boolean(s.method);
    return { state: { ...s, from: orderNow(level, s), method, work: 0, pit: s.lap ? PIT : 0 }, event: { type: "pick", method },
      message: switching && s.lap ? "Switching to " + methods[method].name.toLowerCase() + ". The stop takes 1 s." : methods[method].name + " sort is ready." };
  },
  tick(level, previous) {
    const s = { ...previous, races: previous.races.slice() }, events = [], notes = [], load = level.loads[s.heat];
    s.clock++;
    if (!s.method) return { state: s, events, notes, stop: true };
    s.lap++;
    if (s.pit) s.pit--; else s.work += SPEED;
    const run = trace(load.keys, s.from, s.method), was = frameAt(run, s.work - SPEED), now = frameAt(run, s.work);
    if (s.lap === load.par) { events.push({ type: "rival" }); if (s.work < run.total) notes.push(["The rival has finished this shipment.", "warn"]); }
    if (now !== was && now.pivot != null && now.span && /quick|median/.test(s.method)) {
      const [lo, hi] = now.span, big = Math.max(now.pivot - lo, hi - now.pivot);
      events.push({ type: "split", span: now.span, pivot: now.pivot });
      if (hi - lo >= 5 && big >= hi - lo - 1) notes.push(["Bad pivot. It left one pile of " + big + " items.", "warn"]);
    }
    if (s.work < run.total) return { state: s, events, notes, stop: false };
    const order = run.frames.at(-1).order, steady = !level.stable || isStable(load.keys, order), won = steady && s.lap <= load.par;
    s.races.push({ won, steady, time: s.lap, par: load.par, method: s.method });
    events.push({ type: won ? "win" : "lose", heat: s.heat });
    notes.push(won ? ["You won shipment " + (s.heat + 1) + (s.lap === load.par ? ", level with the rival." : " by " + (load.par - s.lap) + " s."), "good"] :
      steady ? ["The rival won shipment " + (s.heat + 1) + " by " + (s.lap - load.par) + " s.", "bad"] : ["Shipment " + (s.heat + 1) + " was rejected. Equal items changed places.", "bad"]);
    s.heat++;
    s.lap = s.work = s.pit = 0;
    s.method = "";
    s.from = s.heat < level.loads.length ? natural(level.loads[s.heat]) : order;
    return { state: s, events, notes, stop: true };
  },
  done: (level, s) => s.heat >= level.loads.length,
  result: (level, s) => ({ lost: s.races.filter(race => !race.won).length, rejected: s.races.filter(race => !race.steady).length, time: s.clock }),
  better: (a, b) => a.lost - b.lost || a.time - b.time,
  bots: {
    matched: { name: "Matched", title: "Picks the quickest algorithm for each shipment", decide(level, s) {
      const load = level.loads[s.heat], from = orderNow(level, s), stay = s.method && isOk(level, load, s) ? Math.ceil((trace(load.keys, s.from, s.method).total - s.work) / SPEED) + s.pit : Infinity;
      const options = Object.keys(methods).filter(key => usable(level, load, from, key)).map(key => ({ key, time: lap(load.keys, from, key) + (s.lap ? PIT : 0) })).sort((a, b) => a.time - b.time);
      return options[0] && options[0].time < stay && options[0].key !== s.method ? [{ type: "pick", method: options[0].key }] : [];
    } },
    ...Object.fromEntries(Object.keys(methods).map(key => [key, always(key)])),
  },
  gesture: (level, s, from, to) => to.startsWith("method:") ? { action: { type: "pick", method: to.slice(7) } } : null,
  stats: (level, s) => {
    const won = s.races.filter(race => race.won).length;
    return [{ icon: "flag", text: won + " / " + level.loads.length + " won", bad: s.races.length > won }, { icon: "wait", text: s.heat < level.loads.length ? "Shipment " + (s.heat + 1) + " of " + level.loads.length : s.clock + " s" }];
  },
  goals: (level, r, rewinds) => {
    const total = level.loads.length, some = Math.ceil(total / 2), goal = level.best.result.time + 2;
    return [["Win at least " + some + " shipments", Boolean(r) && total - r.lost >= some], ["Win all " + total + " shipments", r?.lost === 0], ["Race for " + goal + " s or less, no retries", Boolean(r) && !r.lost && r.time <= goal && !rewinds]];
  },
  summary: (level, r) => [level.loads.length - r.lost + " of " + level.loads.length + " shipments won", "Your lane raced for " + r.time + " s in total." + (r.rejected ? " " + r.rejected + (r.rejected === 1 ? " was" : " were") + " rejected for mixing up equal items." : "")],
  columns: ["Won", "Time"],
  cells: (level, r) => [level.loads.length - r.lost + " / " + level.loads.length, r.time + " s"],
  phrase: (level, s, { method }) => "choose " + methods[method].name.toLowerCase() + " for shipment " + (s.heat + 1),
  cost: (a, b) => b.lost > a.lost ? "That lost the shipment." : "That added " + (b.time - a.time) + " s.",
  lanes(level, { acted }) {
    return [{ name: "Lane", cells: acted.map(s => s.method ? { kind: s.pit ? "switch" : "run", label: methods[s.method].name.split(",")[0], title: methods[s.method].name + " on shipment " + (s.heat + 1), group: s.heat + s.method } : { kind: "idle", label: "" }) }];
  },
  marks: (level, s) => { let at = 0; return s.races.map((race, i) => ({ at: at += race.time, label: String(i + 1), title: "Shipment " + (i + 1) + (race.won ? " won" : " lost"), state: race.won ? "good" : "bad" })); },
  markName: "Shipment",
  panel(level, s) {
    if (s.heat >= level.loads.length) return [];
    return [
      { title: s.method ? "Switch algorithm" : "Choose an algorithm", note: s.method && s.lap ? "Costs 1 s" : "Shipment " + (s.heat + 1), cards: Object.entries(methods).map(([key, item]) => ({ label: item.name, text: item.about, pressed: s.method === key, action: { type: "pick", method: key } })) },
      { title: "Results", note: s.races.length + " of " + level.loads.length, empty: "No races finished yet.", rows: s.races.map((race, i) => ({ key: i, tone: race.won ? "cool" : "hot", cells: [String(i + 1), methods[race.method].name, race.time + " s", race.won ? "won" : race.steady ? "rival " + race.par + " s" : "rejected"] })) },
    ];
  },
  hover: () => "",
  prompt: () => "",
};
const isOk = (level, load, s) => usable(level, load, s.from, s.method);
export default engine;
