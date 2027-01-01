import { plural } from "./liveRules.js";

// Gate rush: the carousel is a ring buffer. Bags join at the rear and only the
// front bag can leave, so one slow bag can hold up everything behind it.
export const kinds = ["Cabin bag", "Suitcase", "Oversize"];
const copy = s => ({ ...s, rings: s.rings.map(ring => ({ ...ring, slots: ring.slots.slice() })), counters: s.counters.map(c => ({ ...c })), bags: s.bags.map(bag => ({ ...bag })) });
export const frontOf = (s, lane) => { const ring = s.rings[lane]; return ring.count ? s.bags[ring.slots[ring.front] - 1] : null; };
const laneNames = level => level.rings.length > 1 ? ["Priority", "Standard"] : ["Carousel"];
const patience = (level, lane) => level.patience?.[lane];
const B = id => "B" + id;

// Work out which idle counter should take a lane's front bag, if any should.
const pickers = {
  any: (level, s) => s.counters.findIndex(c => !c.bag),
  soonest(level, s, bag, used) {
    const ends = s.counters.map((c, i) => (used.has(i) ? 99 : c.bag ? c.left : 0) + level.speed[i][bag.kind]);
    const best = Math.min(...ends), i = ends.findIndex((end, k) => end === best && !s.counters[k].bag && !used.has(k));
    return i;
  },
  fastest(level, s, bag) {
    const best = Math.min(...level.speed.map(row => row[bag.kind]));
    return s.counters.findIndex((c, i) => !c.bag && level.speed[i][bag.kind] === best);
  },
};
function server(name, title, pick, lanes, levels) {
  return { name, title, levels, decide(level, s) {
    const actions = [];
    let now = s;
    for (let guard = 0; guard < 6; guard++) {
      const order = lanes(level, now).filter(lane => frontOf(now, lane));
      let action = null;
      for (const lane of order) {
        const counter = pickers[pick](level, now, frontOf(now, lane), new Set());
        if (counter >= 0 && !now.counters[counter].bag) { action = { type: "serve", lane, counter }; break; }
      }
      if (!action) break;
      actions.push(action);
      now = engine.act(level, now, action).state;
    }
    return actions;
  } };
}
const oldest = (level, s) => s.rings.map((_, lane) => lane).sort((a, b) => (frontOf(s, a)?.at ?? 99) - (frontOf(s, b)?.at ?? 99));
const aging = (level, s) => { const bag = s.rings[1] && frontOf(s, 1); return bag && s.clock - bag.at >= patience(level, 1) - 5 ? [1, 0] : [0, 1]; };
const turns = (level, s) => s.rings.length > 1 && s.lastLane === 0 ? [1, 0] : [0, 1];

