import { plural } from "./liveRules.js";

// Packet storm: packets take two seconds to reach a router, its buffer is small
// and the cable behind it keeps changing. Sending too fast bursts the buffer.
export const BUFFER = 8, PIPE = 2, MAX = 6, WINDOW = 16;
export const routeNames = ["North", "Center", "South"];
const copy = s => ({ ...s, buffers: s.buffers.map(b => b.slice()), flight: s.flight.slice(), got: s.got.slice(), lost: s.lost.slice(), resend: s.resend.slice(), jam: s.jam.slice(), passed: s.passed.slice() });
export const cable = (level, clock, route) => level.cables[route][Math.min(clock, level.limit + 5)];
const onWay = (s, route) => s.flight.filter(p => p.route === route).length + s.buffers[route].length;
// Sparks give the player a warning that none of the strategies can see.
export const sparking = (level, clock, route) => cable(level, clock + 2, route) < cable(level, clock, route) && cable(level, clock + 1, route) === cable(level, clock, route);
export const baseOf = s => { const i = s.got.indexOf(false); return i < 0 ? s.got.length : i; };
const unsent = (level, s) => s.resend.length || (s.next < level.packets && (!level.manual || s.next < baseOf(s) + WINDOW));

const set = (s, want) => [...(want.route != null && want.route !== s.route ? [{ type: "route", route: want.route }] : []), ...(want.rate !== s.rate ? [{ type: "rate", rate: want.rate }] : []), ...(want.resend && s.lost.length ? [{ type: "resend", all: want.resend === "all" }] : [])];
// Room left in a buffer once everything already on its way has arrived.
const room = (level, s, route) => BUFFER - onWay(s, route) + cable(level, s.clock, route) * PIPE;
const fastest = (level, s) => level.cables.map((_, route) => ({ route, v: cable(level, s.clock, route) * 3 - onWay(s, route) + (route === s.route ? 2 : 0) })).sort((a, b) => b.v - a.v)[0].route;
const alive = (level, s) => cable(level, s.clock, s.route) ? s.route : fastest(level, s);
const pilot = (name, title, want, levels) => ({ name, title, levels, decide: (level, s) => set(s, want(level, s)) });

