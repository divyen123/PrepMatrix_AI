import { plural, shuffled } from "./liveRules.js";

// Deep dive: every probe costs air and swimming costs more. In the boss a probe
// tests a capacity, and the answer is where "fails" turns into "works".
const reach = level => level.rounds ? 12 : level.keys.length / 2;
export const probeTime = (level, from, to) => (level.rounds ? 2 : 1) + Math.ceil(Math.abs(from - to) / reach(level));
export const tripsFor = (weights, limit) => { let trips = 1, load = 0; for (const w of weights) { if (w > limit) return Infinity; if (load + w > limit) { trips++; load = 0; } load += w; } return trips; };
export const sizeOf = level => level.rounds ? level.span : level.keys.length;

// What is still possible for one target, or for the boundary in the boss.
export function windowFor(level, s, target) {
  const last = sizeOf(level) - 1;
  let low = 0, high = last;
  for (const i of s.open) {
    if (level.rounds) { if (works(level, s, i)) high = Math.min(high, i); else low = Math.max(low, i + 1); }
    else if (level.keys[i] < target) low = Math.max(low, i + 1);
    else high = Math.min(high, level.keys[i] === target ? i : i - 1);
  }
  return [low, high];
}
export const works = (level, s, i) => { const round = level.rounds[s.round]; return tripsFor(round.weights, round.low + i) <= round.trips; };
const left = (level, s) => level.targets.filter(target => !s.found.includes(target));
export const possible = (level, s, i) => level.rounds ? (([low, high]) => i >= low && i <= high)(windowFor(level, s)) : left(level, s).some(target => { const [low, high] = windowFor(level, s, target); return i >= low && i <= high; });

const probe = i => [{ type: "probe", i }];
const diver = (name, title, choose, levels) => ({ name, title, levels, decide(level, s) {
  if (s.going) return [];
  const i = choose(level, s);
  return i == null || s.open.includes(i) ? [] : probe(i);
} });
// Go for whichever target is nearest to being cornered.
const nextTarget = (level, s) => left(level, s).map(target => ({ target, range: windowFor(level, s, target) })).sort((a, b) => (a.range[1] - a.range[0]) - (b.range[1] - b.range[0]) || Math.abs(a.range[0] - s.at) - Math.abs(b.range[0] - s.at))[0];

