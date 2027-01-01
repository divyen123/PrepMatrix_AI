import * as THREE from "three";
import { possible, sizeOf, works } from "../../utils/live/search.js";

const SHUT = new THREE.Color(0xb9772f), OPEN = new THREE.Color(0x3d6687), FOUND = new THREE.Color(0xffce54), BAD = new THREE.Color(0xa83a4c), GOOD = new THREE.Color(0x17a68d), FAR = new THREE.Color(0x29435f);

export default function searchScene(k, level) {
  const { room, box, tints } = k, slim = k.narrow, n = sizeOf(level), cols = slim ? 8 : 16, rows = Math.ceil(n / cols), boss = Boolean(level.rounds), L = slim ? { w: 9.9, h: 11.2, y: .2 } : { w: 17.9, h: 10.2, y: .2 };
  const gx = slim ? 1.16 : 1.04, gy = slim ? 1.55 : 2.15, topY = boss ? (slim ? .75 : -.55) : slim ? 1.9 : rows > 1 ? .55 : -.8, at = i => ({ x: (i % cols - (cols - 1) / 2) * gx, y: topY - Math.floor(i / cols) * gy });
  // Sun through the water, and a slow drift of bubbles.
  const light = k.mesh(room, new THREE.PlaneGeometry(L.w * 1.3, 13), k.flow(`void main() {
    float x = at.x * 8. + (1. - at.y) * 1.4, ray = pow(.5 + .5 * sin(x * 2.1 + time * .18), 5.) + .6 * pow(.5 + .5 * sin(x * 3.7 - time * .13), 7.);
    gl_FragColor = vec4(.5, .85, 1., ray * .11 * smoothstep(.1, 1., at.y)); }`), [0, 1.2, -5]);
  light.renderOrder = 1;
  for (let r = 0; r < rows; r++) { const y = topY - r * gy; box(room, [cols * gx + .5, .28, 1.5], [0, y - .6, -.1], 0x2a4a63, .1); for (let i = 0; i < (slim ? 5 : 9); i++) k.round(room, "rock", () => new THREE.DodecahedronGeometry(.2, 0), [((i * 37) % 100 / 100 - .5) * cols * gx, y - .46, -.75 - (i % 3) * .1], 0x3a5d78).scale.setScalar(.6 + (i * 13 % 7) / 9); }
  k.floor(cols * gx, topY - (rows - 1) * gy - .7);

  const chests = Array.from({ length: n }, (_, i) => {
    const p = at(i), item = k.actor("chest:" + i, [.86, .5, .62], { color: SHUT.clone(), radius: .07 });
    item.put(p.x, p.y - .2, 0).to(p.x, p.y - .2, 0);
    item.lean = 0;
    const lid = new THREE.Group();
    lid.position.set(0, .25, -.3);
    box(lid, [.88, .2, .64], [0, .08, .31], item.tint, .07);
    const lock = box(lid, [.15, .2, .05], [0, .01, .64], k.glow(0xffd58a), .02);
    item.group.add(lid);
    const shine = k.halo(item.group, 1.9, 1.9, [0, .5, -.5], new THREE.Color(0));
    return Object.assign(item, { lid, lock, shine, angle: 0, name: k.label(item.group, .8, .34, [0, -.03, .33]), key: k.label(room, 1, .44, [p.x, p.y + .62, .5]) });
  });

  const diver = new THREE.Group();
  room.add(diver);
  const suit = k.surface(0xffb52e);
  box(diver, [.95, .4, .42], [0, 0, 0], suit, .18);
  k.mesh(diver, k.shape("helmet", () => new THREE.SphereGeometry(.29, 22, 16)), k.glow(0x9fe9ff), [.56, .08, 0]);
  const fins = [-.1, .1].map(y => box(diver, [.42, .07, .32], [-.66, y, 0], 0x23406b, .03));
  box(diver, [.6, .2, .24], [-.08, .28, 0], tints.red, .09);
  const lamp = k.halo(diver, 3, 3, [.7, 0, -.1], new THREE.Color(0x2f6f86));
  const home = { x: slim ? -3.6 : -7.4, y: boss ? (slim ? 2.1 : .95) : slim ? 3.4 : rows > 1 ? 2.2 : 1.5 };
  let pos = { ...home }, face = 1;

  // Oxygen cylinder.
  const tankX = slim ? 4.35 : 8.1, tankY = slim ? 3.1 : boss ? 2.5 : 2.75, tall = slim ? 2 : 2.4;
  k.zone("air", [.6, tall], [tankX, tankY, -.4]);
  box(room, [.52, tall + .2, .4], [tankX, tankY, -.2], tints.dark, .2);
  const gas = k.mesh(room, k.shape("gas", () => new THREE.PlaneGeometry(.3, 1).translate(0, .5, 0)), k.glow(tints.mint), [tankX, tankY - tall / 2, .1]), gauge = k.label(room, 1, .4, [tankX - (slim ? .1 : 0), tankY + tall / 2 + .36, .1]);
  // What the diver is looking for, or how the last cargo test was packed.
  const signW = slim ? 7.6 : boss ? 12 : 8, signH = boss ? (slim ? 2.3 : 2.75) : 1, sign = k.face(room, signW, signH, [slim ? -.9 : boss ? -.6 : 0, boss ? (slim ? 4.2 : 3.02) : slim ? 4.75 : 4.1, .2], slim ? 130 : 110);

  return {
    frame: L,
    drag: () => null,
    open: () => false,
    update(view) {
      const s = view.state, round = boss ? Math.min(s.round, level.rounds.length - 1) : 0, now = boss && s.round !== round ? { ...s, round } : s, low = boss ? level.rounds[round].low : 1, air = Math.max(0, s.air - (view.live || view.flowing ? view.frac : 0));
      for (const [i, chest] of chests.entries()) {
        const shown = s.open.includes(i), ok = boss && shown && works(level, now, i), hit = !boss && shown && level.targets.includes(level.keys[i]), live = view.over ? shown : possible(level, now, i), going = s.going?.i === i;
        chest.angle = k.ease(chest.angle, shown ? -1.9 : 0, 7);
        chest.lid.rotation.x = chest.angle;
        chest.tint.color.copy(shown ? hit ? FOUND : boss ? ok ? GOOD : BAD : OPEN : live ? SHUT : FAR);
        chest.lock.visible = !shown;
        chest.want = going ? 1.1 : 1;
        chest.warn = 0;
        chest.shine.material.color.set(hit ? 0x8a6412 : ok ? 0x0f5f52 : going ? 0x1f5f6b : 0x000000);
        chest.name.set(String(low + i), { color: shown || live ? "#fff" : "#7f9bbb", size: .86, weight: 800 });
        chest.key.set(shown ? boss ? ok ? "Works" : "Fails" : String(level.keys[i]) : "", { back: hit ? "rgba(120,84,10,.95)" : ok ? "rgba(13,77,70,.95)" : boss ? "rgba(92,20,34,.95)" : "rgba(9,24,46,.9)", color: hit ? "#ffe6a8" : "#eaf3ff", size: .68, weight: 800 });
      }
      // Swim on a shallow arc from the last chest to the next one.
      const from = s.at >= 0 ? at(s.at) : home, a = { x: from.x, y: from.y + (s.at >= 0 ? .95 : 0) };
      let goal = a;
      if (s.going) { const b = at(s.going.i), t = k.clamp((s.going.total - s.going.left + view.frac) / Math.max(.6, s.going.total - .4), 0, 1), e = t * t * (3 - 2 * t); goal = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y + .95 - a.y) * e + Math.sin(e * Math.PI) * .35 }; face = b.x >= a.x ? 1 : -1; }
      const was = pos.x;
      pos = { x: k.ease(pos.x, goal.x, 12), y: k.ease(pos.y, goal.y, 12) };
      const swim = view.flowing && s.going ? 1 : 0;
      diver.position.set(pos.x, pos.y + (k.reduced ? 0 : Math.sin(k.shared.time.value * 2.2) * .05), .9);
      diver.rotation.set(0, k.ease(diver.rotation.y, face > 0 ? 0 : Math.PI, 8), k.clamp((pos.x - was) * -face * .6, -.25, .25));
      fins.forEach((fin, i) => { fin.rotation.z = swim && !k.reduced ? Math.sin(k.clock * 13 + i * 2.4) * .45 : 0; });
      lamp.material.color.set(s.air <= 5 ? 0x7a2a34 : 0x2f6f86);
      if (view.flowing && Math.random() < k.dt * 7) k.emit(1, { x: pos.x + face * .6, y: pos.y + .4, z: .6 }, 0xa9e8ff, { speed: .2, up: 1, life: 1.9, size: .17, gravity: -.8, spread: .15 });
      gas.scale.y = Math.max(.001, tall * air / level.air);
      gas.material.color.set(air <= 5 ? 0xff5566 : air <= level.air * .4 ? tints.brass : tints.mint);
      gauge.set(Math.ceil(air) + " s", { color: air <= 5 ? "#ffa0aa" : "#dff5ff", size: .84, weight: 800 });

      if (!boss) sign.draw(s.found.join() + view.over, (ctx, w, h) => {
        k.text(ctx, "Find", w * .02, h / 2, h * .3, "#bfe3f5", "left", 700);
        const gap = Math.min(w * .21, (w * .84) / level.targets.length);
        level.targets.forEach((target, i) => {
          const done = s.found.includes(target), x = w * .16 + i * gap;
          ctx.fillStyle = done ? "rgba(23,166,141,.95)" : "rgba(255,206,84,.95)"; ctx.beginPath(); ctx.roundRect(x, h * .14, gap * .86, h * .72, 16); ctx.fill();
          k.text(ctx, (done ? "✓ " : "") + target, x + gap * .43, h * .52, h * .42, done ? "#eafff9" : "#3a2600", "center", 840);
        });
      });
      else {
        const list = level.rounds[round], last = s.going ? s.going.i : s.open.at(-1), cap = last == null ? null : list.low + last;
        sign.draw([round, cap, s.going ? "go" : "", s.clock * Number(Boolean(s.going)), view.over].join(), (ctx, w, h) => {
          ctx.fillStyle = "rgba(7,20,40,.72)"; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 20); ctx.fill();
          k.text(ctx, "List " + (round + 1) + ": move it in " + list.trips + " trips", w * .02, h * .13, h * .14, "#dff1ff", "left", 740);
          k.text(ctx, cap == null ? "Test a capacity" : "Capacity " + cap, w * .98, h * .13, h * .14, "#ffd58a", "right", 760);
          const trips = [[]];
          let load = 0;
          for (const weight of list.weights) { if (cap && load + weight > cap) { trips.push([]); load = 0; } trips.at(-1).push(weight); load += weight; }
          const lines = Math.max(list.trips + 1, 4), row = h * .74 / lines, size = cap ?? list.weights.reduce((x, y) => x + y, 0), full = w * .8, shownTrips = s.going ? Math.ceil(trips.length * (s.going.total - s.going.left + 1) / s.going.total) : trips.length;
          for (let t = 0; t < lines; t++) {
            const y = h * .24 + t * row, extra = t >= list.trips;
            if (extra && !trips[t]) continue;
            k.text(ctx, extra ? "Extra" : "Trip " + (t + 1), w * .02, y + row * .46, row * .58, extra ? "#ffa0aa" : "#a9c8e2", "left", 680);
            ctx.fillStyle = extra ? "rgba(120,30,46,.6)" : "rgba(40,80,120,.5)"; ctx.beginPath(); ctx.roundRect(w * .16, y, full, row * .84, 8); ctx.fill();
            if (cap == null && t) continue;
            let x = w * .16;
            for (const weight of t < shownTrips ? trips[t] ?? [] : []) { const part = weight / size * full; ctx.fillStyle = extra ? "#d24a5f" : "#2f9fd0"; ctx.beginPath(); ctx.roundRect(x + 1.5, y + 2, part - 3, row * .84 - 4, 6); ctx.fill(); if (part > row * .55) k.text(ctx, String(weight), x + part / 2, y + row * .45, row * .6, "#fff", "center", 760); x += part; }
          }
        });
      }
      const next = view.ghost?.going;
      k.ghosts(next && next.i !== s.going?.i && view.ghost.round === s.round ? [{ x: k.clamp(at(next.i).x, -L.w / 2 + 1.4, L.w / 2 - 1.4), y: at(next.i).y + 1.35, text: view.ghostName + ": " + (low + next.i) }] : []);
    },
    event(e) {
      if (e.type === "miss") { k.jolt(); k.emit(50, { x: pos.x, y: pos.y, z: .8 }, 0xbfeeff, { speed: 2.6, up: 3, gravity: -1, life: 1.6, size: .22 }); return; }
      if (e.i == null) return;
      const p = { ...at(e.i), z: .6 };
      if (e.type === "found") { k.emit(46, p, FOUND, { speed: 2.6, up: 2.8, gravity: 3, life: 1.2, size: .17 }); k.emit(18, p, 0x8dffe2, { speed: 2, up: 2, gravity: 1, life: 1, size: .14 }); }
      if (e.type === "open") k.emit(14, p, 0xa9e8ff, { speed: 1.1, up: 1.8, gravity: -.7, life: 1.2, size: .16 });
    },
  };
}
