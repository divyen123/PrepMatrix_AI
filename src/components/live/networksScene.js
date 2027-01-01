import * as THREE from "three";
import { BUFFER, PIPE, WINDOW, baseOf, cable, routeNames, sparking } from "../../utils/live/networks.js";
import { hills, rain } from "./livePieces.js";

const MINT = new THREE.Color(0x5effda), AMBER = new THREE.Color(0xffb547), RED = new THREE.Color(0xff4d60), BLUE = new THREE.Color(0x8fb7ff), DIM = new THREE.Color(0x22324f);

export default function networksScene(k, level) {
  const { room, box, tints } = k, count = level.cables.length, L = k.narrow ? { w: 9.8, h: 10.4, y: .35 } : { w: 17.8, h: 9.9, y: .55 }, endX = k.narrow ? 3.9 : 7.3, routerW = k.narrow ? 3 : 4;
  const rowY = r => count === 1 ? 1 : count === 2 ? 2.35 - r * 2.7 : 3.15 - r * 2.05, scale = k.narrow ? .8 : 1;
  hills(k, L.w * 1.5, 5, [0, 2.4, -7], .015);
  rain(k, L.w * 1.5, 12, [0, 1.6, -4], .14 + .05 * level.index);

  function mast(x, name, color) {
    const group = new THREE.Group();
    group.position.set(x, .1, 0);
    group.scale.setScalar(scale);
    room.add(group);
    box(group, [1.5, 1.5, .9], [0, 0, 0], tints.deep, .12);
    for (let i = 0; i < 4; i++) box(group, [1.1, .07, .04], [0, .42 - i * .27, .47], k.glow(i % 2 ? 0x2c8f86 : 0x3c62a8), .02);
    box(group, [.14, 1.5, .14], [0, 1.45, 0], tints.steel, .04);
    const lamp = k.glow(color);
    k.mesh(group, k.shape("lamp", () => new THREE.SphereGeometry(.17, 18, 12)), lamp, [0, 2.3, 0]);
    k.halo(group, 2.2, 2.2, [0, 2.3, -.3], new THREE.Color(color).multiplyScalar(.5));
    k.label(group, 1.9, .46, [0, -1.08, .3]).set(name, { color: "#dbe7fb" });
    return { lamp, note: k.label(group, 1.9, .46, [0, 3, .3]) };
  }
  const sender = mast(-endX, "Sender", tints.mint), receiver = mast(endX, "Receiver", 0x8fb7ff);

  const routers = level.cables.map((_, r) => {
    const y = rowY(r), item = k.actor("router:" + r, [routerW, 1.16, .6], { color: tints.deep, radius: .13 });
    item.to(0, y, 0);
    item.lean = 0;
    box(item.group, [routerW - .3, .5, .08], [0, .16, .3], tints.ink, .05);
    const cell = (routerW - .5) / BUFFER;
    const cells = Array.from({ length: BUFFER }, (_, i) => box(item.group, [cell * .76, .36, .08], [-(routerW - .5) / 2 + cell * (BUFFER - i - .5), .16, .37], k.glow(DIM.clone()), .04));
    const name = k.label(item.group, routerW - .3, .32, [0, -.33, .32]);
    const inPath = [[-endX + .7, .1, 0], [-endX + 1.5 * scale, .1 + (y - .1) * .25, .1], [-routerW / 2 - 1 * scale, y, .1], [-routerW / 2, y, .1]], outPath = [[routerW / 2, y, .1], [routerW / 2 + 1 * scale, y, .1], [endX - 1.5 * scale, .1 + (y - .1) * .25, .1], [endX - .7, .1, 0]];
    const feed = k.tube(0x4f8dff, .05), line = k.tube(tints.mint, .08);
    feed.along(inPath); line.along(outPath);
    const curve = points => new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    return { item, cells, name, feed, line, y, inCurve: curve(inPath), outCurve: curve(outPath), out: k.label(room, 1.7, .5, [(routerW / 2 + endX) / 2 - (k.narrow ? .1 : .4), y + (count === 1 ? .55 : .48), .6]) };
  });
  const size = .24 * (k.narrow ? .85 : 1), packets = new THREE.InstancedMesh(k.rounded(size * 1.35, size, size, .05), new THREE.MeshBasicMaterial(), 120);
  packets.frustumCulled = false;
  room.add(packets);

  // Every packet has a light on the wall, so a gap in the sequence is plain.
  const wallW = k.narrow ? 9 : 14, wallY = k.narrow ? -3.5 : -3.3;
  box(room, [wallW + .4, 1.5, .3], [0, wallY, -.2], tints.deep, .1);
  const wall = k.face(room, wallW, 1.3, [0, wallY, 0], 110);
  k.floor(wallW, wallY - .75);
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color();

  return {
    frame: L,
    drag: () => null,
    open: () => false,
    update(view) {
      const s = view.state, t = s.clock + view.frac, base = baseOf(s);
      let used = 0;
      const place = (point, color) => { if (used >= 120) return; packets.setMatrixAt(used, m.makeTranslation(point.x, point.y, point.z + .2)); packets.setColorAt(used++, color); };
      routers.forEach((router, r) => {
        const speed = cable(level, s.clock, r), held = s.buffers[r].length, spark = sparking(level, s.clock, r), flying = s.flight.filter(p => p.route === r);
        // Packets sent together spread out along the cable instead of stacking.
        flying.forEach((p, i) => { const along = k.clamp((t - (p.at - PIPE)) / PIPE - (flying.filter((q, j) => j < i && q.at === p.at).length) * .07, 0, 1); place(router.inCurve.getPoint(along, v), c.copy(BLUE)); });
        if (view.flowing || view.frac) for (let i = 0; i < s.passed[r]; i++) { const along = view.frac * 1.15 - i * .07; if (along > 0 && along < 1) place(router.outCurve.getPoint(along, v), c.copy(MINT)); }
        router.cells.forEach((cell, i) => cell.material.color.copy(i < held ? (held >= BUFFER - 1 ? RED : held >= BUFFER / 2 ? AMBER : MINT) : DIM));
        router.item.warn = held >= BUFFER ? 1 : 0;
        const mine = s.route === r;
        router.item.tint.color.set(mine && count > 1 ? 0x21506b : tints.deep);
        router.name.set(routeNames[r] + " router" + (s.jam[r] ? ", half speed" : ""), { color: s.jam[r] ? "#ffb3bb" : mine ? "#9ff7e5" : "#9fb4d8", size: .8 });
        router.out.set(speed ? speed + " / s" : "Cable down", { back: !speed ? "rgba(92,20,34,.95)" : spark ? "rgba(96,58,16,.95)" : "rgba(12,24,44,.88)", color: !speed ? "#ffb3bb" : spark ? "#ffd58a" : "#d9e6fb", size: .6 });
        const u = router.line.uniforms;
        u.run.value = k.ease(u.run.value, speed ? .3 + speed * .14 : .12, 7);
        u.rate.value = .4 + speed * .28;
        u.tint.value.copy(speed ? spark ? AMBER : MINT : RED);
        router.feed.uniforms.run.value = k.ease(router.feed.uniforms.run.value, mine && s.rate ? .8 : .2, 7);
        if (view.flowing && (!speed || spark) && Math.random() < k.dt * (speed ? 14 : 7)) k.emit(4, router.outCurve.getPoint(.15 + .7 * Math.random(), v), speed ? AMBER : RED, { speed: 2, up: 1.2, life: .5, size: .12, spread: .1 });
      });
      packets.count = used;
      packets.instanceMatrix.needsUpdate = true;
      if (packets.instanceColor) packets.instanceColor.needsUpdate = true;
      sender.lamp.color.copy(s.rate ? MINT : DIM);
      sender.note.set(s.rate ? s.rate + " / s" : "Paused", { back: "rgba(12,24,44,.88)", color: s.rate ? "#9ff7e5" : "#ffd58a", size: .62 });
      receiver.note.set(s.got.filter(Boolean).length + " in", { back: "rgba(12,24,44,.88)", color: "#cfe0ff", size: .62 });
      const way = new Set([...s.flight.map(p => p.seq), ...s.buffers.flat()]), missing = new Set([...s.lost, ...s.resend]);
      wall.draw([s.got.map(Number).join(""), [...way].join(), [...missing].join(), base].join("|"), (ctx, w, h) => {
        const cols = k.narrow ? 30 : 45, rows = Math.ceil(level.packets / cols), cw = (w - 24) / cols, ch = (h - 52) / rows;
        k.text(ctx, "Packets received", 14, 20, 25, "#b9cbe9", "left", 700);
        k.text(ctx, missing.size ? missing.size + " missing" : "No gaps", w - 14, 20, 25, missing.size ? "#ffa7b0" : "#8ff5df", "right", 700);
        for (let i = 0; i < level.packets; i++) {
          const x = 12 + (i % cols) * cw, y = 44 + Math.floor(i / cols) * ch;
          ctx.fillStyle = s.got[i] ? i < base ? "#4fe3c8" : "#2c8f86" : missing.has(i) ? "#ff4d60" : way.has(i) ? "#6f9be8" : level.manual && i < base + WINDOW ? "#2c405f" : "#17243b";
          ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, cw - 3, ch - 3, 4); ctx.fill();
        }
      });
      const g = view.ghost;
      k.ghosts(g && (g.rate !== s.rate || g.route !== s.route) ? [{ x: -endX + (k.narrow ? 1.1 : 1.3), y: 3.75, text: view.ghostName + ": " + g.rate + " / s" + (count > 1 ? " " + routeNames[g.route] : "") }] : []);
    },
    event(e) {
      if (e.type === "burst") { const at = { x: -routerW / 2 + .3, y: routers[e.route].y + .2, z: .3 }; k.jolt(Math.min(1, .35 + e.count * .12)); k.emit(14 * e.count, at, RED, { speed: 3.6, up: 2, size: .17 }); k.emit(5 * e.count, at, BLUE, { speed: 2.4, up: 2.4, size: .14, life: 1 }); }
      if (e.type === "cable") k.emit(e.dead ? 40 : 16, routers[e.route].outCurve.getPoint(.5), e.up ? MINT : e.dead ? RED : AMBER, { speed: 2.8, up: 1.5, size: .15, spread: 1.2 });
      if (e.type === "route") k.emit(14, { x: -routerW / 2, y: routers[e.route].y, z: .3 }, MINT, { speed: 1.9, up: .3, gravity: 0, life: .5, size: .13 });
    },
  };
}