const engine = {
  id: "search", title: "Deep dive", unit: "s", pace: .85, noun: "strategy",
  levels: [
    { title: "Shallow reef", autoPause: true, intro: "The chests are sorted. Open one, and its number tells you which way to go." },
    { title: "Trench", autoPause: true, intro: "Twice as many chests and barely enough air. Every opened chest helps with every target." },
    { title: "Smallest sub", boss: true, boards: [209469, 303480, 366154, 428828, 460165, 491502, 522839, 554176, 616850, 648187, 836209, 1055568], autoPause: true, intro: "Find the smallest sub that moves the cargo within the trip limit. Test a capacity to see whether it works." },
  ],
  help: [
    ["Tap a chest to swim there and open it. Farther chests take longer to reach.", "Numbers rise from left to right, so every open chest rules out part of the reef.", "Find all the targets before the air runs out."],
    ["Tap a chest to swim there and open it. Farther chests take longer to reach.", "Numbers rise from left to right, row by row.", "Opening a chest that can't hold any target wastes air."],
    ["Tap a capacity to test it. The crew loads the cargo in order, and starts a new trip when the next crate won't fit.", "If a capacity works, every larger one works too. If it fails, every smaller one fails.", "You're done when the smallest one that works sits right after one that fails."],
  ],
  deal(index, random) {
    if (index === 2) {
      const span = 32, rounds = Array.from({ length: 3 }, () => {
        const weights = Array.from({ length: 9 + random(3) }, () => 4 + random(16)), trips = 3 + random(2), low = Math.max(...weights);
        return { weights, trips, low, answer: 0 };
      });
      for (const round of rounds) {
        while (round.answer < span && tripsFor(round.weights, round.low + round.answer) > round.trips) round.answer++;
        if (round.answer < 6 || round.answer > span - 4) return null;
      }
      return supply({ index, rounds, span, targets: [] }, 3);
    }
    const n = [16, 32][index], keys = [];
    let key = 3 + random(9);
    // Uneven gaps, so estimating from the numbers helps without being exact.
    for (let i = 0; i < n; i++) { keys.push(key); key += 1 + random(i > n * .6 && index ? 14 : 6); }
    const targets = shuffled(keys, random).slice(0, [2, 4][index]);
    return supply({ index, keys, targets }, [4, 3][index]);
  },
  fair(level, rivals) {
    const get = key => rivals.find(rival => rival.key === key)?.result;
    return !rivals[0].result.missed && (level.index === 2 ? rivals[0].key === "halve" && get("up").missed + get("down").missed > 1 : get("linear").missed > 0 && !get("halve").missed);
  },
  start: level => ({ clock: 0, air: level.air, at: -1, going: null, open: [], found: [], round: 0, answers: [], wasted: 0, probes: 0 }),
  blocked: (level, s) => s.going || engine.done(level, s) ? "" : level.rounds ? "Choose a capacity to test." : "Choose a chest to open.",
  act(level, s, { i }) {
    if (s.going) return { error: "The diver is already on the way." };
    if (!Number.isInteger(i) || i < 0 || i >= sizeOf(level)) return { error: "There is nothing to open there." };
    if (s.open.includes(i)) return { error: "That one is already open." };
    const time = probeTime(level, Math.max(0, s.at), i), wasted = !possible(level, s, i);
    return { state: { ...s, going: { i, left: time, total: time, wasted } }, event: { type: "swim", i }, tone: wasted ? "warn" : "",
      message: (level.rounds ? "Testing capacity " + (level.rounds[s.round].low + i) : "Swimming to chest " + (i + 1)) + ", " + time + " s." + (wasted ? " You already knew the answer there." : "") };
  },
  tick(level, previous) {
    const s = { ...previous, going: previous.going && { ...previous.going }, open: previous.open.slice(), found: previous.found.slice(), answers: previous.answers.slice() }, events = [], notes = [];
    s.clock++;
    s.air--;
    let stop = false;
    if (s.going && !--s.going.left) {
      const { i, wasted } = s.going;
      s.open.push(i); s.at = i; s.going = null; s.probes++; s.wasted += Number(wasted); stop = true;
      if (level.rounds) {
        const round = level.rounds[s.round], ok = works(level, s, i), trips = tripsFor(round.weights, round.low + i);
        events.push({ type: "open", i, hit: ok });
        notes.push(["Capacity " + (round.low + i) + (ok ? " works in " : " fails. It needs ") + plural(trips, "trip") + ".", ok ? "good" : ""]);
        const [low, high] = windowFor(level, s);
        if (low === high && (works(level, s, high) && s.open.includes(high))) {
          s.answers.push(round.low + high);
          notes.push(["The smallest capacity that works is " + (round.low + high) + ".", "good"]);
          events.push({ type: "found", i: high });
          s.round++;
          if (s.round < level.rounds.length) { s.open = []; s.at = -1; }
        }
      } else {
        const key = level.keys[i], hit = level.targets.includes(key) && !s.found.includes(key);
        if (hit) s.found.push(key);
        events.push({ type: hit ? "found" : "open", i });
        notes.push(hit ? ["Found " + key + " in chest " + (i + 1) + ".", "good"] : [wasted ? "Chest " + (i + 1) + " holds " + key + ". No target could have been there." : "Chest " + (i + 1) + " holds " + key + ".", wasted ? "warn" : ""]);
      }
    }
    if (s.air <= 0 && !complete(level, s)) { notes.push(["Out of air. The dive is over.", "bad"]); events.push({ type: "miss" }); }
    return { state: s, events, notes, stop, focus: s.air === 5 && !complete(level, s) ? "air" : null };
  },
  done: (level, s) => complete(level, s) || s.air <= 0,
  result: (level, s) => ({ missed: level.rounds ? level.rounds.length - s.answers.length : level.targets.length - s.found.length, time: s.clock, probes: s.probes, wasted: s.wasted }),
  better: (a, b) => a.missed - b.missed || a.time - b.time,
  quiet: (level, s) => Boolean(s.going),
  bots: {
    halve: diver("Halve it", "Opens the middle of what is left", (level, s) => {
      if (!level.rounds) { const { range } = nextTarget(level, s); return Math.floor((range[0] + range[1]) / 2); }
      const [low, high] = windowFor(level, s);
      return low === high && s.open.includes(high) ? null : Math.floor((low + high) / 2);
    }),
    guess: diver("Estimate", "Guesses the spot from the numbers it has seen", (level, s) => {
      const { target, range: [low, high] } = nextTarget(level, s), known = s.open.slice().sort((a, b) => a - b), below = known.filter(i => i < low).at(-1), above = known.find(i => i > high);
      if (below == null || above == null) return Math.floor((low + high) / 2);
      return Math.max(low, Math.min(high, Math.round(below + (target - level.keys[below]) * (above - below) / (level.keys[above] - level.keys[below]))));
    }, [0, 1]),
    linear: diver("One by one", "Opens every chest from the left", (level, s) => level.keys.findIndex((_, i) => !s.open.includes(i)), [0, 1]),
    jump: diver("Jump ahead", "Skips four chests at a time, then steps back", (level, s) => {
      const { range: [low, high] } = nextTarget(level, s), above = s.open.some(i => i > high);
      return above ? low : Math.min(high, low + 3);
    }, [0, 1]),
    up: diver("Count up", "Tests every capacity from the smallest", (level, s) => windowFor(level, s)[0], [2]),
    down: diver("Count down", "Starts with the largest and works down", (level, s) => { const [low, high] = windowFor(level, s); return s.open.includes(high) ? Math.max(low, high - 1) : high; }, [2]),
    average: diver("Start at average", "Starts at the average load per trip and counts up", (level, s) => {
      const { weights, trips, low } = level.rounds[s.round], start = Math.max(0, Math.ceil(weights.reduce((a, b) => a + b, 0) / trips) - low), [from, to] = windowFor(level, s);
      return Math.max(from, Math.min(to, start));
    }, [2]),
  },
  gesture: (level, s, from, to) => to.startsWith("chest:") ? { action: { type: "probe", i: Number(to.slice(6)) } } : null,
  stats: (level, s) => [{ icon: "air", text: Math.max(0, s.air) + " s of air", bad: s.air <= 5 }, { icon: "target", text: level.rounds ? s.answers.length + " / " + level.rounds.length + " solved" : s.found.length + " / " + level.targets.length + " found" }],
  goals: (level, r, rewinds) => {
    const total = level.rounds ? level.rounds.length : level.targets.length, goal = level.best.result.time + (level.index ? 2 : 1), word = level.rounds ? "cargo list" : "target";
    return [[level.rounds ? "Solve at least 2 cargo lists" : "Find at least " + plural(Math.ceil(total / 2), word), Boolean(r) && total - r.missed >= Math.ceil(total / 2)], [level.rounds ? "Solve all 3 before the air runs out" : "Find every target before the air runs out", r?.missed === 0],
      ["Use " + goal + " s of air or less, no retries", Boolean(r) && !r.missed && r.time <= goal && !rewinds]];
  },
  summary: (level, r) => { const total = level.rounds ? level.rounds.length : level.targets.length; return [total - r.missed + " of " + total + (level.rounds ? " cargo lists solved" : " targets found"), plural(r.probes, "probe") + " in " + r.time + " s" + (r.wasted ? ", " + r.wasted + " wasted." : ".")]; },
  columns: ["Found", "Air used"],
  cells: (level, r) => { const total = level.rounds ? level.rounds.length : level.targets.length; return [total - r.missed + " / " + total, r.time + " s"]; },
  phrase: (level, s, { i }) => level.rounds ? "test capacity " + (level.rounds[s.round].low + i) : "open chest " + (i + 1),
  cost: (a, b) => b.missed > a.missed ? "That put " + plural(b.missed - a.missed, "more find") + " out of reach." : "That used " + (b.time - a.time) + " s more air.",
  lanes: (level, { acted }) => [{ name: "Diver", cells: acted.map(s => s.going ? { kind: s.going.wasted ? "bad" : "run", label: String(level.rounds ? level.rounds[s.round].low + s.going.i : s.going.i + 1), title: (level.rounds ? "Capacity " + (level.rounds[s.round].low + s.going.i) : "Chest " + (s.going.i + 1)), group: s.probes } : { kind: "idle", label: "" }) }],
  marks: level => [{ at: level.air, label: "Air", title: "Air runs out", state: "" }],
  markName: "Limit",
  panel(level, s) {
    const sections = [], ended = engine.done(level, s);
    if (level.rounds) {
      const round = level.rounds[Math.min(s.round, level.rounds.length - 1)];
      sections.push({ title: "Cargo list " + Math.min(s.round + 1, 3) + " of 3", note: "At most " + plural(round.trips, "trip"), steps: round.weights.map(String), rows: s.open.slice().sort((a, b) => a - b).map(i => ({ key: i, tone: works(level, { ...s, round: Math.min(s.round, 2) }, i) ? "cool" : "hot", cells: ["Capacity " + (round.low + i), works(level, { ...s, round: Math.min(s.round, 2) }, i) ? "works" : "fails"] })) });
    } else sections.push({ title: "Targets", note: left(level, s).length + " left", rows: level.targets.map(target => {
      const found = s.found.includes(target), [low, high] = windowFor(level, s, target);
      return { key: target, tone: found ? "lost" : "cool", cells: [String(target), found ? "found" : low === high ? "must be in chest " + (low + 1) : "in chests " + (low + 1) + " to " + (high + 1)] };
    }) });
    sections.push({ title: level.rounds ? "Test a capacity" : "Open a chest", note: s.going ? "On the way" : "Seconds to reach it shown below", grid: Array.from({ length: sizeOf(level) }, (_, i) => ({
      label: String(level.rounds ? level.rounds[Math.min(s.round, 2)].low + i : i + 1), sub: s.open.includes(i) ? (level.rounds ? (works(level, { ...s, round: Math.min(s.round, 2) }, i) ? "works" : "fails") : String(level.keys[i])) : probeTime(level, Math.max(0, s.at), i) + " s",
      disabled: ended || Boolean(s.going) || s.open.includes(i), open: s.open.includes(i), dim: !ended && !possible(level, s, i), action: { type: "probe", i } })) });
    return sections;
  },
  hover: () => "",
  prompt: () => "",
};
function complete(level, s) { return level.rounds ? s.answers.length === level.rounds.length : s.found.length === level.targets.length; }
// Give the dive just a little more air than the best strategy needs.
function supply(level, spare) {
  const times = Object.values(engine.bots).filter(bot => !bot.levels || bot.levels.includes(level.index)).map(bot => {
    const open = { ...level, air: 400 };
    let s = engine.start(open);
    while (!engine.done(open, s)) { for (const action of bot.decide(open, s)) s = engine.act(open, s, action).state; s = engine.tick(open, s).state; }
    return s.clock;
  });
  return { ...level, air: Math.min(...times) + spare };
}
export default engine;
