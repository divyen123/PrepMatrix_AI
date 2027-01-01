import * as THREE from "three";
import { LIMIT, needs, planned, shipNames } from "../../utils/live/stack.js";
import { rain, water } from "./livePieces.js";

const flags = [0x6d7a90, 0x3f7bff, 0x17b39f, 0xf09a2c, 0xa070ff, 0xec5288, 0x8fce4a];

export default function stackScene(k, level) {
  const { room, box, tints } = k, slim = k.narrow, L = slim ? { w: 9.9, h: 11.5, y: .95 } : { w: 17.9, h: 11.3, y: 1.2 };
  const towers = level.towers.length, step = slim ? 2.2 : 2.9, floor = -3.35, cw = slim ? 1.72 : 2, ch = .92, tx = i => (i - (towers - 1) / 2) * step;
  const perRow = slim ? 3 : 6, berth = slim ? 3.15 : Math.min(3.4, 17 / level.ships.length);
  const dock = i => { const row = Math.floor(i / perRow), size = Math.min(perRow, level.ships.length - row * perRow); return { x: (i % perRow - (size - 1) / 2) * berth, y: (slim ? 5.35 : 4.15) - row * (slim ? 1.95 : 2.15) }; };
  const craneY = slim ? 1.75 : 2.05;

  water(k, L.w * 1.4, slim ? 6.2 : 4.6, [0, slim ? 4 : 3.9, -3.4]);
  if (level.index) rain(k, L.w * 1.5, 13, [0, 1.6, 1.6], .1 + level.index * .06);
  // Quay, with the height limit painted across the yard.
  box(room, [step * towers + 1.6, .5, 3], [0, floor - .28, -.2], tints.deep, .08);
  box(room, [step * towers + 1.5, .07, .07], [0, floor - .02, 1.28], tints.brass, .02);
  const limitY = floor + LIMIT * ch + .1;
  k.mesh(room, new THREE.PlaneGeometry(step * towers + 1, .07), k.flow("void main(){ float dash = step(.45, fract(at.x * 34.)); gl_FragColor = vec4(1., .42, .46, dash * .85); }"), [0, limitY, .62]);
  k.label(room, 1.9, .34, [slim ? tx(0) - .1 : step * towers / 2 + 1.75, slim ? limitY + .26 : limitY, .7]).set("Height limit", { color: "#ffa0aa", size: .72, align: slim ? "center" : "left" });
  k.floor(step * towers + 1.6, floor - .4);
  const pads = level.towers.map((_, i) => {
    box(room, [cw + .2, .12, 1.3], [tx(i), floor + .02, 0], 0x2f4a74, .04);
    k.zone("tower:" + i, [step - .12, (LIMIT + .9) * ch], [tx(i), floor + (LIMIT + .7) * ch / 2, -.7]);
    return k.label(room, 1.5, .4, [tx(i), floor - .32, 1.35]);
  });
  // Gantry crane.
  const beam = step * towers + 1.2;
  box(room, [beam, .24, .34], [0, craneY + .5, -.9], tints.brass, .05);
  for (const side of [-1, 1]) box(room, [.2, craneY - floor + .5, .24], [side * beam / 2, (craneY + floor) / 2 + .2, -1], 0x9a6520, .05);
  const trolley = new THREE.Group(), rope = box(trolley, [.05, 1, .05], [0, 0, 0], 0xb9c8e2, .01), grab = box(trolley, [.95, .14, .5], [0, 0, 0], tints.steel, .04);
  room.add(trolley);
  box(trolley, [.8, .3, .5], [0, craneY + .32, -.5], 0x35517a, .06);
  let crane = { x: 0, y: craneY - .2 };

  const crates = level.crates.map(({ id, ship }) => {
    const crate = k.actor(null, [cw, ch - .05, 1], { color: flags[ship], radius: .06 });
    for (const side of [-1, 1]) box(crate.group, [.09, ch - .02, 1.04], [side * (cw / 2 - .12), 0, 0], 0xffffff, .02).material = k.glow(0xffffff, { transparent: true, opacity: .2 });
    for (let i = -3; i <= 3; i++) box(crate.group, [.04, ch * .74, .03], [i * cw * .11, 0, .5], 0xffffff, .01).material = k.glow(0x000000, { transparent: true, opacity: .2 });
    k.label(crate.group, cw * .86, .58, [0, 0, .53]).set(ship ? shipNames[ship - 1] : "Spare", { color: "#fff", back: "rgba(6,14,28,.52)", size: .62, weight: 800 });
    return Object.assign(crate, { crate: id, place: "", lean: .5 });
  });
  const ships = level.ships.map((ship, i) => {
    const { x, y } = dock(i), item = k.actor("ship:" + ship.id, [Math.min(2.9, berth - .2), .62, .9], { color: flags[ship.id], radius: .16 });
    const w = Math.min(2.9, berth - .2);
    item.put(x, y, -1.6).to(x, y, -1.6);
    box(item.group, [w * .97, .1, .96], [0, .3, 0], 0xf0f4ff, .03);
    box(item.group, [w * .2, .5, .5], [w * .36, .58, -.1], 0xe7eefc, .05);
    box(item.group, [w * .12, .32, .2], [w * .36, .98, -.1], flags[ship.id], .03);
    const sign = k.label(item.group, w * .94, .5, [0, -.03, .47]), clock = k.label(item.group, w * .98, .42, [0, -.6, .6]);
    return Object.assign(item, { ship: ship.id, x, y, w, sign, clock, lean: .25, stiff: 26 });
  });

  const slot = (i, h) => [tx(i), floor + .1 + (h + .5) * ch, 0];
  return {
    frame: L,
    drag(id, view) {
      if (!id.startsWith("tower:")) return null;
      const i = Number(id.slice(6)), crate = planned(level, view.state).towers[i].at(-1);
      // Carry the crate itself unless an earlier planned move still covers it.
      return crate ? { id, actor: view.state.towers[i].at(-1) === crate ? crates[crate - 1] : null } : null;
    },
    open: (id, view) => view.live && Boolean(view.selected) && id !== view.selected,
    update(view) {
      const s = view.state, ran = s.ran, rough = k.reduced ? 0 : 1, sway = view.flowing || view.over ? 1 : 0;
      if (view.flowing) k.stir();
      ships.forEach(item => {
        const ship = s.ships[item.ship - 1], left = ship.due - s.clock, gone = ship.left;
        item.to(item.x + (gone ? (item.x < 0 ? -1 : 1) * 15 : 0), item.y + rough * .07 * Math.sin(k.shared.time.value * 1.7 + item.ship * 1.9) * sway, gone ? -4.2 : -1.6);
        item.stiff = gone ? 2.2 : 26;
        item.hidden = Boolean(gone) && Math.abs(item.group.position.x) > L.w / 2 + 2;
        item.want = gone ? .9 : 1;
        item.warn = !gone && left <= 2 ? 1 : 0;
        item.sign.set(shipNames[item.ship - 1], { color: "#fff", size: .66, weight: 820 });
        item.clock.set(gone ? (gone === "full" ? "Loaded" : "Left short") : left + " s · needs " + needs(level, ship), { back: gone === "short" || left <= 2 ? "rgba(112,24,40,.96)" : left <= 5 ? "rgba(96,58,16,.95)" : "rgba(9,20,38,.9)", color: gone === "full" ? "#8ff5df" : "#f2f6ff", size: .6 });
      });
      for (const item of crates) {
        const t = s.towers.findIndex(tower => tower.includes(item.crate)), ship = s.ships.find(other => other.loaded.includes(item.crate));
        item.warn = 0; item.tilt = 0; item.stiff = 70;
        if (t >= 0) {
          const h = s.towers[t].indexOf(item.crate), wreck = s.busy > 0 && s.fallen === t, n = h - 1.5;
          if (wreck) { item.to(tx(t) + n * .42, floor + .55 + (h % 2) * .55, .5 + h * .12); item.tilt = n * .35; item.stiff = 34; }
          else item.to(...slot(t, h));
          if (view.selected === "tower:" + t && h === s.towers[t].length - 1) item.goal.y += .24;
          const place = "t" + t + (wreck ? "x" : "");
          // Moved crates travel up and over rather than through their neighbours.
          if (item.place && item.place !== place && !wreck && !k.fresh) item.vel.y += 9;
          item.place = place;
          item.want = 1;
          item.hidden = false;
        } else if (ship) {
          const boat = ships[ship.id - 1], p = boat.group.position, i = ship.loaded.indexOf(item.crate);
          item.to(p.x + (i - .8) * boat.w * .3, p.y + .6, p.z + .2);
          item.want = .44; item.stiff = ship.left ? 200 : 46; item.place = "ship"; item.hidden = boat.hidden;
        }
      }
      const target = ran?.type === "load" ? null : ran && ran.to !== "ship" ? ran.to : null, aimX = target != null ? tx(target) : ran ? tx(ran.from) : crane.x, height = target != null ? s.towers[target].length : 2;
      crane.x = k.ease(crane.x, aimX, 7);
      crane.y = k.ease(crane.y, view.flowing && ran ? Math.min(craneY - .3, floor + .1 + (height + .2) * ch) : craneY - .3, 6);
      trolley.position.x = crane.x;
      grab.position.set(0, crane.y, 0);
      rope.scale.y = Math.max(.05, craneY + .3 - crane.y);
      rope.position.y = (craneY + .3 + crane.y) / 2;
      pads.forEach((pad, i) => pad.set("Tower " + (i + 1) + "  " + s.towers[i].length + "/" + LIMIT, { color: s.towers[i].length >= LIMIT ? "#ffcb80" : "#a9bfe2", size: .66 }));
      const other = view.ghost?.queue[0], mine = s.queue[0];
      k.ghosts(other && JSON.stringify(other) !== JSON.stringify(mine) ? [{ x: tx(other.from), y: limitY + .75, text: view.ghostName + ": to " + (other.to === "ship" ? "ship" : other.to + 1) }] : []);
    },
    event(e) {
      if (e.type === "topple") { k.jolt(); k.emit(60, { x: tx(e.tower), y: floor + 1.6, z: .6 }, 0xffb36b, { speed: 4, up: 2.4, size: .2, spread: 1.6 }); }
      if (e.type === "stack") k.emit(8, { x: tx(e.tower), y: floor + .3 + ch, z: .6 }, 0xc9dcff, { speed: 1.5, up: .3, life: .4, size: .1, spread: 1 });
      const boat = ships[(e.ship ?? 0) - 1];
      if (!boat) return;
      const p = { x: boat.x, y: boat.y + .5, z: 0 };
      if (e.type === "load") k.emit(16, p, 0x8dffe2, { speed: 1.9, up: 1.1, life: .7, size: .13 });
      if (e.type === "sail") k.emit(34, p, 0x8dffe2, { speed: 2.2, up: 2, gravity: 2, life: 1.1, size: .16 });
      if (e.type === "miss") { k.jolt(.9); k.emit(46, p, 0xff5566, { speed: 3.2, up: 1.8, size: .18 }); }
      if (e.type === "tide") { k.jolt(.35); k.emit(26, p, 0x9fd2ff, { speed: 2.4, up: 2.2, size: .18 }); }
    },
  };
}
