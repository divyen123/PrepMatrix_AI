import { plural, shuffled } from "./liveRules.js";

// Live line: a train is a linked list. Each queued step writes one pointer per
// second. A car that nothing points to comes loose and soon rolls away.
export const carName = id => id ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[id - 1] : "Engine";
const PLAN = 5, GRACE = 2;
const on = car => car.at === "line" || car.at === "siding";
export function chain(s, from = 0) {
  const ids = [];
  for (let id = from; id != null && !ids.includes(id) && on(s.cars[id]); id = s.cars[id].next) ids.push(id);
  return ids;
}
export const copyTrain = s => ({ ...s, cars: s.cars.map(car => ({ ...car })) });
export const isLoose = (s, id) => s.cars[id].loose > 0;

export function writePointer(s, step) {
  if (step.type === "hold") s.hold = step.car;
  else if (on(s.cars[step.from])) s.cars[step.from].next = step.to;
}
// Anything out of reach of the engine, the crane and the siding is loose.
export function rollLoose(s, events, notes) {
  const held = new Set([...chain(s), ...(s.hold != null ? chain(s, s.hold) : []), ...s.cars.filter(car => car.at === "siding").flatMap(car => chain(s, car.id))]);
  const lost = [], fresh = [];
  for (const car of s.cars) {
    if (car.at !== "line") continue;
    if (held.has(car.id)) { car.loose = 0; continue; }
    car.loose++;
    if (car.loose >= GRACE) { car.at = "lost"; car.next = null; lost.push(car.id); events.push({ type: "lost", car: car.id }); }
    else fresh.push(car.id);
  }
  s.lost += lost.length;
  const list = ids => ids.map(carName).join(", ");
  if (lost.length) notes.push([list(lost) + " rolled away. Nothing pointed to " + (lost.length > 1 ? "them." : "it."), "bad"]);
  else if (fresh.length) notes.push([list(fresh) + (fresh.length > 1 ? " are" : " is") + " loose. Point a car at " + carName(fresh[0]) + " now.", "warn"]);
  return fresh.length > 0;
}

const active = s => s.orders.filter(order => order.release <= s.clock && order.done == null && !order.missed);
const copy = s => ({ ...copyTrain(s), orders: s.orders.map(order => ({ ...order })), queue: s.queue.slice() });
export const stepText = step => step.type === "hold" ? "hold " + carName(step.car) : carName(step.from) + " → " + (step.to == null ? "None" : carName(step.to));
const orderText = order => ({ add: "Add " + carName(order.car) + " after " + carName(order.after), drop: "Drop " + carName(order.car),
  move: "Move " + carName(order.car) + " after " + carName(order.after) })[order.type];
// The line as it will be once every planned step has run.
export function planned(s) {
  const next = copyTrain(s);
  for (const step of s.queue) writePointer(next, step);
  return next;
}

const link = (from, to) => ({ type: "link", from, to });
const before = (s, id) => s.cars.find(car => on(car) && car.next === id && chain(s).includes(car.id))?.id;
function repair(s) {
  const loose = s.cars.filter(car => car.at === "line" && car.loose);
  if (!loose.length) return null;
  const first = loose.find(car => !loose.some(other => other.next === car.id)) ?? loose[0];
  return link(chain(s).at(-1), first.id);
}
// A pointer to a car that has left is as good as None.
const follow = (s, id) => { const { next } = s.cars[id]; return next != null && on(s.cars[next]) ? next : null; };
function safeStep(s, { type, car: id, after }) {
  if (type === "drop") return link(before(s, id), follow(s, id));
  if (type === "move" && s.hold !== id) return { type: "hold", car: id };
  if (type === "move" && chain(s).includes(id)) return link(before(s, id), follow(s, id));
  return s.cars[id].next !== follow(s, after) ? link(id, follow(s, after)) : link(after, id);
}
function hastyStep(s, { type, car: id, after }) {
  const prior = before(s, id);
  if (type === "drop" || (type === "move" && prior != null)) return link(prior, follow(s, id));
  return follow(s, after) != null && follow(s, after) !== id ? link(after, null) : link(after, id);
}
const usable = (s, order) => on(s.cars[order.car]) && (order.after == null || chain(s).includes(order.after));
function pointerBot(name, title, rank, hasty) {
  return { name, title, decide(level, s) {
    const clear = s.queue.length ? [{ type: "clear" }] : [], base = { ...s, queue: [] };
    const order = active(s).filter(item => usable(s, item)).sort((a, b) => rank(a) - rank(b) || a.id - b.id)[0];
    const step = repair(s) ?? (order && (hasty ? hastyStep : safeStep)(s, order));
    return step && !engine.act(level, base, step).error ? [...clear, step] : clear;
  } };
}
const effort = { drop: 1, add: 2, move: 4 };

