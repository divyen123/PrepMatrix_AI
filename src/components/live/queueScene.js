import * as THREE from "three";
import { frontOf, kinds } from "../../utils/live/queue.js";

const cloth = [0x2fa4f0, 0x12a594, 0xe08a1e], sizes = [[.86, .66, .42], [1, .96, .46], [1.34, .9, .6]];

export default function queueScene(k, level) {
  const { room, box, tints } = k, slim = k.narrow, two = level.rings.length > 1, L = slim ? { w: 9.9, h: 11.7, y: .6 } : { w: 17.9, h: 11.2, y: .85 };
  const shape = lane => two ? (slim ? [{ x: -2.55, y: 2.35, rx: 1.5, ry: 1.25 }, { x: 1.85, y: 2.35, rx: 2.3, ry: 1.7 }] : [{ x: -4.9, y: 1.75, rx: 2.5, ry: 1.45 }, { x: 3.1, y: 1.75, rx: 3.9, ry: 1.75 }])[lane] : slim ? { x: 0, y: 2.2, rx: 3, ry: 1.8 } : { x: .9, y: 1.7, rx: 4.3, ry: 1.75 };
  const bagSize = slim ? (two ? .62 : .8) : two ? .86 : 1, floor = -3.7, deskY = -2.35, count = level.speed.length, gap = slim ? 3.1 : 4.6, dx = i => (i - (count - 1) / 2) * gap;
  box(room, [slim ? 9.6 : 17, .2, 3.4], [0, floor, -.4], 0x1a2b49, .06);
  k.floor(slim ? 9.6 : 17, floor - .1);

  const rings = level.rings.map((size, lane) => {
    const s = shape(lane), group = new THREE.Group(), track = k.round(group, "ring" + lane, () => new THREE.TorusGeometry(1, .17, 12, 72), [0, 0, -.5], 0x35517a);
    group.position.set(s.x, s.y, 0);
    track.scale.set(s.rx, s.ry, 1);
    room.add(group);
    const glide = k.mesh(group, k.shape("glide", () => new THREE.RingGeometry(.9, 1.1, 90, 1)), k.flow("void main(){ float a = atan(at.y - .5, at.x - .5) / 6.2832; float p = smoothstep(.7, 1., fract(-a * 14. - time * .35)); gl_FragColor = vec4(.37, 1., .86, p * .5); }"), [0, 0, -.3]);
    glide.scale.set(s.rx, s.ry, 1);
    k.zone("ring:" + lane, [s.rx * 2 + 1, s.ry * 2 + 1], [s.x, s.y, -1.2]);
    // Slots stay put. Only the front and rear markers travel round the ring.
    const at = i => { const a = Math.PI * .5 - i / size * Math.PI * 2; return { x: s.x + s.rx * Math.cos(a), y: s.y + s.ry * Math.sin(a) }; };
    const pads = Array.from({ length: size }, (_, i) => { const p = at(i), pad = box(room, [1.05 * bagSize, .9 * bagSize, .16], [p.x, p.y, -.38], k.surface(0x243d66), .08); k.label(room, .5, .3, [p.x, p.y, -.28]).set(String(i), { color: "#5f7dab", size: .9 }); return pad; });
    const mark = (text, color) => { const g = new THREE.Group(); room.add(g); k.label(g, slim ? .85 : 1.05, slim ? .32 : .38, [0, 0, .7]).set(text, { back: color, color: "#04211d", size: .7, weight: 820 }); return g; };
    const title = k.label(group, slim ? 1.9 : 2.6, .44, [0, .24, 0]), room2 = k.label(group, slim ? 1.9 : 2.6, .38, [0, -.24, 0]);
    return { s, at, pads, size, front: mark("Front", "#5effda"), rear: mark("Rear", "#ffb547"), title, room: room2, angle: null };
  });

  // Bags queue on a belt before they join the ring.
  const chute = slim ? { x: -4.4, y: 5.25, dx: 1.1, turn: false } : { x: -8.1, y: 4.75, dx: 1.25, turn: false };
  box(room, [slim ? 9.4 : 16.8, .14, .9], [0, chute.y - .58, -.9], tints.deep, .05);
  k.label(room, 1.7, .36, [chute.x + (slim ? 2.6 : 2.5), chute.y + .66, 0]).set("Coming next", { color: "#9fb4d8", size: .72, align: "left" });

  const counters = level.speed.map((row, i) => {
    const w = gap - .35, group = new THREE.Group();
    group.position.set(dx(i), deskY, 0);
    room.add(group);
    box(group, [w, .9, 1.3], [0, -.72, 0], tints.deep, .1);
    box(group, [w + .1, .12, 1.4], [0, -.24, 0], 0x6f91bb, .04);
    const lamp = k.glow(tints.mint);
    box(group, [w * .7, .07, .05], [0, -.44, .68], lamp, .02);
    k.zone("counter:" + i, [w + .2, 2.5], [dx(i), deskY + .1, -.8]);
    k.label(group, w * .92, .34, [0, -.66, .7]).set("Counter " + (i + 1), { color: "#dbe7fb", size: .82 });
    const speeds = k.label(group, w * .96, .3, [0, -.98, .7]);
    speeds.set(row.map((t, kind) => kinds[kind].split(" ")[0] + " " + t + "s").slice(0, level.index ? 3 : 2).join("   "), { color: "#a9bfe2", size: .78 });
    const bar = k.mesh(group, k.shape("qbar", () => new THREE.PlaneGeometry(1, .1).translate(.5, 0, 0)), k.glow(tints.mint), [-w * .45, -.15, .75]);
    return { w, lamp, bar, clock: k.label(group, .9, .44, [w * .36, .42, .5]) };
  });

  const bags = level.bags.map(bag => {
    const [w, h, d] = sizes[bag.kind].map(v => v * bagSize), item = k.actor("bag:" + bag.id, [w, h, d], { color: cloth[bag.kind], radius: .12 });
    box(item.group, [w * .36, .1, .1], [0, h / 2 + .09, 0], tints.dark, .03);
    for (const x of bag.kind === 2 ? [-.34, .34] : [0]) box(item.group, [.07, h * 1.01, d * 1.02], [x * w, 0, 0], 0xffffff, .02).material = k.glow(0xffffff, { transparent: true, opacity: .28 });
    if (two && !bag.lane) box(item.group, [w * 1.02, .12, d * 1.03], [0, -h * .3, 0], k.glow(0xffc94d), .03);
    k.label(item.group, w * .92, h * .5, [0, .03, d / 2 + .02]).set("B" + bag.id, { color: "#fff", size: .84, weight: 830 });
    return Object.assign(item, { bag, place: "", fallen: 0 });
  });
  let pile = 0;

  return {
    frame: L,
    drag: (id, view) => id.startsWith("bag:") && view.state.rings.some((_, lane) => "bag:" + frontOf(view.state, lane)?.id === id) ? { id, actor: k.actorOf(id) } : null,
    open: (id, view) => view.live && Boolean(view.selected) && id.startsWith("counter:") && !view.state.counters[Number(id.slice(8))].bag,
    update(view) {
      const s = view.state, coming = s.bags.filter(bag => bag.at > s.clock);
      rings.forEach((ring, lane) => {
        const now = s.rings[lane], rear = (now.front + now.count) % ring.size, full = now.count === ring.size, front = frontOf(s, lane);
        // Push the markers outside the ring so they never cover a bag.
        const place = (marker, i, far) => { const p = ring.at(i), c = ring.s, out = { x: p.x + Math.sign(p.x - c.x) * Math.min(1, Math.abs(p.x - c.x)) * .95 * bagSize, y: p.y + Math.sign(p.y - c.y || 1) * (.72 + far) * bagSize }; marker.position.set(k.ease(marker.position.x, out.x, 10), k.ease(marker.position.y, out.y, 10), 0); };
        place(ring.front, now.front, 0);
        place(ring.rear, rear, now.count ? 0 : .42);
        ring.rear.visible = !full;
        ring.pads.forEach((pad, i) => pad.material.color.set(now.slots[i] ? full ? 0x7a2c3c : 0x2b5f74 : 0x243d66));
        ring.title.set(two ? (lane ? "Standard" : "Priority") : "Carousel", { color: two && !lane ? "#ffd58a" : "#dbe7fb", size: .82 });
        const limit = level.patience?.[lane], left = front && limit ? limit - (s.clock - front.at) : 9;
        ring.room.set(front && limit ? "front leaves in " + left + " s" : full ? "Full" : now.count + " of " + ring.size + " slots", { color: full || left <= 2 ? "#ffa0aa" : "#9fb4d8", size: .78 });
      });
      pile = 0;
      for (const item of bags) {
        const bag = s.bags[item.bag.id - 1], on = s.counters.findIndex(c => c.bag === bag.id), ring = rings[bag.lane], slot = s.rings[bag.lane].slots.indexOf(bag.id), wait = coming.indexOf(bag);
        item.tilt = 0; item.warn = 0; item.hidden = false; item.stiff = 80;
        let place = "away";
        if (slot >= 0) { const p = ring.at(slot), first = frontOf(s, bag.lane)?.id === bag.id, left = level.patience ? level.patience[bag.lane] - (s.clock - bag.at) : 9; item.to(p.x, p.y + (view.selected === item.id ? .25 : 0), view.selected === item.id ? .9 : .15).want = first ? 1.08 : .94; item.warn = first && left <= 2 ? 1 : 0; place = "ring"; }
        else if (on >= 0) { item.to(dx(on) - .25, deskY + .2 + sizes[bag.kind][1] * bagSize / 2, .2).want = 1; place = "desk"; }
        else if (bag.lost) { const i = pile++; (slim ? item.to(-4.1 + (i % 11) * .8, floor - .55 - Math.floor(i / 11) * .5, 1.6) : item.to(-7.6 + (i % 4) * .8, floor + .42 + Math.floor(i / 4) * .55, 1)).want = .68; item.tilt = (i % 2 ? 1 : -1) * (.4 + i * .17); item.stiff = 40; place = "floor"; }
        else if (bag.done != null) { item.to(item.group.position.x, 9, -1).want = 0; item.stiff = 12; }
        else if (wait >= 0 && wait < (slim ? 7 : 12)) { item.to(chute.x + .25 + wait * chute.dx, chute.y - .5 + sizes[bag.kind][1] * .36, -.8).want = .72 / bagSize; place = "belt"; }
        else { item.to(slim ? 7 : 11, chute.y, -.8).want = 0; item.hidden = true; }
        if (item.place !== place && place === "desk" && !k.fresh) item.vel.z += 5;
        item.place = place;
      }
      counters.forEach((counter, i) => {
        const c = s.counters[i], done = c.bag ? (c.total - c.left + view.frac) / c.total : 0;
        counter.lamp.color.set(c.bag ? tints.brass : tints.mint);
        counter.bar.scale.x = Math.max(.001, k.clamp(done, 0, 1) * counter.w * .9);
        counter.clock.set(c.bag ? c.left + " s" : "Free", { back: c.bag ? "rgba(96,58,16,.94)" : "rgba(13,77,70,.92)", color: c.bag ? "#ffd58a" : "#8ff5df", size: .62 });
      });
      k.ghosts(view.ghost ? view.ghost.counters.flatMap((c, i) => c.bag && c.bag !== s.counters[i].bag && view.ghost.bags[c.bag - 1].served === s.clock ? [{ x: dx(i), y: deskY + 1.75, text: view.ghostName + ": B" + c.bag }] : []) : []);
    },
    event(e) {
      const item = bags[(e.bag ?? 0) - 1], p = item && { x: item.group.position.x, y: item.group.position.y, z: .5 };
      if (e.type === "spill" || e.type === "gone") { k.jolt(.9); k.emit(40, e.type === "spill" ? { x: rings[item.bag.lane].s.x - rings[item.bag.lane].s.rx, y: rings[item.bag.lane].s.y, z: .5 } : p, 0xff5566, { speed: 3.3, up: 1.9, size: .18 }); }
      if (e.type === "done") k.emit(18, { x: dx(e.counter), y: deskY + .5, z: .6 }, 0x8dffe2, { speed: 1.7, up: 2, gravity: 2, life: .9, size: .14 });
      if (e.type === "serve") k.emit(10, p, 0xffd58a, { speed: 1.6, up: .6, life: .45, size: .12 });
    },
  };
}