const engine = {
  id: "networks", title: "Packet storm", unit: "s", pace: .8, noun: "strategy",
  levels: [
    { title: "Single line", autoPause: false, intro: "Set a sending rate, then start the clock. The cable's speed will change as the storm moves." },
    { title: "Two routes", autoPause: false, intro: "You have two routes now. When one cable fails, send through the other." },
    { title: "Black storm", boss: true, boards: [9704580, 10926723, 11741485, 12399562, 13621705, 15188555, 15313903, 17382145, 18604288, 21988684, 23116816, 23242164], autoPause: false, manual: true, intro: "Three routes, and lost packets stay lost until you resend them. The receiver can't move past a gap." },
  ],
  help: [0, 1, 2].map(i => [
    "Set how many packets to send each second. They take " + PIPE + " seconds to reach the router, and sparks warn you before a cable slows down.",
    "A router holds " + BUFFER + " packets and passes on as many as its cable can carry. When it's full, packets burst and it runs at half speed for a second.",
    ["Lost packets are sent again by themselves, but that costs time.", "Tap a router to send new packets that way. Packets already on a route stay on it.", "Tap Resend to recover lost packets. You can only send " + WINDOW + " packets past the first gap."][i],
  ]),
  deal(index, random) {
    const limit = [34, 36, 40][index], routes = index + 1, cables = [];
    for (let r = 0; r < routes; r++) {
      const line = [];
      let v = 2 + random(3);
      while (line.length < limit + 6) {
        const hold = 4 + random(5);
        for (let i = 0; i < hold; i++) line.push(v);
        // Cables fade, fail completely or come back stronger.
        v = random(10) < (index ? 4 : 2) ? 0 : 1 + random(5);
        if (v === line.at(-1)) v = (v + 2) % 6;
      }
      cables.push(line);
    }
    return { limit, cables, manual: index === 2, packets: 60 + random(5) * 5 + index * 5 };
  },
  fair(level, rivals) {
    const get = key => rivals.find(rival => rival.key === key)?.result;
    const best = rivals[0].result;
    return !best.missed && best.time >= level.limit - 7 && get("steady").missed > 0 && rivals[0].key === "track" && get("flat").missed > 0 && (level.index < 2 || (get("all").missed > 0 && get("stay").missed > 0));
  },
  start: level => ({ clock: 0, rate: 0, route: 0, next: 0, got: Array(level.packets).fill(false), buffers: level.cables.map(() => []), flight: [], lost: [], resend: [], burst: 0, fresh: 0, sent: 0, passed: level.cables.map(() => 0), jam: level.cables.map(() => 0) }),
  blocked: (level, s) => !s.clock && !s.rate ? "Set a sending rate first." : "",
  act(level, s, action) {
    if (action.type === "rate") {
      if (!Number.isInteger(action.rate) || action.rate < 0 || action.rate > MAX) return { error: "Choose a rate from 0 to " + MAX + "." };
      return { state: { ...s, rate: action.rate }, message: action.rate ? "Sending " + plural(action.rate, "packet") + " a second." : "Sending is paused." };
    }
    if (action.type === "route") {
      if (!level.cables[action.route]) return { error: "That route does not exist." };
      return { state: { ...s, route: action.route }, message: "New packets take the " + routeNames[action.route] + " route.", event: { type: "route", route: action.route } };
    }
    if (!s.lost.length) return { error: "No packets are missing." };
    // Going back to the gap also repeats packets that arrived safely.
    const again = action.all ? Array.from({ length: s.next - baseOf(s) }, (_, i) => baseOf(s) + i) : s.lost.slice().sort((a, b) => a - b);
    return { state: { ...s, lost: [], resend: [...s.resend, ...again.filter(seq => !s.resend.includes(seq))] }, message: "Resending " + plural(again.length, "packet") + "." };
  },
  tick(level, previous) {
    const s = copy(previous), events = [], notes = [];
    s.fresh = 0;
    s.sent = 0;
    for (let i = 0; i < s.rate && unsent(level, s); i++) {
      s.flight.push({ seq: s.resend.length ? s.resend.shift() : s.next++, route: s.route, at: s.clock + PIPE });
      s.sent++;
    }
    s.clock++;
    const landed = s.flight.filter(p => p.at <= s.clock), bursts = [];
    s.flight = s.flight.filter(p => p.at > s.clock);
    for (const p of landed) {
      if (s.buffers[p.route].length < BUFFER) s.buffers[p.route].push(p.seq);
      else { bursts.push(p.route); s.burst++; s.fresh++; if (!s.got[p.seq] && !s.lost.includes(p.seq) && !s.resend.includes(p.seq)) (level.manual ? s.lost : s.resend).push(p.seq); }
    }
    s.buffers.forEach((buffer, r) => { const speed = cable(level, s.clock - 1, r), out = buffer.splice(0, s.jam[r] ? speed >> 1 : speed); s.passed[r] = out.length; s.jam[r] = Number(bursts.includes(r)); for (const seq of out) s.got[seq] = true; });
    if (bursts.length) { events.push({ type: "burst", route: bursts[0], count: bursts.length }); notes.push([plural(bursts.length, "packet") + " burst. The " + routeNames[bursts[0]] + " router drops to half speed.", "bad"]); }
    let stop = Boolean(bursts.length);
    level.cables.forEach((line, r) => {
      const was = cable(level, s.clock - 1, r), now = cable(level, s.clock, r);
      if (was === now) return;
      const mine = r === s.route;
      events.push({ type: "cable", route: r, up: now > was, dead: !now });
      if (mine || !now || !was) { stop ||= mine; notes.push([!now ? "The " + routeNames[r] + " cable failed." : !was ? "The " + routeNames[r] + " cable is back at " + now + " a second." : "The " + routeNames[r] + " cable now carries " + now + " a second.", now < was ? "warn" : ""]); }
    });
    if (sparking(level, s.clock, s.route) && !bursts.length) { notes.push(["The " + routeNames[s.route] + " cable is sparking. It will slow down in 2 s.", "warn"]); stop = true; }
    if (level.manual && s.rate && !unsent(level, s) && baseOf(s) < level.packets && s.lost.length) { notes.push(["The receiver is stuck behind a gap. Resend the lost packets.", "warn"]); stop = true; }
    const full = s.buffers.findIndex(buffer => buffer.length >= BUFFER - 1);
    return { state: s, events, notes, stop, focus: full >= 0 ? "router:" + full : null };
  },
  done: (level, s) => s.got.every(Boolean) || s.clock >= level.limit,
  result: (level, s) => ({ missed: s.got.filter(ok => !ok).length, burst: s.burst, time: s.clock }),
  better: (a, b) => a.missed - b.missed || a.burst - b.burst || a.time - b.time,
  quiet: () => false,
  bots: {
    track: pilot("Match the cable", "Sends what the cable and the free buffer can take", (level, s) => {
      const route = fastest(level, s), speed = cable(level, s.clock, route);
      return { route, rate: Math.max(0, Math.min(MAX, room(level, s, route) - 3, speed + 1)), resend: "lost" };
    }),
    aimd: pilot("Back off", "Adds one each second and halves after a loss, like TCP", (level, s) => ({ route: alive(level, s), rate: s.fresh ? Math.max(1, Math.floor(s.rate / 2)) : Math.min(MAX, s.rate + Number(!s.clock || s.clock % 2 === 0) || 1), resend: "lost" })),
    steady: pilot("Steady", "Sends 2 packets every second", (level, s) => ({ route: alive(level, s), rate: 2, resend: "lost" })),
    flat: pilot("Flat out", "Always sends " + MAX + " a second", (level, s) => ({ route: alive(level, s), rate: MAX, resend: "lost" })),
    all: pilot("Resend all", "Goes back to the gap and repeats everything after it", (level, s) => ({ route: fastest(level, s), rate: Math.max(0, Math.min(MAX, room(level, s, fastest(level, s)))), resend: "all" }), [2]),
    stay: pilot("Never reroute", "Matches the cable but stays on one route", (level, s) => ({ rate: Math.max(0, Math.min(MAX, room(level, s, s.route) - 3, cable(level, s.clock, s.route) + 1)), resend: "lost" }), [1, 2]),
  },
  gesture(level, s, from, to) {
    const [kind, id] = to.split(":");
    return kind === "router" ? { action: { type: "route", route: Number(id) } } : kind === "rate" ? { action: { type: "rate", rate: Number(id) } } : kind === "resend" ? { action: { type: "resend" } } : null;
  },
  stats: (level, s) => [{ icon: "packet", text: s.got.filter(Boolean).length + " / " + level.packets + " arrived" }, { icon: "alert", text: s.burst + " burst", bad: s.burst > 0 }, { icon: "wait", text: level.limit - s.clock + " s left", bad: level.limit - s.clock <= 6 }],
  goals: (level, r, rewinds) => {
    const some = Math.ceil(level.packets * .7), goal = level.best.result.burst + 2;
    return [["Deliver at least " + some + " packets", Boolean(r) && level.packets - r.missed >= some], ["Deliver all " + level.packets + " in " + level.limit + " s", r?.missed === 0], ["Burst " + goal + " packets or fewer, no retries", Boolean(r) && !r.missed && r.burst <= goal && !rewinds]];
  },
  summary: (level, r) => [level.packets - r.missed + " of " + level.packets + " packets arrived", plural(r.burst, "packet") + " burst. The run took " + r.time + " s."],
  columns: ["Arrived", "Burst", "Time"],
  cells: (level, r) => [level.packets - r.missed + " / " + level.packets, r.burst, r.time + " s"],
  phrase: (level, s, action) => action.type === "rate" ? "send " + action.rate + " a second" : action.type === "route" ? "take the " + routeNames[action.route] + " route" : action.all ? "resend everything after the gap" : "resend the lost packets",
  cost: (a, b) => b.missed > a.missed ? "That left " + plural(b.missed - a.missed, "more packet") + " undelivered." : b.burst > a.burst ? "That burst " + plural(b.burst - a.burst, "more packet") + "." : "That added " + (b.time - a.time) + " s.",
  lanes: (level, { acted, states }) => [{ name: "Sending", cells: acted.map((s, t) => ({ kind: states[t + 1].fresh ? "bad" : s.rate ? "run" : "idle", label: s.rate ? s.rate + (level.cables.length > 1 ? routeNames[s.route][0] : "") : "", title: s.rate + " a second" + (level.cables.length > 1 ? " on " + routeNames[s.route] : "") })) },
    ...level.cables.slice(0, 1).filter(() => level.cables.length === 1).map(line => ({ name: "Cable", cells: acted.map((s, t) => ({ kind: line[t] ? "good" : "idle", label: String(line[t] || ""), title: line[t] + " a second" })) }))],
  marks: level => [{ at: level.limit, label: "End", title: "Time limit", state: "" }],
  markName: "Limit",
  panel(level, s) {
    return [
      { title: "Sending rate", note: "Packets a second", choices: [{ label: "", plain: true, value: s.rate, options: Array.from({ length: MAX + 1 }, (_, i) => [i, String(i)]), set: rate => ({ type: "rate", rate: Number(rate) }) }] },
      { title: level.cables.length > 1 ? "Routes" : "Router", note: "Buffer holds " + BUFFER, head: ["", "Cable", "Buffer", ...(level.cables.length > 1 ? [""] : [])], rows: level.cables.map((_, r) => {
        const speed = cable(level, s.clock, r), held = s.buffers[r].length;
        return { key: r, id: "router:" + r, selected: level.cables.length > 1 && s.route === r, tone: !speed ? "lost" : held >= BUFFER - 1 ? "hot" : held >= BUFFER / 2 ? "warm" : "cool", cells: [routeNames[r], speed ? speed + " / s" : "down", held + " / " + BUFFER],
          actions: level.cables.length > 1 ? [{ label: s.route === r ? "In use" : "Use", disabled: s.route === r, action: { type: "route", route: r }, aria: "Send through " + routeNames[r] }] : [] };
      }) },
      ...(level.manual ? [{ title: "Recovery", note: s.lost.length ? plural(s.lost.length, "packet") + " missing" : "Nothing missing", empty: "", rows: [{ key: "gap", tone: s.lost.length ? "hot" : "cool", cells: ["In order up to", baseOf(s) + " of " + level.packets] }], buttons: [{ label: "Resend lost", action: { type: "resend" }, disabled: !s.lost.length, strong: s.lost.length > 0 }, { label: "Resend all after the gap", action: { type: "resend", all: true }, disabled: !s.lost.length }] }] : []),
    ];
  },
  hover: () => "",
  prompt: () => "",
};
export default engine;