const engine = {
  id: "queue", title: "Gate rush", unit: "s", pace: 1, noun: "strategy",
  levels: [
    { title: "First flight", autoPause: true, intro: "Bags are coming. Send the front bag to a counter, then start the clock." },
    { title: "Holiday rush", autoPause: false, intro: "Three counters and a long wave of bags. Keep slots free on the carousel." },
    { title: "Priority boarding", boss: true, boards: [5286063, 12117529, 18165570, 27566670, 54767186, 56302699, 56772754, 61003249, 72096547, 78489295, 85132739, 85916164], autoPause: false, intro: "Two carousels now. Priority passengers leave sooner, but everyone has a limit." },
  ],
  help: [0, 1, 2].map(i => [
    i === 2 ? "Drag the front bag of either carousel to a free counter, or tap the bag and then the counter." : "Drag the front bag to a free counter, or tap the bag and then the counter.",
    "Only the front bag can leave. New bags join at the rear, and the slots are reused in a circle.",
    i === 2 ? "Priority passengers give up after 9 seconds and standard passengers after 17." : "Counters are quick with some bags and slow with others. If every slot is full, the next bag falls on the floor.",
  ]),
  deal(index, random) {
    const speed = [[[2, 4, 6], [3, 3, 9]], [[2, 4, 8], [4, 3, 7], [5, 6, 4]], [[2, 4, 7], [4, 3, 6], [5, 5, 4]]][index];
    const sizes = [[5], [7], [5, 8]][index], count = [14, 22, 24][index], bags = [];
    let at = 0;
    for (let i = 0; i < count; i++) {
      if (i > 1) at += [random(3) + Number(i % 3 === 0), random(3) + Number(i % 8 === 0), random(3)][index];
      const kind = index ? [0, 0, 1, 1, 2][random(5)] : [0, 0, 1][random(3)];
      bags.push({ id: i + 1, kind, at, lane: index === 2 && random(10) > 3 ? 1 : 0 });
    }
    return { speed, rings: sizes, bags, patience: index === 2 ? [9, 17] : null };
  },
  fair(level, rivals) {
    const get = key => rivals.find(rival => rival.key === key)?.result;
    if (rivals[0].result.faults) return false;
    if (level.index === 2) return rivals[0].key === "aging" && get("priority").faults > 0 && get("arrival").faults > 0 && get("turns").faults > 0;
    return (get("any").faults > 0 || get("fastest").faults > 0) && get("any").wait > rivals[0].result.wait + 2 && (!level.index || get("any").faults > 0);
  },
  start(level) {
    const s = { clock: 0, rings: level.rings.map(size => ({ slots: Array(size).fill(0), front: 0, count: 0 })), counters: level.speed.map(() => ({ bag: 0, left: 0, total: 0 })),
      bags: level.bags.map(bag => ({ ...bag, served: null, done: null, lost: "" })), spills: 0, gone: 0, lastLane: 1 };
    for (const bag of s.bags) if (!bag.at) join(s, bag);
    return s;
  },
  act(level, s, { lane, counter }) {
    const bag = s.rings[lane] && frontOf(s, lane);
    if (!bag) return { error: "There is no bag at the front." };
    if (!s.counters[counter]) return { error: "That counter does not exist." };
    if (s.counters[counter].bag) return { error: "Counter " + (counter + 1) + " is busy for " + s.counters[counter].left + " more s." };
    const next = copy(s), ring = next.rings[lane], time = level.speed[counter][bag.kind];
    ring.slots[ring.front] = 0;
    ring.front = (ring.front + 1) % ring.slots.length;
    ring.count--;
    next.counters[counter] = { bag: bag.id, left: time, total: time };
    next.bags[bag.id - 1].served = s.clock;
    next.lastLane = lane;
    return { state: next, event: { type: "serve", bag: bag.id, counter }, message: B(bag.id) + " goes to counter " + (counter + 1) + " for " + time + " s." };
  },
  tick(level, previous) {
    const s = copy(previous), events = [], notes = [];
    s.clock++;
    let stop = false;
    s.counters.forEach((c, i) => {
      if (!c.bag) return;
      c.left--;
      if (!c.left) { s.bags[c.bag - 1].done = s.clock; events.push({ type: "done", bag: c.bag, counter: i }); s.counters[i] = { bag: 0, left: 0, total: 0 }; }
    });
    s.rings.forEach((ring, lane) => {
      const limit = patience(level, lane);
      for (let bag = frontOf(s, lane); limit && bag && s.clock - bag.at > limit; bag = frontOf(s, lane)) {
        bag.lost = "left"; s.gone++;
        ring.slots[ring.front] = 0; ring.front = (ring.front + 1) % ring.slots.length; ring.count--;
        events.push({ type: "gone", bag: bag.id, lane });
        notes.push([(lane ? "A standard" : "A priority") + " passenger waited " + limit + " s and left.", "bad"]);
      }
    });
    for (const bag of s.bags) if (bag.at === s.clock && !bag.lost) {
      if (join(s, bag)) events.push({ type: "join", bag: bag.id });
      else { bag.lost = "spill"; s.spills++; events.push({ type: "spill", bag: bag.id }); notes.push([B(bag.id) + " fell on the floor. Every slot was full.", "bad"]); }
    }
    if (s.counters.some(c => !c.bag) && s.rings.some(ring => ring.count)) stop = true;
    const tight = s.rings.findIndex(ring => ring.slots.length - ring.count <= 1), coming = s.bags.find(bag => bag.at > s.clock && bag.at <= s.clock + 2 && bag.lane === tight);
    if (tight >= 0 && coming) notes.push(["Only " + plural(s.rings[tight].slots.length - s.rings[tight].count, "slot") + " left" + (level.rings.length > 1 ? " on " + laneNames(level)[tight].toLowerCase() : "") + ".", "warn"]);
    const fading = s.rings.findIndex((_, lane) => patience(level, lane) && frontOf(s, lane) && patience(level, lane) - (s.clock - frontOf(s, lane).at) <= 2);
    return { state: s, events, notes, stop, focus: fading >= 0 ? "bag:" + frontOf(s, fading).id : tight >= 0 && coming ? "ring:" + tight : null };
  },
  // Hold the clock when every bag has arrived and no counter is working.
  blocked: (level, s) => !engine.done(level, s) && s.bags.every(bag => bag.at <= s.clock) && !s.counters.some(c => c.bag) ? "Every bag has arrived. Send the front one to a counter." : "",
  done: (level, s) => s.bags.every(bag => bag.done != null || bag.lost),
  result: (level, s) => ({ spills: s.spills, gone: s.gone, faults: s.spills + s.gone, wait: s.bags.reduce((sum, bag) => sum + (bag.at > s.clock || bag.lost ? 0 : (bag.served ?? s.clock) - bag.at), 0) }),
  better: (a, b) => a.faults - b.faults || a.wait - b.wait,
  quiet: (level, s) => !(s.counters.some(c => !c.bag) && s.rings.some(ring => ring.count)),
  bots: {
    soonest: server("Soonest finish", "Waits for a better counter when that finishes sooner", "soonest", oldest, [0, 1]),
    any: server("First free", "Sends the front bag to the first free counter", "any", oldest, [0, 1]),
    fastest: server("Best match", "Always waits for the quickest counter", "fastest", oldest, [0, 1]),
    aging: server("Aging", "Priority first, until a standard passenger has waited 12 s", "soonest", aging, [2]),
    priority: server("Priority only", "Always serves priority first", "soonest", () => [0, 1], [2]),
    turns: server("Take turns", "Alternates between the two carousels", "soonest", turns, [2]),
    arrival: server("Arrival order", "Serves whoever came first", "soonest", oldest, [2]),
  },
  gesture(level, s, from, to) {
    const [kind, id] = to.split(":"), held = from?.startsWith("bag:") ? s.bags[Number(from.slice(4)) - 1] : null;
    if (kind === "counter") return held ? { action: { type: "serve", lane: held.lane, counter: Number(id) } } : s.rings.length === 1 && frontOf(s, 0) ? { action: { type: "serve", lane: 0, counter: Number(id) } } : { error: "Choose a front bag first." };
    if (kind !== "bag") return null;
    const bag = s.bags[Number(id) - 1];
    return frontOf(s, bag.lane)?.id === bag.id ? { select: to } : bag.served == null && !bag.lost ? { error: "Only the front bag can leave the carousel." } : null;
  },
  valid: (level, s, id) => id.startsWith("bag:") && s.rings.some((_, lane) => "bag:" + frontOf(s, lane)?.id === id),
  stats: (level, s) => [{ icon: "bag", text: s.bags.filter(bag => bag.served != null).length + " / " + s.bags.length + " served", bad: s.spills + s.gone > 0 },
    s.spills + s.gone ? { icon: "alert", text: level.patience ? s.gone + s.spills + " lost" : plural(s.spills, "spill"), bad: true } : { icon: "wait", text: engine.result(level, s).wait + " s waited" }],
  goals: (level, r, rewinds) => {
    const total = level.bags.length, some = Math.ceil(total * .75), goal = Math.ceil(level.best.result.wait * 1.1);
    return [["Serve at least " + some + (level.patience ? " passengers" : " bags"), Boolean(r) && total - r.faults >= some], [level.patience ? "Lose nobody from either carousel" : "Serve every bag with no spills", r?.faults === 0],
      ["Wait " + goal + " s or less, no retries", Boolean(r) && !r.faults && r.wait <= goal && !rewinds]];
  },
  summary: (level, r) => [level.bags.length - r.faults + " of " + level.bags.length + (level.patience ? " passengers" : " bags") + " served", r.wait + " s of waiting in total."],
  columns: ["Served", "Waiting"],
  cells: (level, r) => [level.bags.length - r.faults + " / " + level.bags.length, r.wait + " s"],
  phrase: (level, s, { lane, counter }) => "send the front " + (level.rings.length > 1 ? laneNames(level)[lane].toLowerCase() + " " : "") + "bag to counter " + (counter + 1),
  cost: (a, b) => b.faults > a.faults ? "That cost " + plural(b.faults - a.faults, level2(a) ? "passenger" : "bag") + "." : "That added " + (b.wait - a.wait) + " s of waiting.",
  lanes: (level, { acted }) => level.speed.map((_, i) => ({ name: "Counter " + (i + 1), cells: acted.map(s => {
    const id = s.counters[i].bag, bag = id && s.bags[id - 1];
    return id ? { kind: level.rings.length > 1 && bag.lane === 0 ? "good" : "run", label: B(id), title: B(id) + " " + kinds[bag.kind] } : { kind: "idle", label: "", title: "Free" };
  }) })),
  marks: (level, s) => s.bags.filter(bag => bag.lost).map(bag => ({ at: bag.lost === "left" ? bag.at + patience(level, bag.lane) + 1 : bag.at, label: B(bag.id), title: B(bag.id) + (bag.lost === "left" ? " gave up" : " fell"), state: "bad" })),
  markName: "Lost",
  panel(level, s, selected) {
    const names = laneNames(level), next = s.bags.filter(bag => bag.at > s.clock).slice(0, 4);
    return [
      { title: "Front of the line", note: s.rings.map(ring => ring.count + " / " + ring.slots.length).join(" and ") + " slots used", rows: s.rings.map((ring, lane) => {
        const bag = frontOf(s, lane), limit = patience(level, lane), left = bag && limit && limit - (s.clock - bag.at);
        return { key: lane, id: bag ? "bag:" + bag.id : "", selected: bag && selected === "bag:" + bag.id, tone: left && left <= 3 ? "hot" : ring.count >= ring.slots.length - 1 ? "warm" : "cool",
          cells: [...(names.length > 1 ? [names[lane]] : []), bag ? B(bag.id) + " " + kinds[bag.kind] : "Empty", ...(bag ? [limit ? "leaves in " + left + " s" : "waited " + (s.clock - bag.at) + " s"] : [""])],
          actions: bag ? s.counters.map((c, i) => ({ label: String(i + 1), disabled: Boolean(c.bag), action: { type: "serve", lane, counter: i }, aria: "Send to counter " + (i + 1) + ", " + level.speed[i][bag.kind] + " seconds" })) : [] };
      }) },
      { title: "Counter speed", note: "Seconds per bag", head: ["", ...kinds.map(kind => kind.split(" ")[0])], rows: level.speed.map((row, i) => ({ key: i, cells: ["Counter " + (i + 1) + (s.counters[i].bag ? " · " + s.counters[i].left + " s" : ""), ...row] })) },
      { title: "Coming next", note: s.bags.filter(bag => bag.at > s.clock).length + " bags", empty: "No more bags.", rows: next.map(bag => ({ key: bag.id, cells: [B(bag.id), kinds[bag.kind], ...(names.length > 1 ? [names[bag.lane]] : []), "in " + (bag.at - s.clock) + " s"] })) },
    ];
  },
  hover: (level, s, from, to) => {
    const action = to?.startsWith("counter:") && engine.gesture(level, s, from, to)?.action;
    if (!action) return "";
    const c = s.counters[action.counter];
    return c.bag ? "Counter " + (action.counter + 1) + " is busy for " + c.left + " more s." : "Counter " + (action.counter + 1) + " needs " + level.speed[action.counter][frontOf(s, action.lane).kind] + " s for this bag.";
  },
  prompt: selected => "Now choose a counter for " + B(selected.slice(4)) + ".",
};
const level2 = result => result.gone > 0;
function join(s, bag) {
  const ring = s.rings[bag.lane];
  if (ring.count >= ring.slots.length) return false;
  ring.slots[(ring.front + ring.count) % ring.slots.length] = bag.id;
  ring.count++;
  return true;
}
export default engine;
