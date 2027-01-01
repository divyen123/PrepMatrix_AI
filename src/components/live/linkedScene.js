import * as THREE from "three";
import { ROOM, hitSteps, missSteps } from "../../utils/live/lru.js";
import { carName, chain, stepText } from "../../utils/live/linked.js";
import { hills, rain } from "./livePieces.js";

const body = [0x2f6df0, 0x12a594, 0xe08a1e, 0x8a5cf0, 0xd9487d, 0x3a9ad9, 0x5d9c3a, 0xc2642e];
const LINK = new THREE.Color(0x5effda), LOOSE = new THREE.Color(0xff5566), PLAN = new THREE.Color(0xffb547);

export default function linkedScene(k, level) {
  const { room, box, tints } = k, cache = Boolean(level.desk), L = k.narrow ? { w: 9.8, h: 10, y: .5, span: 9 } : { w: 17.8, h: 9.9, y: .7, span: 16.6 };
  const left = -L.span / 2, right = L.span / 2, railY = -.2, yardY = -3.05;

  hills(k, L.w * 1.5, 5.6, [0, 2.3, -6], .06);
  if (level.index === 1) rain(k, L.w * 1.5, 10, [0, 2, -3], .13);
  function track(y, w, x = 0, speed = 0) {
    box(room, [w, .12, 1.9], [x, y - .78, 0], 0x1a2b49, .04);
    const ties = k.mesh(room, new THREE.PlaneGeometry(w, 1.7), k.flow(`uniform float span; uniform float rate;
      void main() { float x = at.x * span + time * rate, tie = smoothstep(.08, .14, fract(x * 2.)) * smoothstep(.56, .5, fract(x * 2.)); gl_FragColor = vec4(mix(vec3(.05, .09, .17), vec3(.25, .2, .17), tie), 1.); }`, { span: { value: w }, rate: { value: speed } }), [x, y - .71, 0]);
    ties.rotation.x = -Math.PI / 2;
    for (const side of [-1, 1]) box(room, [w, .1, .08], [x, y - .65, side * .55], 0x86a5cf, .02);
  }
  track(railY, L.w * 1.25, 0, 1.6);
  track(yardY, L.span, 0);
  k.floor(L.span + 2, yardY - .6);
  k.label(room, 2.6, .42, [left + 1.3, yardY + 1.22, -.3]).set(cache ? "Depot" : "Waiting cars", { color: "#9fb4d8", align: "left" });

  // Buffer stop, where None lives.
  const stop = new THREE.Group();
  room.add(stop);
  box(stop, [.28, 1.1, 1.3], [0, -.1, 0], tints.red, .05);
  box(stop, [.34, .24, 1.34], [0, .08, 0], 0xf3f6ff, .03);
  const none = k.label(stop, 1.1, .4, [0, .78, .3]);
  none.set("None", { color: "#ffc2c8" });
  if (!cache) k.zone("buffer", [1.3, 2.3], [right - .35, railY + .25, -.6]);
  stop.position.set(right - .25, railY, 0);

  // Crane that holds one car while its links change.
  const craneX = k.narrow ? 2.4 : 4.6, craneY = 3.1, hook = new THREE.Group();
  box(room, [k.narrow ? 4.2 : 6.2, .2, .3], [craneX, craneY + 1.15, -.6], tints.brass, .05);
  for (const side of [-1, 1]) box(room, [.16, 4.2, .2], [craneX + side * (k.narrow ? 2 : 3), craneY - .9, -1.1], 0x5a6f93, .04);
  room.add(hook);
  box(hook, [.5, .22, .4], [0, 1.02, -.5], tints.steel, .05);
  const rope = box(hook, [.05, 1, .05], [0, .5, -.45], 0xaebfda, .01), claw = k.round(hook, "claw", () => new THREE.TorusGeometry(.17, .05, 8, 18, 4.6), [0, -.05, -.4], tints.brass);
  const holds = k.label(room, 2.5, .44, [craneX + (k.narrow ? 0 : 1.6), craneY + .72, .2]);
  if (!cache) k.zone("crane", [k.narrow ? 3.7 : 4.6, 1.9], [craneX, craneY + .1, -.7]);

  const start = (cache ? level.keys : level.total) + 1;
  const wheel = (group, x, z) => { const part = k.round(group, "wheel", () => new THREE.CylinderGeometry(.2, .2, .12, 20).rotateX(Math.PI / 2), [x, -.5, z], 0x2b3d5c); k.mesh(part, k.shape("spoke", () => new THREE.BoxGeometry(.3, .05, .02)), k.glow(0xa9c0e6), [0, 0, .07]); return part; };
  const cars = Array.from({ length: start }, (_, id) => {
    const engine = !id, car = k.actor("car:" + id, [1.24, engine ? .74 : .86, .92], { color: engine ? 0xd03b4d : body[(id - 1) % body.length], radius: .1 });
    box(car.group, [1.3, .12, .84], [0, -.46, 0], 0x22314d, .03);
    car.wheels = [-.38, .38].map(x => wheel(car.group, x, .46));
    if (engine) {
      box(car.group, [.46, .62, .8], [.3, .5, 0], 0xb02c3e, .06);
      k.round(car.group, "funnel", () => new THREE.CylinderGeometry(.13, .09, .42, 16), [-.38, .55, 0], 0x22314d);
      box(car.group, [.08, .18, .3], [-.65, .02, 0], k.glow(0xffe3a0), .03);
    } else for (const x of [-.45, 0, .45]) box(car.group, [.05, .8, .03], [x, 0, .46], 0xffffff, .01).material = k.glow(0xffffff, { transparent: true, opacity: .13 });
    const name = k.label(car.group, 1.1, .7, [0, engine ? -.03 : .02, .485]);
    name.set(engine ? "Engine" : carName(id), { color: "#fff", size: engine ? .36 : .88, weight: 830 });
    return Object.assign(car, { car: id, tube: k.tube(), lean: .6 });
  });
  const plans = Array.from({ length: 5 }, () => k.tube(0xffb547, .035)), board = cache ? k.label(room, k.narrow ? 4.4 : 6, 1.05, [k.narrow ? -2.4 : -4.6, craneY + .5, 0]) : null;

  const top = id => cars[id].group.position;
  // A short coupling for neighbours, and an arc over the train for the rest.
  function path(from, to, lift) {
    const a = top(from), size = cars[from].size, b = to == null ? { x: stop.position.x, y: railY, z: 0 } : top(to), near = Math.abs(a.x - b.x) < cars[from].step * 1.3 && Math.abs(a.y - b.y) < .5 && b.x > a.x;
    if (near && !lift) return [[a.x + .58 * size, a.y - .25 * size, .55], [(a.x + b.x) / 2, a.y - .42 * size, .62], [b.x - .58 * size, b.y - .25 * size, .55]];
    const h = Math.max(a.y, b.y) + .72 + Math.min(1.3, Math.abs(a.x - b.x) * .13) + lift;
    return [[a.x + .2, a.y + .42 * size, .5], [a.x + (b.x - a.x) * .25, h, .75], [a.x + (b.x - a.x) * .75, h, .75], [b.x - .1, b.y + (to == null ? .55 : .5 * size), .5]];
  }

  return {
    frame: L,
    drag: id => !cache && id.startsWith("car:") ? { id } : null,
    open: (id, view) => view.live && Boolean(view.selected) && !cache,
    update(view) {
      const s = view.state, line = chain(s), loose = s.cars.filter(car => car.at === "line" && car.loose), count = Math.max(line.length + loose.length, cache ? ROOM + 2 : 6);
      const gap = Math.min(2.25, (L.span - 1.3) / count), fit = Math.min(1.28, gap / 1.56), yard = s.cars.filter(car => car.at === "siding" && !line.includes(car.id) || cache && car.at === "depot");
      const speed = view.flowing ? k.dt * view.pace * 6 : 0;
      for (const item of cars) {
        const car = s.cars[item.car], i = line.indexOf(item.car), free = loose.indexOf(car), wait = yard.indexOf(car), held = s.hold === item.car && i < 0;
        item.step = gap; item.warn = 0; item.tilt = 0; item.hidden = false; item.stiff = 70;
        if (held) item.to(craneX, craneY - .25, .1).want = .9;
        else if (i >= 0) item.to(left + .8 + i * gap, railY - (1 - fit) * .55, 0).want = fit;
        else if (free >= 0) { item.to(left + 1.2 + (line.length + free) * gap + (view.frac + car.loose) * .25, railY - (1 - fit) * .55 + .12, .3).want = fit; item.warn = 1; item.tilt = .05; }
        else if (wait >= 0) item.to(left + .8 + (cache ? item.car - 1 : wait) * Math.min(1.7, (L.span - 1) / (cache ? level.keys : 5)), yardY, 0).want = cache ? .78 : .92;
        else if (car.at === "lost") { item.to(right + 5, railY - 1.4, .4).want = 0; item.stiff = 9; item.tilt = -1.3; }
        else if (car.at === "away") { item.to(item.group.position.x || 0, yardY - 1.6, 0).want = 0; item.stiff = 24; }
        else { item.to(left - 2, yardY, 0).want = 0; item.hidden = true; }
        item.tint.emissive?.setRGB(free >= 0 ? .35 : 0, 0, 0);
        item.tint.color.set(item.car ? body[(item.car - 1) % body.length] : 0xd03b4d);
        if (cache && car.at === "depot") item.tint.color.lerp(k.color(0x26344d), .6);
        if (i >= 0 || free >= 0) for (const part of item.wheels) part.rotation.z -= speed;
        const linked = (i >= 0 || held || free >= 0 || (wait >= 0 && car.at === "siding" && car.next != null)) && item.size > .3;
        item.tube.mesh.visible = linked;
        if (linked) { item.tube.along(path(item.car, car.next, 0)); item.tube.uniforms.tint.value.copy(free >= 0 ? LOOSE : LINK); item.tube.uniforms.density.value = 2; }
      }
      plans.forEach((tube, i) => {
        const step = s.queue?.[i], show = Boolean(step) && step.type === "link";
        tube.mesh.visible = show;
        if (show) { tube.along(path(step.from, step.to, .28 + i * .16)); tube.uniforms.tint.value.copy(PLAN); tube.uniforms.run.value = i ? .5 : .95; }
      });
      if (view.flowing && Math.random() < k.dt * 9) { const p = top(0); k.emit(1, { x: p.x - .38, y: p.y + .85, z: 0 }, 0x9fb7da, { speed: .2, up: 1.3, life: 1.3, size: .3, gravity: -.35, spread: .12 }); }
      const held = s.hold != null, hookY = held ? craneY + .28 : craneY + .1;
      hook.position.set(craneX, k.ease(hook.position.y, hookY, 9), 0);
      rope.visible = claw.visible = true;
      holds.set(held ? "Holding " + carName(s.hold) : cache ? "Crane" : "Drop here to hold", { color: held ? "#ffd58a" : "#9fb4d8" });
      if (board) {
        const job = s.job, next = s.requests.find(r => r.at <= s.clock && r.done == null && !r.late), step = s.ran && (hitSteps[s.ran.type] ?? missSteps[s.ran.type]);
        board.set(job ? "Request " + carName(job.key) + (job.hit ? ": hit" : ": miss") + "\n" + (job.fetch ? "Fetching, " + job.fetch + " s left" : step || "Ready to link") : next ? "Request " + carName(next.key) + "\nNext in line" : view.over ? "All requests answered\n " : "Waiting for a request\n ",
          { back: job?.hit ? "rgba(13,77,70,.92)" : job ? "rgba(96,58,16,.94)" : "rgba(15,28,50,.92)", color: "#f2f6ff", size: .74, align: "left" });
      }
      const other = !cache && view.ghost?.queue[0], mine = s.queue?.[0];
      k.ghosts(other && JSON.stringify(other) !== JSON.stringify(mine) ? [{ x: k.clamp(top(other.from ?? other.car).x + 1, left + 1.3, right - 1.3), y: railY + 2.1, text: view.ghostName + ": " + stepText(other) }] : []);
    },
    event(e) {
      if (e.type === "write" && e.step?.from != null) { const p = top(e.step.from); k.emit(12, { x: p.x + .5, y: p.y, z: .6 }, LINK, { speed: 1.9, up: .9, life: .5, size: .13 }); }
      if (e.type === "lost") { const p = top(e.car); k.jolt(.9); k.emit(34, p, 0xffa257, { speed: 3.2, up: 1.7, size: .17 }); }
      if (e.type === "miss") k.jolt(.55);
      if (e.type === "order") { const p = top(e.car); k.emit(24, { x: p.x, y: p.y + .5, z: .4 }, 0x8dffe2, { speed: 1.7, up: 1.7, gravity: 2, life: 1, size: .15 }); }
    },
  };
}
