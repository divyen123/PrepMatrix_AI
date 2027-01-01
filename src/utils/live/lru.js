import { carName, chain, copyTrain, rollLoose, writePointer } from "./linked.js";

// Boss: an LRU cache on the same track. The player writes one routine for a hit
// and one for a miss. Every step writes one pointer while requests keep coming.
export const ROOM = 4;
const FETCH = 3;
export const hitSteps = { "": "Nothing", hold: "Hold the record", bypass: "Link the car before it to the car after it", point: "Point the record at the front car", front: "Point the engine at the record" };
export const missSteps = { "": "Nothing", back: "Drop the last car if full", first: "Drop the front car if full", point: hitSteps.point, front: hitSteps.front };
const blank = { hit: ["", "", "", ""], miss: ["", "", ""] };
const before = (s, id) => s.cars.find(car => car.at === "line" && car.next === id)?.id;
const link = (from, to) => ({ type: "link", from, to });
const routines = {
  lru: { hit: ["hold", "bypass", "point", "front"], miss: ["back", "point", "front"] },
  fifo: { hit: ["", "", "", ""], miss: ["back", "point", "front"] },
  mru: { hit: ["hold", "bypass", "point", "front"], miss: ["first", "point", "front"] },
  hasty: { hit: ["front", "hold", "bypass", "point"], miss: ["back", "front", "point"] },
};
const bot = (key, name, title) => ({ name, title, decide: (level, s) => s.routine ? [] : [{ type: "routine", routine: routines[key] }] });
function run(s, name, id) {
  const line = chain(s), front = s.cars[0].next;
  if (name === "hold") return writePointer(s, { type: "hold", car: id });
  if (name === "bypass") { const prior = before(s, id); return prior != null && writePointer(s, link(prior, s.cars[id].next)); }
  if (name === "point") return front !== id && writePointer(s, link(id, front));
  if (name === "front") return writePointer(s, link(0, id));
  if (line.length - 1 < ROOM) return;
  const out = name === "back" ? line.at(-1) : line[1];
  writePointer(s, link(before(s, out), name === "back" ? null : s.cars[out].next));
  s.cars[out].at = "depot"; s.cars[out].next = null;
}
const waitingFor = s => s.requests.filter(request => request.at <= s.clock && request.done == null && !request.late);

