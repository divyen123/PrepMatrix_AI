import { plural, shuffled } from "./liveRules.js";

// Storm yard: four towers are stacks and the crane moves one top crate a second.
// Stacking past the height limit brings the tower down.
export const LIMIT = 4;
const PLAN = 6, REBUILD = 4, TOWERS = 4;
export const shipNames = ["Heron", "Osprey", "Petrel", "Gannet", "Tern", "Puffin"];
const top = tower => tower.at(-1);
const copy = s => ({ ...s, towers: s.towers.map(t => t.slice()), ships: s.ships.map(ship => ({ ...ship, loaded: ship.loaded.slice() })), queue: s.queue.slice() });
export const shipOf = (level, s, crate) => { const ship = s.ships[level.crates[crate - 1]?.ship - 1]; return ship && !ship.left ? ship : null; };
export const needs = (level, ship) => level.crates.filter(crate => crate.ship === ship.id).length - ship.loaded.length;
const waiting = s => s.ships.filter(ship => !ship.left);

// Returns what happened so planned moves and real moves share one rule.
function hoist(level, s, { from, to }) {
  const crate = top(s.towers[from]);
  if (!crate) return { type: "empty" };
  if (to === "ship") {
    const ship = shipOf(level, s, crate);
    if (!ship) return { type: "empty" };
    s.towers[from].pop();
    ship.loaded.push(crate);
    return { type: "load", crate, ship: ship.id };
  }
  if (s.towers[to].length >= LIMIT) { s.towers[to].reverse(); return { type: "topple", crate, tower: to }; }
  s.towers[to].push(s.towers[from].pop());
  return { type: "stack", crate, tower: to };
}
export function planned(level, s) {
  const next = copy(s);
  for (const move of s.queue) hoist(level, next, move);
  return next;
}
export const crateText = (level, crate) => { const { ship } = level.crates[crate - 1]; return ship ? shipNames[ship - 1] + " crate" : "Spare crate"; };
const moveText = ({ from, to }) => "Tower " + (from + 1) + " → " + (to === "ship" ? "ship" : to + 1);

const due = (level, s, crate, times) => { const ship = shipOf(level, s, crate); return ship ? (times ? times[ship.id - 1] : ship.due) : 999; };
function digger(name, title, place, { sweep = false, stale = false, levels } = {}) {
  return { name, title, levels, decide(level, s) {
    const clear = s.queue.length ? [{ type: "clear" }] : [];
    if (s.busy) return clear;
    const times = stale ? level.ships.map(ship => ship.due) : null, urgency = crate => due(level, s, crate, times);
    const tops = s.towers.map((t, i) => ({ i, d: t.length ? urgency(top(t)) : 999 })).filter(t => t.d < 999).sort((a, b) => a.d - b.d);
    const wanted = s.towers.flatMap((t, i) => t.map((crate, at) => ({ i, d: urgency(crate), above: t.length - 1 - at }))).filter(c => c.d < 999).sort((a, b) => a.d - b.d || a.above - b.above)[0];
    if (!wanted) return clear;
    if (!wanted.above) return [...clear, { type: "move", from: wanted.i, to: "ship" }];
    if (sweep && tops.length) return [...clear, { type: "move", from: tops[0].i, to: "ship" }];
    const open = s.towers.map((t, i) => ({ i, t, first: Math.min(999, ...t.map(urgency)) })).filter(({ i, t }) => i !== wanted.i && t.length < LIMIT);
    if (!open.length) return [...clear, ...(tops.length ? [{ type: "move", from: tops[0].i, to: "ship" }] : [])];
    return [...clear, { type: "move", from: wanted.i, to: place(open, urgency(top(s.towers[wanted.i])), wanted.i) }];
  } };
}
// Prefer a tower where the blocker leaves before everything under it.
const careful = (open, mine) => {
  const good = open.filter(o => o.first >= mine).sort((a, b) => a.first - b.first || a.t.length - b.t.length);
  return (good[0] ?? open.slice().sort((a, b) => b.first - a.first)[0]).i;
};
const shortest = open => open.slice().sort((a, b) => a.t.length - b.t.length || a.i - b.i)[0].i;
const nearest = (open, mine, from) => open.slice().sort((a, b) => Math.abs(a.i - from) - Math.abs(b.i - from) || a.i - b.i)[0].i;

