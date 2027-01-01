import * as THREE from "three";
import { SPEED, frameAt, methods, orderNow, rivalFrame, trace } from "../../utils/live/sorting.js";

const LOW = new THREE.Color(0x2b6cf6), MID = new THREE.Color(0x13b5a3), TOP = new THREE.Color(0xf6b13c), RIVAL = new THREE.Color(0x8b93c9), PIVOT = new THREE.Color(0xff5c8a);

export default function sortingScene(k, level) {
  const { room, box, tints } = k, slim = k.narrow, L = slim ? { w: 9.9, h: 10.6, y: .5 } : { w: 17.9, h: 11, y: .95 }, span = slim ? 9 : 15.6, count = Math.max(...level.loads.map(load => load.keys.length));
  const mineY = -3.1, rivalY = 1.75, tallest = { mine: 3, rival: 2.15 }, tag = id => "abcdefgh"[id];

  function lane(y, z, color, tall) {
    box(room, [span + .6, .3, 1.5], [0, y - .2, z], tints.deep, .08);
    box(room, [span + .5, .06, .06], [0, y - .04, z + .73], color, .02);
    const track = k.mesh(room, new THREE.PlaneGeometry(span, .16), k.flow(`uniform float done; uniform vec3 tint;
      void main() { float on = step(at.x, done), dash = step(.5, fract(at.x * 40.)); gl_FragColor = vec4(mix(vec3(.05, .1, .19) + dash * .025, tint, on), 1.); }`, { done: { value: 0 }, tint: { value: new THREE.Color(color) } }), [0, y - .2, z + .78]);
    const cart = new THREE.Group();
    box(cart, [.62, .3, .34], [0, .16, 0], color, .08);
    box(cart, [.26, .22, .3], [-.06, .38, 0], 0xe7eefc, .06);
    for (const x of [-.19, .19]) k.round(cart, "tyre", () => new THREE.CylinderGeometry(.1, .1, .1, 16).rotateX(Math.PI / 2), [x, 0, .15], 0x0c1729);
    room.add(cart);
    const flag = new THREE.Group();
    flag.position.set(span / 2 + .05, y - .1, z + .85);
    box(flag, [.05, 1.1, .05], [0, .5, 0], 0xe7eefc, .01);
    k.mesh(flag, new THREE.PlaneGeometry(.62, .4), k.flow("void main(){ float c = mod(floor(at.x * 5.) + floor(at.y * 3.), 2.); gl_FragColor = vec4(vec3(mix(.06, .95, c)), 1.); }"), [-.33, .84, .02]);
    room.add(flag);
    return { y, z, tall, track, cart, title: k.label(room, slim ? 5.4 : 7, .5, [-span / 2 + (slim ? 2.7 : 3.5), y + tall + (slim ? .45 : .42), z + .2]), note: k.label(room, slim ? 2.6 : 3.4, .5, [span / 2 - (slim ? 1.3 : 1.7), y + tall + (slim ? .45 : .42), z + .2]) };
  }
  const mine = lane(mineY, 0, tints.mint, tallest.mine), rival = lane(rivalY, -1.6, 0x7f8ae0, tallest.rival);
  k.floor(span + .6, mineY - .35);

  const width = span / count, bars = ["mine", "rival"].map(side => Array.from({ length: count }, () => {
    const group = new THREE.Group(), tint = k.surface(0xffffff), body = k.mesh(group, k.shape("bar", () => { const g = k.rounded(width * .82, 1, .7, .05).clone(); return g.translate(0, .5, 0); }), tint);
    room.add(group);
    return { group, body, tint, face: k.label(group, Math.max(.44, width * .8), .4, [0, .24, .4]), letter: level.stable && side === "mine" ? k.label(group, .42, .34, [0, 0, .42]) : null, x: 0, heat: -1, lift: 0, high: .1 };
  }));
  const pile = box(room, [1, .1, .1], [0, mineY + .06, .8], k.glow(0xffd58a, { transparent: true, opacity: .9 }), .02);
  pile.visible = false;

  function place(list, frame, load, y, z, tall, view, quiet, heat) {
    const top = Math.max(...load.keys), low = Math.min(...load.keys), n = load.keys.length, start = -(n - 1) / 2 * width, repeat = new Map();
    for (const key of load.keys) repeat.set(key, (repeat.get(key) ?? 0) + 1);
    list.forEach((bar, id) => {
      bar.group.visible = id < n;
      if (id >= n) return;
      const at = frame.order.indexOf(id), key = load.keys[id], part = (key - low) / Math.max(1, top - low), x = start + at * width, high = tall * (.24 + .76 * part), fresh = bar.heat !== heat;
      if (fresh) { bar.x = x; bar.heat = heat; }
      const was = bar.x;
      bar.x = k.ease(bar.x, x, 9);
      bar.high = k.ease(bar.high, high, 9);
      const active = !quiet && frame.span && at >= frame.span[0] && at <= frame.span[1];
      // A bar that is changing places rises in front of the others.
      bar.lift = k.ease(bar.lift, Math.min(1, Math.abs(was - x) / width) * .5, 12);
      bar.group.position.set(bar.x, y + bar.lift * .5, z + bar.lift);
      bar.body.scale.y = bar.high;
      if (quiet) bar.tint.color.copy(RIVAL).multiplyScalar(.55 + .45 * part);
      else bar.tint.color.copy(LOW).lerp(MID, Math.min(1, part * 2)).lerp(TOP, Math.max(0, part * 2 - 1)).multiplyScalar(frame.span && !active ? .5 : 1);
      if (!quiet && active && at === frame.pivot) bar.tint.color.copy(PIVOT);
      bar.face.set(String(key), { color: "#fff", size: slim ? .7 : .78, weight: 820 });
      if (bar.letter) {
        const same = load.keys.slice(0, id).filter(other => other === key).length;
        bar.letter.mesh.position.y = bar.high + (bar.high > 1 ? -.2 : .2);
        bar.letter.set(repeat.get(key) > 1 ? tag(same) : "", { back: "rgba(255,255,255,.92)", color: "#10203d", size: .86, weight: 850 });
      }
    });
  }

  return {
    frame: L,
    drag: () => null,
    open: () => false,
    update(view) {
      const s = view.state, heat = Math.min(s.heat, level.loads.length - 1), load = level.loads[heat], over = s.heat >= level.loads.length;
      const run = s.method && trace(load.keys, s.from, s.method), now = run ? frameAt(run, s.work) : { order: over ? s.from : orderNow(level, s), span: null }, other = over ? trace(load.keys, load.keys.map((_, i) => i), load.rival).frames.at(-1) : rivalFrame(level, s);
      place(bars[0], now, load, mine.y, mine.z, mine.tall, view, false, heat);
      place(bars[1], other, load, rival.y, rival.z, rival.tall, view, true, heat);
      pile.visible = Boolean(now.span) && !over;
      if (pile.visible) { const [lo, hi] = now.span, n = load.keys.length; pile.scale.x = Math.max(.1, (hi - lo + 1) * width - .1); pile.position.x = ((lo + hi) / 2 - (n - 1) / 2) * width; }
      const mineDone = over ? 1 : run ? k.clamp((s.work + (s.pit ? 0 : view.frac * SPEED)) / run.total, 0, 1) : 0, rivalDone = over ? 1 : k.clamp((s.lap + (s.method ? view.frac : 0)) / load.par, 0, 1);
      for (const [side, done] of [[mine, mineDone], [rival, rivalDone]]) {
        side.track.material.uniforms.done.value = done;
        side.cart.position.set(-span / 2 + .2 + done * (span - .5), side.y - .1, side.z + .95);
      }
      const last = s.races.at(-1);
      mine.title.set("You" + (s.method ? " · " + methods[s.method].name + (s.pit ? " (switching)" : "") : over ? " · " + methods[last.method].name : " · choose an algorithm"), { color: "#9ff7e5", size: .78, align: "left" });
      mine.note.set(s.method ? (mineDone >= 1 ? "Finished" : Math.round(mineDone * 100) + "%") : over ? (last.won ? "Won" : "Lost") : "Shipment " + (s.heat + 1), { color: "#dbe7fb", size: .74 });
      rival.title.set("Rival" + (s.lap || over ? " · " + methods[load.rival].name : ""), { color: "#c3c9ff", size: .78, align: "left" });
      rival.note.set(rivalDone >= 1 ? "Finished" : s.lap ? Math.round(rivalDone * 100) + "%" : "Ready", { color: "#c3c9ff", size: .74 });
      const g = view.ghost;
      k.ghosts(g?.method && (g.method !== s.method || g.heat !== s.heat) ? [{ x: slim ? 2 : 4.6, y: mineY + mine.tall + .1, text: view.ghostName + ": " + methods[g.method].name.replace("Quick, ", "") }] : []);
    },
    event(e) {
      const end = { x: span / 2 - .3, y: mineY + .5, z: 1 };
      if (e.type === "win") { k.emit(50, end, 0x8dffe2, { speed: 3, up: 2.6, gravity: 3, life: 1.1, size: .18 }); k.emit(26, end, 0xffd58a, { speed: 2.2, up: 3, gravity: 3, life: 1.1, size: .15 }); }
      if (e.type === "lose") { k.jolt(.9); k.emit(36, end, 0xff5566, { speed: 3, up: 1.5, size: .17 }); }
      if (e.type === "rival") k.emit(26, { x: span / 2 - .3, y: rivalY + .5, z: -.6 }, 0xa7b2ff, { speed: 2.4, up: 2, size: .15 });
      if (e.type === "split") k.emit(10, { x: bars[0][0].x, y: mineY + .4, z: 1 }, PIVOT, { speed: 1.6, up: 1, life: .5, size: .12 });
      if (e.type === "pick") k.emit(16, { x: -span / 2 + .3, y: mineY + .3, z: 1 }, 0x8dffe2, { speed: 1.9, up: 1.1, life: .6, size: .13 });
    },
  };
}