const engine = {
  id: "linked", title: "Live line", unit: "s", pace: .62, noun: "routine",
  levels: [null, null, { title: "LRU cache", boss: true, boards: [6038151, 25717787, 55331252, 65797810, 83315193, 86762263, 93405707, 94314480, 181462677, 187040663, 226149239, 237994625], autoPause: false, desk: true, intro: "Write what happens on a hit and on a miss. Then your routine has to keep up with live requests." }],
  help: [null, null, [
    "The train is a cache with room for " + ROOM + " records. The front car was used last, so the back car is the one to drop.",
    "Each step takes 1 second. A record that isn't on the train takes " + FETCH + " more seconds to fetch.",
    "You can't step in once the clock starts. If it goes wrong, go back to 0 s and change the routine.",
  ]],
  deal(index, random) {
    const keys = 7, requests = [];
    let at = 1, recent = [1, 2, 3, 4];
    for (let i = 0; i < 15; i++) {
      const key = random(10) < 6 ? recent[random(3) + (random(3) ? 0 : 1)] : 1 + random(keys);
      recent = [key, ...recent.filter(id => id !== key)].slice(0, 5);
      requests.push({ id: i + 1, key, at, due: at + 10 + random(6) });
      at += 3 + random(5);
    }
    return { keys, requests };
  },
  fair: (level, rivals) => rivals[0].key === "lru" && !rivals[0].result.faults && rivals.slice(1).every(rival => rival.result.faults),
  start: level => ({
    clock: 0, hold: null, lost: 0, queue: [], ran: null, routine: null, hits: 0, job: null,
    cars: Array.from({ length: level.keys + 1 }, (_, id) => ({ id, next: id < ROOM ? id + 1 : null, loose: 0, at: id <= ROOM ? "line" : "depot" })),
    requests: level.requests.map(request => ({ ...request, done: null, late: false, hit: null })),
  }),
  blocked: (level, s) => s.routine && [...s.routine.hit, ...s.routine.miss].some(Boolean) ? "" : "Write your routine before you start the clock.",
  act(level, s, action) {
    if (action.type !== "routine") return { error: "Your routine changes the links here." };
    if (s.clock) return { error: "The routine is locked while it runs. Restart to change it." };
    return { state: { ...s, routine: { hit: action.routine.hit.slice(), miss: action.routine.miss.slice() } } };
  },
  tick(level, previous) {
    const s = { ...copyTrain(previous), requests: previous.requests.map(request => ({ ...request })), job: previous.job && { ...previous.job } }, events = [], notes = [];
    s.ran = null;
    if (!s.job) {
      const next = waitingFor(s)[0];
      if (next) {
        const hit = s.cars[next.key].at === "line" && chain(s).includes(next.key);
        next.hit = hit;
        s.hits += Number(hit);
        s.job = { id: next.id, key: next.key, hit, fetch: hit ? 0 : FETCH, steps: s.routine[hit ? "hit" : "miss"].filter(Boolean) };
        notes.push([carName(next.key) + (hit ? " is on the train: a hit." : " is not on the train: a miss."), ""]);
      }
    }
    if (s.job) {
      const { job } = s;
      if (job.fetch) { job.fetch--; if (!job.fetch) { const car = s.cars[job.key]; car.at = "siding"; car.next = null; car.loose = 0; } }
      else if (job.steps.length) { const name = job.steps[0]; job.steps = job.steps.slice(1); run(s, name, job.key); s.ran = { type: name, car: job.key }; events.push({ type: "write", step: { from: job.key, to: 0 } }); }
    }
    s.clock++;
    const line = chain(s);
    for (const car of s.cars) if (car.at === "siding" && line.includes(car.id)) car.at = "line";
    if (s.job && !s.job.fetch && !s.job.steps.length) {
      const request = s.requests[s.job.id - 1];
      if (!request.late) { request.done = s.clock; events.push({ type: "order", car: s.job.key }); }
      if (s.cars[s.job.key].at === "siding") s.cars[s.job.key].at = "depot";
      s.hold = null;
      s.job = null;
    }
    rollLoose(s, events, notes);
    for (const request of s.requests) if (request.done == null && !request.late && request.due <= s.clock) {
      request.late = true;
      events.push({ type: "miss", car: request.key });
      notes.push(["The request for " + carName(request.key) + " timed out.", "bad"]);
    }
    return { state: s, events, notes, stop: false, focus: null };
  },
  done: (level, s) => s.requests.every(request => request.done != null || request.late),
  result(level, s) {
    const late = s.requests.filter(request => request.late).length;
    return { missed: late, lost: s.lost, faults: late + s.lost, hits: s.hits, wait: s.requests.reduce((sum, r) => sum + (r.at > s.clock ? 0 : (r.done ?? Math.min(r.due, s.clock)) - r.at), 0) };
  },
  better: (a, b) => a.faults - b.faults || a.wait - b.wait,
  quiet: (level, s) => Boolean(s.routine),
  bots: {
    lru: bot("lru", "LRU", "Least recently used: a hit moves to the front, the back is dropped"),
    fifo: bot("fifo", "FIFO", "Hits stay where they are, the back is dropped"),
    mru: bot("mru", "MRU", "Most recently used: the front is dropped"),
    hasty: bot("hasty", "Front first", "Points the engine at the record before anything else"),
  },
  gesture: () => ({ error: "Your routine changes the links here. Write it in the panel." }),
  stats: (level, s) => {
    const r = engine.result(level, s), done = s.requests.filter(request => request.done != null).length;
    return [{ icon: "check", text: done + " / " + s.requests.length + " served", bad: r.missed > 0 }, { icon: "zap", text: s.hits + (s.hits === 1 ? " hit" : " hits") }, ...(s.lost ? [{ icon: "link", text: s.lost + " lost", bad: true }] : [])];
  },
  goals: (level, r, rewinds) => [["Serve at least 9 requests", Boolean(r) && level.requests.length - r.missed >= 9], ["Serve every request and lose no records", r?.faults === 0], ["Win with your first routine", r?.faults === 0 && !rewinds]],
  summary: (level, r) => [level.requests.length - r.missed + " of " + level.requests.length + " requests served", r.hits + " were hits." + (r.lost ? " " + r.lost + " records rolled away." : " No records were lost.")],
  columns: ["Served", "Hits", "Lost"],
  cells: (level, r) => [level.requests.length - r.missed + " / " + level.requests.length, r.hits, r.lost],
  phrase: (level, s, action) => {
    const same = key => Object.entries(routines).find(([, value]) => JSON.stringify(value) === JSON.stringify(key))?.[0];
    const key = same(action.routine);
    return key === "lru" ? "hold the record, link around it, point it at the front car and then point the engine at it" : key ? "use the " + engine.bots[key].name + " routine" : "use this routine";
  },
  cost: (a, b) => "That cost " + (b.faults - a.faults || "some") + (b.faults - a.faults === 1 ? " request or record." : " requests or records."),
  lanes: (level, { states, acted }) => [{ name: "Track", cells: acted.map((s, t) => {
    const next = states[t + 1], lost = next.lost > s.lost, name = next.ran && next.ran.type, job = s.job ?? next.job ?? (name ? { key: next.ran.car } : null);
    return { kind: lost ? "bad" : name ? "run" : job ? "switch" : "idle", label: job ? carName(job.key) : "", title: name ? (hitSteps[name] ?? missSteps[name]) : job ? "Fetching " + carName(job.key) : "No request" };
  }) }],
  marks: (level, s, all) => s.requests.filter(r => all ? r.late : r.at <= s.clock && r.done == null).map(r => ({ at: r.due, label: carName(r.key), title: "Request for " + carName(r.key), state: r.late ? "bad" : "" })),
  panel(level, s) {
    const routine = s.routine ?? blank, queue = waitingFor(s);
    const slots = (kind, steps, words) => routine[kind].map((value, i) => ({ label: words + " " + (i + 1), value, options: Object.entries(steps), disabled: s.clock > 0,
      set: name => ({ type: "routine", routine: { ...routine, [kind]: routine[kind].map((old, j) => j === i ? name : old) } }) }));
    return [
      { title: "On a hit", note: "The record is on the train", choices: slots("hit", hitSteps, "Step") },
      { title: "On a miss", note: "Fetched in " + FETCH + " s first", choices: slots("miss", missSteps, "Step") },
      { title: "Requests", note: s.requests.filter(r => r.at > s.clock).length + " still to come", empty: "Nobody is waiting.",
        rows: queue.map(r => ({ key: r.id, tone: r.due - s.clock <= 4 ? "hot" : r.due - s.clock <= 7 ? "warm" : "cool", cells: [carName(r.key), s.job?.id === r.id ? "running" : "waiting", "due in " + (r.due - s.clock) + " s"] })) },
    ];
  },
  hover: () => "",
  prompt: () => "",
};
export default engine;