const engine = {
  id: "linked", title: "Live line", unit: "s", pace: 1.1, noun: "strategy",
  levels: [
    { title: "Local train", autoPause: true, intro: "The first order is in. Plan the links to change, then start the clock." },
    { title: "Express", autoPause: false, intro: "Orders overlap on this run. Watch the due times and keep every car attached." },
  ],
  help: [0, 1].map(() => [
    "Drag one car onto another to point it there, or tap one and then the other. Drag to the buffer to point it at None.",
    "Planned steps run one per second, in order. A car that nothing points to is loose, and after " + GRACE + " seconds it rolls away.",
    "Drop a car on the crane to hold on to it while you move it.",
  ]),
  deal(index, random) {
    const size = [5, 7][index], count = [5, 9][index], spare = shuffled(Array.from({ length: size }, (_, i) => i + 1), random);
    let release = 0, fresh = size;
    const moved = new Set(), anchors = new Set(), kinds = index ? ["add", "move", "drop", "add", "move", "add", "drop", "move", "add"] : ["add", "drop", "move", "add", "move"];
    const orders = [];
    for (let i = 0; i < count; i++) {
      const type = kinds[i], order = { id: i + 1, type };
      if (type !== "add") { order.car = spare.find(id => !moved.has(id) && !anchors.has(id)); if (!order.car) return null; moved.add(order.car); } else order.car = ++fresh;
      if (type !== "drop") {
        const choices = Array.from({ length: size + 1 }, (_, id) => id).filter(id => !moved.has(id) && id !== order.car);
        order.after = choices[random(choices.length)];
        if (type === "move" && order.after === order.car - 1) return null;
        anchors.add(order.after);
      }
      if (i) release += (index ? 1 : 2) + random(index ? 4 : 4);
      order.release = release;
      order.due = release + effort[type] + (index ? 1 : 3) + random(index ? 9 : 5);
      orders.push(order);
    }
    return { size, orders, total: fresh };
  },
  fair(level, rivals) {
    const get = key => rivals.find(rival => rival.key === key).result;
    return !rivals[0].result.faults && get("hasty").faults > 1 && get("fifo").faults >= level.index && rivals.some(rival => rival.key !== "hasty" && rival.result.wait > rivals[0].result.wait);
  },
  start: level => ({
    clock: 0, hold: null, lost: 0, queue: [], ran: null,
    cars: Array.from({ length: level.total + 1 }, (_, id) => ({ id, next: id < level.size ? id + 1 : null, loose: 0,
      at: id <= level.size ? "line" : level.orders.some(order => order.type === "add" && order.car === id && !order.release) ? "siding" : "later" })),
    orders: level.orders.map(order => ({ ...order, done: null, missed: false })),
  }),
  act(level, s, action) {
    if (action.type === "clear") return { state: { ...s, queue: [] } };
    if (action.type === "undo") return s.queue.length ? { state: { ...s, queue: s.queue.slice(0, -1) }, message: "Removed the last planned step." } : { error: "There is no planned step to remove." };
    if (s.queue.length >= PLAN) return { error: "The plan is full. Let some steps run first." };
    const after = planned(s), ids = action.type === "hold" ? [action.car] : [action.from, action.to].filter(id => id != null);
    if (!ids.length || ids.some(id => !s.cars[id] || !on(s.cars[id]))) return { error: "That car is not on the line." };
    if (action.type === "hold") {
      if (!action.car) return { error: "The crane cannot lift the engine." };
      if (after.hold === action.car) return { error: "The crane is already holding " + carName(action.car) + "." };
    } else {
      if (action.from === action.to) return { error: "A car cannot point to itself here." };
      if (action.to === 0) return { error: "The engine stays at the front." };
      if (after.cars[action.from].next === action.to) return { error: carName(action.from) + " already points to " + (action.to == null ? "None" : carName(action.to)) + "." };
    }
    return { state: { ...s, queue: [...s.queue, action] }, message: "Planned: " + stepText(action) + "." };
  },
  tick(level, previous) {
    const s = copy(previous), events = [], notes = [];
    const step = s.queue.shift();
    s.ran = step ?? null;
    if (step) { writePointer(s, step); events.push({ type: "write", step }); }
    s.clock++;
    let stop = false;
    for (const order of s.orders) {
      if (order.done != null || order.missed || order.release >= s.clock) continue;
      const line = chain(s), car = s.cars[order.car], inLine = line.includes(order.car);
      if (order.type === "drop" ? car.at === "line" && !inLine : inLine && s.cars[order.after].next === order.car && line.includes(order.after)) {
        order.done = s.clock;
        if (order.type === "drop") { car.at = "away"; car.next = null; } else car.at = "line";
        if (s.hold === order.car) s.hold = null;
        events.push({ type: "order", order: order.id, car: order.car });
        notes.push([orderText(order) + ": done with " + (order.due - s.clock) + " s to spare.", "good"]);
      }
    }
    const loose = rollLoose(s, events, notes);
    for (const order of s.orders) {
      if (order.release === s.clock) { stop = true; if (order.type === "add") s.cars[order.car].at = "siding"; notes.push(["New order: " + orderText(order).replace(/^./, c => c.toLowerCase()) + ", due in " + (order.due - s.clock) + " s.", ""]); }
      if (order.done == null && !order.missed && order.due <= s.clock) {
        order.missed = true;
        if (order.type === "add") s.cars[order.car].at = "away";
        events.push({ type: "miss", order: order.id, car: order.car });
        notes.push(["Too late: " + orderText(order).replace(/^./, c => c.toLowerCase()) + ".", "bad"]);
      }
    }
    if (!s.queue.length && active(s).length) stop = true;
    const late = active(s).find(order => order.due - s.clock === effort[order.type]);
    return { state: s, events, notes, stop: stop || loose, focus: loose ? "car:" + s.cars.find(car => car.loose).id : late ? "order:" + late.id : null };
  },
  done: (level, s) => s.orders.every(order => order.done != null || order.missed),
  result: (level, s) => ({
    missed: s.orders.filter(order => order.missed).length, lost: s.lost, faults: s.orders.filter(order => order.missed).length + s.lost,
    wait: s.orders.reduce((sum, order) => sum + (order.release > s.clock ? 0 : (order.done ?? Math.min(order.due, s.clock)) - order.release), 0),
  }),
  better: (a, b) => a.faults - b.faults || a.wait - b.wait,
  made: (level, acted) => acted.queue.slice(0, 1),
  quiet: (level, s) => !s.queue.length && !active(s).length,
  bots: {
    edf: pointerBot("Due first", "Link before cutting, soonest due first", order => order.due),
    short: pointerBot("Quick first", "Link before cutting, shortest order first", order => effort[order.type]),
    fifo: pointerBot("In order", "Link before cutting, in order of arrival", order => order.release),
    hasty: pointerBot("Cut first", "Cuts the old link before making the new one", order => order.release, true),
  },
  gesture(level, s, from, to) {
    const [kind, id] = to.split(":"), held = from?.startsWith("car:") ? Number(from.slice(4)) : null;
    if (kind === "car" && held == null) return { select: to };
    if (held == null) return { error: "Choose a car first." };
    if (kind === "car") return held === Number(id) ? { select: to } : { action: link(held, Number(id)) };
    if (kind === "buffer") return { action: link(held, null) };
    if (kind === "crane") return { action: { type: "hold", car: held } };
    return null;
  },
  valid: (level, s, id) => id.startsWith("car:") && on(s.cars[Number(id.slice(4))]),
  stats: (level, s) => {
    const r = engine.result(level, s), done = s.orders.filter(order => order.done != null).length;
    return [{ icon: "check", text: done + " / " + s.orders.length + " orders", bad: r.missed > 0 }, { icon: "link", text: s.lost ? plural(s.lost, "car") + " lost" : "No cars lost", bad: s.lost > 0 }];
  },
  goals: (level, r, rewinds) => {
    const goal = Math.ceil(level.best.result.wait * 1.15), some = Math.ceil(level.orders.length * .6);
    return [["Finish at least " + some + " orders", Boolean(r) && level.orders.length - r.missed >= some], ["Finish every order and lose no cars", r?.faults === 0],
      ["Wait " + goal + " s or less, no retries", Boolean(r) && !r.faults && r.wait <= goal && !rewinds]];
  },
  summary: (level, r) => [level.orders.length - r.missed + " of " + level.orders.length + " orders done", (r.lost ? plural(r.lost, "car") + " rolled away. " : "No cars were lost. ") + "Orders waited " + r.wait + " s in total."],
  columns: ["Orders", "Lost", "Waiting"],
  cells: (level, r) => [level.orders.length - r.missed + " / " + level.orders.length, r.lost, r.wait + " s"],
  phrase: (level, s, action) => action.type === "hold" ? "hold " + carName(action.car) + " with the crane" : "point " + carName(action.from) + " at " + (action.to == null ? "None" : carName(action.to)),
  cost: (a, b) => b.faults > a.faults ? "That cost " + plural(b.faults - a.faults, "order or car", "orders or cars") + "." : "That added " + (b.wait - a.wait) + " s of waiting.",
  lanes: (level, { states, acted }) => [{ name: "Track", cells: acted.map((s, t) => {
    const step = s.queue[0], loose = states[t + 1].lost > states[t].lost;
    return step ? { kind: loose ? "bad" : step.type === "hold" ? "switch" : "run", label: step.type === "hold" ? "" : stepText(step).replace(" → ", "→").replace("Engine", "E").replace("None", "–"), title: stepText(step), solo: true } : { kind: loose ? "bad" : "idle", label: "", title: loose ? "Cars rolled away" : "No step" };
  }) }],
  marks: (level, s, all) => s.orders.filter(order => all || order.release <= s.clock).map(order => ({ at: order.due, label: carName(order.car), title: orderText(order), state: order.missed ? "bad" : order.done != null ? "good" : "" })),
  panel(level, s, selected) {
    const open = active(s).sort((a, b) => a.due - b.due), coming = s.orders.filter(order => order.release > s.clock).length, next = planned(s), cars = next.cars.filter(on);
    const options = [["", "None"], ...cars.filter(car => car.id).map(car => [car.id, carName(car.id)])];
    return [
      { title: "Work orders", note: coming ? coming + " still to come" : "No more orders", empty: "Nothing to do right now.",
        rows: open.map(order => ({ key: order.id, tone: order.due - s.clock <= effort[order.type] ? "hot" : order.due - s.clock <= effort[order.type] + 3 ? "warm" : "cool", cells: [orderText(order), "due in " + (order.due - s.clock) + " s"] })) },
      { title: "Planned steps", note: "One per second", steps: s.queue.map(stepText), empty: "Nothing planned. Change a link to add a step.", buttons: [{ label: "Undo", action: { type: "undo" }, disabled: !s.queue.length }] },
      { title: "Every link", note: "After your plan runs", compact: true, choices: [
        ...[...chain(next), ...cars.map(car => car.id).filter(id => !chain(next).includes(id))].map(id => ({ label: carName(id) + " →", selected: selected === "car:" + id, value: next.cars[id].next ?? "", options: options.filter(([value]) => value !== id), set: value => link(id, value === "" ? null : Number(value)) })),
        { label: "Crane holds", value: next.hold ?? "", options: [["", "Nothing"], ...options.slice(1)], set: value => ({ type: "hold", car: Number(value) }) },
      ] },
    ];
  },
  hover: (level, s, from, to) => { const move = to && engine.gesture(level, s, from, to)?.action; return move ? "Drop to " + engine.phrase(level, s, move) + "." : ""; },
  prompt: selected => "Now choose what " + carName(Number(selected.slice(4))) + " should point to.",
};
export default engine;
