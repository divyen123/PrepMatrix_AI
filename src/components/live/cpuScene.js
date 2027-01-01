import * as THREE from "three";
import { SWITCH_COST, isLate, slack, waiting } from "../../utils/live/cpu.js";
import { rain } from "./livePieces.js";

const { smoothstep, clamp } = THREE.MathUtils;
const col = value => new THREE.Color(value);
const cool = col(0x12a594), warm = col(0xe08a1e), hot = col(0xe0384a), spent = col(0x3a3f52), WARM = col(0xffd58a), SAFE = col(0x8dffe2), BACKUP = col(0x9a6a34), DARK = col(0x0d1830);
const wide = { w: 17.9, h: 9.9, y: 1.24, core: 3.55, sky: 2.95, skyW: 17.2, rack: -2.28, rackW: 17.2 }, slim = { w: 9.7, h: 10.1, y: 1, core: 2.42, sky: 2.95, skyW: 9.4, rack: -2.28, rackW: 9.4 };
const coreY = .42;

export default function cpuScene(k, level) {
  const { room, box, tints } = k, L = k.narrow ? slim : wide;
  const names = [...new Set(level.jobs.map(job => job.district))], size = L.skyW / names.length;

  // Skyline. One small landmark stands in front of each district's towers.
  box(room, [L.skyW + .5, .3, 2.3], [0, L.sky - .16, -2.4], 0x1a2b49, .08);
  box(room, [L.skyW + .5, .05, .06], [0, L.sky - .02, -1.23], tints.steel, .02);
  k.mesh(room, new THREE.PlaneGeometry(L.skyW + .3, .13), k.flow(`
    void main() {
      float lane = step(.5, at.y), car = fract(at.x * 9. + mix(1., -1., lane) * time * .11 + lane * .37);
      float a = smoothstep(.9, .97, car) * smoothstep(1., .985, car);
      gl_FragColor = vec4(mix(vec3(1., .82, .5), vec3(1., .25, .22), lane), a * .9 + .05);
    }`), [0, L.sky + .02, -1.18]);
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, towers = [], panes = [];
  const blocks = names.map((name, i) => {
    const group = new THREE.Group(), lit = k.glow(WARM.clone()), x = (i + .5 - names.length / 2) * size;
    group.position.set(x, L.sky, -1.95);
    group.scale.setScalar(Math.min(1, size / 1.5));
    room.add(group);
    const sign = (w, h, d, px, py, pz, r = .02) => box(group, [w, h, d], [px, py, pz], lit, r), solid = (w, h, d, px, py, pz, color = 0x2a4268, r = .03) => box(group, [w, h, d], [px, py, pz], color, r);
    const round = (key, create, px, py, pz) => k.round(group, key, create, [px, py, pz], 0x35517a);
    ({
      Hospital() { solid(.7, .62, .4, 0, .31, .3, tints.pale); sign(.1, .36, .04, 0, .36, .53); sign(.36, .1, .04, 0, .36, .53); },
      Harbor() { solid(.1, .95, .1, -.2, .48, .3, tints.brass); solid(.85, .09, .1, .12, .92, .3, tints.brass); sign(.02, .3, .02, .4, .72, .3); solid(.24, .2, .2, .4, .5, .3, 0x3b62d9); },
      Metro() { round("arch", () => new THREE.TorusGeometry(.34, .07, 8, 20, Math.PI), 0, .05, .35); sign(.42, .14, .05, 0, .13, .4); },
      Airport() { solid(.12, .8, .12, 0, .4, .3, tints.pale); sign(.36, .16, .24, 0, .84, .3, .04); solid(.44, .05, .3, 0, .95, .3, tints.pale); },
      Stadium() { round("bowl", () => new THREE.TorusGeometry(.38, .13, 10, 30), 0, .16, .34).rotation.x = 1.25; for (const s of [-1, 1]) { solid(.04, .7, .04, s * .46, .35, .2, tints.steel); sign(.16, .1, .05, s * .46, .74, .24); } },
      "Water works"() { round("tank", () => new THREE.CylinderGeometry(.3, .3, .42, 22), 0, .68, .3); for (const s of [-1, 1]) solid(.06, .5, .06, s * .2, .25, .3, tints.steel); sign(.46, .05, .05, 0, .6, .61); },
      University() { solid(.84, .08, .36, 0, .04, .3, tints.pale); for (let j = -2; j <= 2; j++) sign(.06, .4, .06, j * .16, .28, .36); round("roof", () => new THREE.CylinderGeometry(0, .5, .26, 4, 1), 0, .62, .32).rotation.y = Math.PI / 4; },
      "Data center"() { solid(.86, .56, .36, 0, .28, .28, 0x253a5e); for (let j = 0; j < 4; j++) sign(.62, .035, .03, 0, .12 + j * .12, .48); },
      Market() { for (const s of [-1, 0, 1]) { solid(.25, .24, .25, s * .28, .12, .34, tints.pale); sign(.27, .06, .3, s * .28, .29, .36); } },
      Observatory() { round("drum", () => new THREE.CylinderGeometry(.3, .32, .34, 22), 0, .17, .3); round("dome", () => new THREE.SphereGeometry(.3, 22, 12, 0, 6.3, 0, 1.58), 0, .34, .3); sign(.06, .25, .05, .05, .47, .56); },
    })[name]();
    const count = size > 1.4 ? 4 : 3;
    for (let j = 0; j < count; j++) {
      const w = size * (.2 + .1 * rnd()), h = .75 + 1.55 * rnd() * (j === 1 ? 1.15 : .85), tx = x + (j + .5 - count / 2) * size * .9 / count, z = -2.55 - .5 * rnd();
      towers.push([w, h, tx, z]);
      for (let wx = -w / 2 + .09; wx < w / 2 - .05; wx += .12) for (let wy = .16; wy < h - .08; wy += .17) if (rnd() > .24) panes.push([i, tx + wx, L.sky + wy, z + .23, .55 + .45 * rnd(), rnd()]);
    }
    return { name, lit, glow: k.halo(group, size * 1.55, 3.6, [0, .75, -.9], WARM.clone()), label: k.label(group, 1.66, .44, [0, -.46 / group.scale.y, 1.02 / group.scale.z], { res: 130 }), x, level: 1, tint: WARM.clone(), flicker: 0, status: "", jobs: level.jobs.filter(job => job.district === name).map(job => job.id) };
  });
  const m = new THREE.Matrix4(), body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x22365a, roughness: .5 }), towers.length);
  towers.forEach(([w, h, x, z], i) => body.setMatrixAt(i, m.makeScale(w, h, .42).setPosition(x, L.sky + h / 2, z)));
  const windows = new THREE.InstancedMesh(new THREE.PlaneGeometry(.065, .09), new THREE.MeshBasicMaterial(), panes.length);
  panes.forEach(([, x, y, z], i) => { windows.setMatrixAt(i, m.makeTranslation(x, y, z)); windows.setColorAt(i, WARM); });
  room.add(body, windows);
  if (level.index) rain(k, L.w * 1.5, 7, [0, L.sky + 2.6, -1]);

  // Conveyor.
  const rackY = L.rack - .82;
  box(room, [L.rackW + .5, .34, 1.9], [0, rackY - .06, 0], tints.deep, .09);
  for (const side of [-1, 1]) { box(room, [L.rackW + .3, .1, .09], [0, rackY + .15, side * .82], 0x6f91bb, .03); box(room, [.3, .42, 2], [side * (L.rackW / 2 + .15), rackY, 0], tints.brass, .04); }
  const belt = k.mesh(room, new THREE.PlaneGeometry(L.rackW, 1.5), k.flow(`uniform float span;
    void main() { float x = at.x * span + time * .9 - abs(at.y - .5) * .7, a = smoothstep(.0, .05, fract(x * 1.1)) * smoothstep(.3, .25, fract(x * 1.1)); gl_FragColor = vec4(mix(vec3(.035, .07, .14), vec3(.12, .25, .42), a), 1.); }`, { span: { value: L.rackW } }), [0, rackY + .125, 0]);
  belt.rotation.x = -Math.PI / 2;
  k.floor(L.rackW + .5, L.rack - .92);

  const at = i => [(i ? 1 : -1) * L.core - .66, coreY, .46];
  const cores = [0, 1].map(i => {
    const group = new THREE.Group(), cx = (i ? 1 : -1) * L.core;
    group.position.set(cx, coreY, -.2);
    room.add(group);
    box(group, [4.35, 2.02, .62], [0, 0, 0], tints.deep, .13);
    box(group, [4.1, 1.78, .1], [0, 0, .31], tints.dark, .04);
    box(group, [2.62, 1.5, .1], [-.66, 0, .37], tints.ink, .05);
    for (let j = -7; j <= 7; j++) for (const side of [-1, 1]) box(group, [.13, .27, .2], [j * .27, side * 1.09, .02], tints.brass, .02);
    const led = k.glow(tints.off);
    for (const side of [-1, 1]) box(group, [.07, 1.24, .05], [-.66 + side * 1.42, 0, .4], led, .02);
    const fan = new THREE.Group(), ring = k.mesh(group, new THREE.TorusGeometry(.5, .05, 8, 36), k.glow(0x35517a), [1.48, -.16, .42]);
    fan.position.copy(ring.position);
    group.add(fan);
    for (let j = 0; j < 5; j++) k.mesh(fan, k.shape("blade", () => new THREE.BoxGeometry(.15, .36, .03).translate(0, .25, 0)), k.glow(0x56779f)).rotation.set(0, .5, j * Math.PI * .4, "ZYX");
    const bar = k.mesh(group, k.shape("bar", () => new THREE.PlaneGeometry(1, .075).translate(.5, 0, 0)), k.glow(tints.mint), [-1.88, -.66, .43]);
    k.zone("core:" + i, [4.5, 2.5], [cx, coreY, -.3]);
    return { led, fan, bar, plaque: k.label(group, 1.3, .36, [1.48, .66, .44]), hint: k.label(group, 2.4, .5, [-.66, 0, .45]), cable: k.tube(), cx, job: 0, spin: 0, head: 0 };
  });

  const chips = level.jobs.map(job => {
    const chip = k.actor("job:" + job.id, [2.24, 1.22, .42], { color: cool.clone() });
    for (let i = -4; i <= 4; i++) for (const side of [-1, 1]) box(chip.group, [.1, .17, .16], [i * .225, side * .655, 0], tints.brass, .02);
    return Object.assign(chip, { job, front: k.face(chip.group, 2.16, 1.14, [0, 0, .222]), heat: 0, place: "", size: 0 });
  });
  function paintChip(chip, job, due) {
    chip.front.draw([job.remaining, due].join(), (ctx, w, h) => {
      k.text(ctx, "J" + job.id, w * .05, h * .24, h * .33, "#fff", "left", 820);
      k.text(ctx, job.district, w * .95, h * .25, h * .215, "rgba(255,255,255,.86)", "right", 650, w * .6);
      k.text(ctx, job.remaining + " ms", w * .05, h * .6, h * .27, "#fff");
      k.text(ctx, due <= 0 ? "missed" : "due in " + due, w * .95, h * .61, h * .2, due <= 0 ? "#ffd2d6" : "#fff", "right", 720);
      const cell = Math.min(w * .9 / job.burst, w * .12);
      for (let i = 0; i < job.burst; i++) { ctx.fillStyle = i < job.burst - job.remaining ? "rgba(3,16,24,.5)" : "rgba(255,255,255,.92)"; ctx.beginPath(); ctx.roundRect(w * .05 + i * cell, h * .83, cell - 5, h * .085, 4); ctx.fill(); }
    });
  }

  return {
    frame: L,
    drag: (id, view) => { const job = id.startsWith("job:") && Number(id.slice(4)); return job && !view.state.plan.includes(job) ? { id, actor: k.actorOf(id) } : null; },
    open: (id, view) => Boolean(view.selected) && view.live,
    update(view) {
      const s = view.state, queue = waiting(s).sort((a, b) => a.release - b.release || a.id - b.id), gap = Math.min(2.52, L.rackW / Math.max(1, queue.length)), fit = gap / 2.52;
      for (const chip of chips) {
        const job = s.jobs[chip.job.id - 1], slot = queue.indexOf(job), core = s.plan.indexOf(job.id), due = job.deadline - s.clock;
        const place = core >= 0 ? "core" + core : slot >= 0 ? "rack" : job.done != null ? "sent" : "away";
        chip.stiff = 95;
        if (place === "rack") chip.to(-L.rackW / 2 + gap * (slot + .5), L.rack + (fit - 1) * .6 + (view.selected === chip.id ? .28 : 0), view.selected === chip.id ? .9 : .2).want = fit;
        else if (place === "away") chip.to(L.rackW / 2 + 2.6, L.rack, .2).want = 0;
        else if (place === "sent") { const b = blocks.find(block => block.name === job.district); chip.to(b.x, L.sky + .7, -1).want = 0; chip.stiff = 30; }
        else chip.to(...at(core)).want = 1;
        if (chip.place === "away" && place !== "away") { chip.put(L.rackW / 2 + 2.6, L.rack, .2); chip.size = fit; }
        if (chip.place !== place && place.startsWith("core") && !k.fresh) chip.vel.z += 7;
        chip.place = place;
        chip.hidden = place === "away";
        if (chip.hidden) continue;
        paintChip(chip, job, due);
        const spare = slack(s, job), lost = isLate(s, job);
        chip.heat = k.ease(chip.heat, place === "rack" ? clamp(1 - spare / 9, 0, 1) : job.done == null && due <= 0 ? 1 : .05, 6);
        // Cross from teal to amber quickly. The midpoint of the two is a dull grey.
        chip.tint.color.copy(cool).lerp(warm, smoothstep(chip.heat, .34, .5)).lerp(hot, smoothstep(chip.heat, .62, .9));
        if (lost) chip.tint.color.lerp(spent, .62);
        const edgy = place === "rack" && !lost ? spare : 9;
        chip.warn = edgy <= 1 ? 1 : edgy <= 2 ? .6 : 0;
        if (view.flowing && edgy <= 3 && Math.random() < k.dt * (edgy <= 1 ? 26 : 10)) { const p = chip.group.position; k.emit(1, { x: p.x + (Math.random() - .5) * 1.8, y: p.y + .55, z: p.z }, edgy <= 1 ? hot : warm, { speed: .25, up: 1.1, life: .9, size: .13, gravity: -.5, spread: .1 }); }
      }
      cores.forEach((core, i) => {
        const id = s.plan[i], was = s.cores[i], switching = id && (id === was.job ? was.switching : was.job ? SWITCH_COST : 0), working = id && !switching, job = id && s.jobs[id - 1];
        if (id !== core.job) { core.job = id; if (id) { const b = blocks.find(block => block.name === job.district), x = at(i)[0]; core.cable.along([[x, coreY + 1.15, .1], [x + (b.x - x) * .12, coreY + 1.75, .4], [b.x - (b.x - x) * .12, L.sky - .75, 0], [b.x, L.sky - .04, -1.1]]); } }
        const u = core.cable.uniforms;
        u.run.value = k.ease(u.run.value, working ? 1 : 0, 9);
        u.tint.value.set(job && s.clock >= job.deadline ? 0xff8b6b : tints.mint);
        core.spin = k.ease(core.spin, working && view.flowing ? 1 : 0, 3);
        if (core.spin > .02) core.fan.rotation.z -= core.spin * k.dt * 13 * view.pace;
        core.led.color.set(switching ? tints.brass : working ? tints.mint : tints.off);
        core.bar.scale.x = Math.max(.001, !id ? 0 : 2.44 * (switching ? view.frac : clamp((job.burst - job.remaining + (working ? view.frac : 0)) / job.burst, 0, 1)));
        core.bar.material.color.set(switching ? tints.brass : tints.mint);
        core.plaque.set(switching ? "SWITCH" : "CORE " + (i + 1), { color: switching ? "#ffc46b" : "#bcd0ee", size: .62 });
        core.hint.set(id || view.over ? "" : queue.length ? "Idle" : "Waiting", { color: "#8fa9cf" });
      });

      let relight = k.fresh;
      blocks.forEach(block => {
        const jobs = block.jobs.map(id => s.jobs[id - 1]), dark = jobs.some(job => job.done == null && s.clock >= job.deadline), late = jobs.some(job => isLate(s, job)), safe = jobs.every(job => job.done != null);
        const status = dark ? "dark" : late ? "backup" : safe ? "safe" : "lit";
        block.flicker = Math.max(0, block.flicker - k.dt);
        const was = block.level;
        block.level = k.ease(block.level, { safe: 1.1, lit: .78, backup: .34, dark: .02 }[status], 5);
        const now = block.flicker > 0 ? block.level * (Math.sin(block.flicker * 47) > -.1 ? 1.1 : .12) : block.level;
        if (block.flicker || was !== block.level || status !== block.status || k.fresh) {
          if (block.flicker) k.stir();
          block.tint.copy(status === "safe" ? SAFE : status === "backup" ? BACKUP : WARM);
          block.lit.color.copy(DARK).lerp(block.tint, clamp(now, 0, 1));
          block.glow.material.color.copy(block.tint).multiplyScalar(.5 * Math.max(0, now));
          block.now = now;
          relight = true;
        }
        block.status = status;
        const name = size < 1.5 ? block.jobs.map(id => "J" + id).join(" ") : block.name;
        block.label.set({ safe: "✓ ", dark: "✕ ", backup: "", lit: "" }[status] + name, { size: size < 1.5 ? .66 : .52,
          back: { safe: "rgba(13,77,70,.92)", dark: "rgba(92,20,34,.95)", backup: "rgba(82,54,22,.92)", lit: "rgba(15,28,50,.92)" }[status], color: { safe: "#8ff5df", dark: "#ffb3bb", backup: "#ffcf8f", lit: "#d9e6fb" }[status] });
      });
      if (relight) {
        const c = new THREE.Color();
        panes.forEach(([i, , , , bright, order], j) => { const b = blocks[i]; windows.setColorAt(j, c.copy(DARK).lerp(b.tint, clamp(b.now * 1.7 - order * .6, 0, 1) * bright)); });
        windows.instanceColor.needsUpdate = true;
      }
      k.ghosts(view.ghost && !level.policyDesk ? view.ghost.plan.flatMap((id, i) => id && id !== s.plan[i] ? [{ x: cores[i].cx, y: coreY + 1.73, text: view.ghostName + ": J" + id }] : []) : []);
    },
    event(e) {
      const job = level.jobs[e.job - 1], block = job && blocks.find(b => b.name === job.district);
      if (e.type === "assign") { const [x, y, z] = at(e.core); return k.emit(12, { x, y, z }, SAFE, { speed: 2.1, up: .2, gravity: 0, life: .45, size: .12, spread: 1.4 }); }
      if (!block) return;
      const spot = { x: block.x, y: L.sky + .8, z: -1 };
      if (e.type === "miss") { block.flicker = k.reduced ? 0 : .85; k.jolt(); k.emit(54, spot, hot, { speed: 3.4, up: 1.8, size: .19 }); k.emit(20, spot, WARM, { speed: 2.2, up: 2.6, size: .13, life: 1.1 }); }
      else if (e.safe) k.emit(30, spot, SAFE, { speed: 1.7, up: 1.5, gravity: 1.6, life: 1.1, size: .15 });
    },
  };
}