const engine = {
  id: "stack", title: "Storm yard", unit: "s", pace: 1, noun: "strategy",
  levels: [
    { title: "Calm before", autoPause: true, intro: "Dig out the crates for the first ship. Plan the crane's moves, then start the clock." },
    { title: "Rising wind", autoPause: false, intro: "Six ships are in and the towers are nearly full. Plan ahead before you dig." },
    { title: "Changing tides", boss: true, boards: [272143, 616850, 648187, 961557, 1024231, 1212253, 1400275, 1431612, 1619634, 2183700, 2309048, 2465733], autoPause: false, intro: "The storm will move the departure times. Be ready to change your plan." },
  ],
  help: [0, 1, 2].map(i => [
    "Drag the top crate to another tower or to its ship. You can also tap a tower and then where it should go.",
    "The crane makes one move a second. Crates show the colour of the ship they belong to. Grey crates are only in the way.",
    i === 2 ? "Departure times change without warning, so check the ships after every alert." : "A tower holds " + LIMIT + " crates. One more and it topples, which costs " + REBUILD + " seconds to restack.",
  ]),
  deal(index, random) {
    const count = [4, 6, 6][index], spare = [1, 1, 1][index], total = count * 2 + spare;
    const order = shuffled(Array.from({ length: total }, (_, i) => i), random), crates = Array.from({ length: total }, (_, i) => ({ id: i + 1, ship: i < count * 2 ? Math.floor(i / 2) + 1 : 0 }));
    const towers = Array.from({ length: TOWERS }, () => []);
    order.forEach((i, k) => towers[k % (index ? 4 : 3)].push(i + 1));
    let at = 3;
    const ships = Array.from({ length: count }, (_, i) => ({ id: i + 1, due: at += 2 + random([4, 3, 4][index]) }));
    const mixed = shuffled(ships.map(ship => ship.due), random);
    ships.forEach((ship, i) => { ship.due = mixed[i]; });
    const changes = [];
    if (index === 2) {
      const later = ships.slice().sort((a, b) => a.due - b.due), a = later[3], b = later[1 + random(2)], c = later[4];
      const when = 2 + random(3);
      changes.push({ at: when, ship: a.id, due: b.due }, { at: when, ship: b.id, due: a.due + 1 });
      changes.push({ at: when + 4 + random(3), ship: c.id, due: c.due - 3 - random(3) });
    }
    return { crates, towers, ships, changes };
  },
  fair(level, rivals) {
    const get = key => rivals.find(rival => rival.key === key)?.result;
    if (rivals[0].result.missed) return false;
    if (level.index === 2) return get("stale").missed > 0 && get("low").missed > 0;
    return get("low").missed + get("near").missed > level.index && Math.max(...rivals.map(r => r.result.moves)) > rivals[0].result.moves;
  },
  start: level => ({ clock: 0, towers: level.towers.map(t => t.slice()), ships: level.ships.map(ship => ({ ...ship, loaded: [], left: null })), queue: [], busy: 0, fallen: null, moves: 0, missed: 0, ran: null, moved: 0 }),
  act(level, s, action) {
    if (action.type === "clear") return { state: { ...s, queue: [] } };
    if (action.type === "undo") return s.queue.length ? { state: { ...s, queue: s.queue.slice(0, -1) }, message: "Removed the last planned move." } : { error: "There is no planned move to remove." };
    if (s.queue.length >= PLAN) return { error: "The plan is full. Let some moves run first." };
    const next = planned(level, s), crate = top(next.towers[action.from] ?? []);
    if (!crate) return { error: "Tower " + (action.from + 1) + " is empty." };
    if (action.to === action.from) return { error: "That crate is already on tower " + (action.from + 1) + "." };
    if (action.to === "ship" && !shipOf(level, next, crate)) return { error: level.crates[crate - 1].ship ? "That crate's ship has left." : "No ship wants that crate." };
    const risky = action.to !== "ship" && next.towers[action.to].length >= LIMIT;
    return { state: { ...s, queue: [...s.queue, action] }, tone: risky ? "warn" : "", message: risky ? "Tower " + (action.to + 1) + " is full. One more crate will bring it down." : "Planned: " + moveText(action) + "." };
  },
  tick(level, previous) {
    const s = copy(previous), events = [], notes = [];
    s.ran = null;
    if (s.busy) { s.busy--; if (!s.busy) notes.push(["The tower is back up. The crane is free.", ""]); }
    else if (s.queue.length) {
      const move = s.queue.shift(), happened = hoist(level, s, move);
      s.ran = { ...move, ...happened };
      if (happened.type !== "empty") { s.moves++; events.push({ ...happened, from: move.from }); }
      if (happened.type === "load") {
        const ship = s.ships[happened.ship - 1];
        if (!needs(level, ship)) { ship.left = "full"; notes.push([shipNames[ship.id - 1] + " is loaded and sails early.", "good"]); events.push({ type: "sail", ship: ship.id }); }
        else notes.push([shipNames[ship.id - 1] + " needs one more crate.", ""]);
      }
      if (happened.type === "topple") { s.busy = REBUILD; s.fallen = happened.tower; s.queue = []; notes.push(["Tower " + (happened.tower + 1) + " toppled. Restacking takes " + REBUILD + " s, and it goes back in reverse order.", "bad"]); }
    }
    s.clock++;
    let stop = !s.queue.length && !s.busy;
    const changed = (level.changes ?? []).filter(change => change.at === s.clock && !s.ships[change.ship - 1].left);
    for (const change of changed) {
      s.ships[change.ship - 1].due = Math.max(s.clock + 1, change.due);
      events.push({ type: "tide", ship: change.ship });
    }
    if (changed.length) { notes.push(["The tide turned. " + changed.map(c => shipNames[c.ship - 1] + " now leaves at " + s.ships[c.ship - 1].due + " s").join(" and ") + ".", "warn"]); stop = true; }
    for (const ship of waiting(s)) if (ship.due <= s.clock) {
      const short = needs(level, ship);
      ship.left = "short";
      s.missed += short;
      events.push({ type: "miss", ship: ship.id });
      notes.push([shipNames[ship.id - 1] + " left without " + plural(short, "crate") + ".", "bad"]);
    }
    const soon = waiting(s).find(ship => ship.due - s.clock === 2);
    return { state: s, events, notes, stop, focus: soon ? "ship:" + soon.id : null };
  },
  done: (level, s) => !waiting(s).length,
  result: (level, s) => ({ missed: s.missed, moves: s.moves }),
  better: (a, b) => a.missed - b.missed || a.moves - b.moves,
  made: (level, acted) => acted.queue.slice(0, 1),
  quiet: (level, s) => s.busy > 0,
  bots: {
    plan: digger("Plan ahead", "Puts each blocker where it leaves before the crates under it", careful),
    sweep: digger("Load on sight", "Plans ahead, but loads any ready crate first", careful, { sweep: true }),
    low: digger("Lowest tower", "Puts each blocker on the shortest tower", shortest),
    near: digger("Nearest tower", "Puts each blocker on the closest tower with room", nearest),
    stale: digger("First plan", "Plans ahead, but ignores the new departure times", careful, { stale: true, levels: [2] }),
  },
  gesture(level, s, from, to) {
    const [kind, id] = to.split(":"), held = from?.startsWith("tower:") ? Number(from.slice(6)) : null;
    if (kind === "tower") return held == null || held === Number(id) ? { select: to } : { action: { type: "move", from: held, to: Number(id) } };
    if (kind !== "ship") return null;
    if (held == null) return { error: "Choose a tower first." };
    const crate = top(planned(level, s).towers[held]);
    if (crate && level.crates[crate - 1].ship && level.crates[crate - 1].ship !== Number(id)) return { error: "That crate belongs on the " + shipNames[level.crates[crate - 1].ship - 1] + "." };
    return { action: { type: "move", from: held, to: "ship" } };
  },
  valid: (level, s, id) => id.startsWith("tower:"),
  stats: (level, s) => {
    const total = level.crates.filter(crate => crate.ship).length, loaded = s.ships.reduce((sum, ship) => sum + ship.loaded.length, 0);
    return [{ icon: "ship", text: loaded + " / " + total + " loaded", bad: s.missed > 0 }, { icon: "move", text: plural(s.moves, "move") }];
  },
  goals: (level, r, rewinds) => {
    const total = level.crates.filter(crate => crate.ship).length, some = Math.ceil(total * .6), goal = level.best.result.moves + 1;
    return [["Load at least " + some + " crates", Boolean(r) && total - r.missed >= some], ["Load all " + total + " crates in time", r?.missed === 0],
      ["Use " + goal + " moves or fewer, no retries", Boolean(r) && !r.missed && r.moves <= goal && !rewinds]];
  },
  summary: (level, r) => { const total = level.crates.filter(crate => crate.ship).length; return [total - r.missed + " of " + total + " crates loaded", "The crane made " + plural(r.moves, "move") + "."]; },
  columns: ["Loaded", "Moves"],
  cells: (level, r) => { const total = level.crates.filter(crate => crate.ship).length; return [total - r.missed + " / " + total, r.moves]; },
  phrase: (level, s, { from, to }) => "move the top of tower " + (from + 1) + " to " + (to === "ship" ? "its ship" : "tower " + (to + 1)),
  cost: (a, b) => b.missed > a.missed ? "That left " + plural(b.missed - a.missed, "more crate") + " behind." : "That added " + plural(b.moves - a.moves, "move") + ".",
  lanes: (level, { states, acted }) => [{ name: "Crane", cells: acted.map((s, t) => {
    const ran = states[t + 1].ran;
    if (s.busy) return { kind: "bad", label: "", title: "Restacking" };
    return ran ? { kind: ran.type === "topple" ? "bad" : ran.type === "load" ? "good" : "run", label: from(ran), title: moveText(ran), solo: true } : { kind: "idle", label: "", title: "Idle" };
  }) }],
  marks: (level, s) => s.ships.map(ship => ({ at: ship.due, label: shipNames[ship.id - 1].slice(0, 3), title: shipNames[ship.id - 1] + " leaves", state: ship.left === "short" ? "bad" : ship.left ? "good" : "" })),
  panel(level, s, selected) {
    const next = planned(level, s);
    return [
      { title: "Ships", note: waiting(s).length + " in port", empty: "Every ship has left.", rows: waiting(s).sort((a, b) => a.due - b.due).map(ship => ({ key: ship.id, swatch: ship.id, tone: ship.due - s.clock <= 2 ? "hot" : ship.due - s.clock <= 5 ? "warm" : "cool",
        cells: [shipNames[ship.id - 1], "needs " + needs(level, ship), "leaves in " + (ship.due - s.clock) + " s"] })) },
      { title: "Crane", note: s.queue.length ? "After your plan runs" : "Move the top crate to", rows: next.towers.map((t, i) => {
        const crate = top(t), ship = crate && shipOf(level, next, crate);
        return { key: i, id: "tower:" + i, selected: selected === "tower:" + i, swatch: crate ? level.crates[crate - 1].ship : null, cells: ["Tower " + (i + 1), crate ? crateText(level, crate) : "Empty", t.length + " / " + LIMIT],
          actions: crate ? [...next.towers.flatMap((other, j) => j === i ? [] : [{ label: String(j + 1), action: { type: "move", from: i, to: j }, warn: other.length >= LIMIT, aria: "Move the top of tower " + (i + 1) + " to tower " + (j + 1) + (other.length >= LIMIT ? ", which will topple" : "") }]),
            { label: "Ship", action: { type: "move", from: i, to: "ship" }, disabled: !ship, aria: "Load the top of tower " + (i + 1) }] : [] };
      }) },
      { title: "Planned moves", note: "One per second", steps: s.queue.map(moveText), empty: s.busy ? "The crane is restacking a tower." : "Nothing planned.", buttons: [{ label: "Undo", action: { type: "undo" }, disabled: !s.queue.length }] },
    ];
  },
  hover: (level, s, held, to) => {
    const move = to && engine.gesture(level, s, held, to)?.action;
    if (!move) return "";
    return move.to !== "ship" && planned(level, s).towers[move.to].length >= LIMIT ? "Tower " + (move.to + 1) + " is full. It will topple." : "Drop to " + engine.phrase(level, s, move) + ".";
  },
  prompt: selected => "Now choose where the top of tower " + (Number(selected.slice(6)) + 1) + " should go.",
};
const from = ran => ran.from + 1 + "→" + (ran.to === "ship" ? "⚓" : ran.to + 1);
export default engine;
