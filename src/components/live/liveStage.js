import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createLabStudio, labSurface } from "../labStudio.js";
import { addStudio } from "../placementLabRenderer.js";

const { clamp, damp } = THREE.MathUtils;
export const tints = { deep: 0x1d3357, dark: 0x152541, steel: 0x425a7c, pale: 0x6c86ad, brass: 0xfaa434, mint: 0x5effda, red: 0xe0384a, ink: 0x0c1729, off: 0x1b3a55 };
const font = '"Manrope", "Segoe UI", system-ui, sans-serif';
const MINT = new THREE.Color(0x8dffe2), HOT = new THREE.Color(0xff5566), GHOST = new THREE.Color(0xa7b8ff);

// The stage shared by every live game. Actors last for the whole run and are
// pulled towards targets by springs, so a move never rebuilds the board.
export function createLiveStage(host, { onTap, onDrop, onHover, onLost, reduced }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "low-power" });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100), room = new THREE.Group();
  const studio = addStudio(scene), finish = createLabStudio(renderer, scene, camera), controller = new AbortController(), { signal } = controller;
  scene.add(room);
  const shapes = new Map(), paints = new Map(), textures = [], actors = new Map(), zones = new Map(), tags = [];
  let make = null, board = null, level = null, view = null, narrow = false, width = 0, height = 0, clock = 0, shake = 0, flash = 0, fresh = true, busy = false, drag = null, over = null, line = null, wake = () => {};
  const cam = { zoom: 1, x: 0, y: 0 }, shared = { time: { value: 0 } };

  const shape = (key, create) => { if (!shapes.has(key)) shapes.set(key, create()); return shapes.get(key); };
  const shaded = geometry => {
    const { position } = geometry.attributes, tone = [];
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox, tall = max.y - min.y || 1;
    for (let i = 0; i < position.count; i++) { const v = .5 + .54 * (position.getY(i) - min.y) / tall; tone.push(v, v, v); }
    return geometry.setAttribute("color", new THREE.Float32BufferAttribute(tone, 3));
  };
  const rounded = (w, h, d, r = .08) => shape([w, h, d, r].map(v => v.toFixed(3)).join(), () => shaded(new RoundedBoxGeometry(w, h, d, r < .03 ? 1 : 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01))));
  const paint = color => { if (!paints.has(color)) paints.set(color, labSurface({ color, vertexColors: true, roughness: .36 })); return paints.get(color); };
  const surface = (color, options) => labSurface({ color, vertexColors: true, roughness: .34, ...options });
  const glow = (color, options) => new THREE.MeshBasicMaterial({ color, ...options });
  const mesh = (parent, geometry, material, [x, y, z] = [0, 0, 0]) => {
    const part = new THREE.Mesh(geometry, typeof material === "number" ? paint(material) : material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  };
  const box = (parent, [w, h, d], at, material, r) => mesh(parent, rounded(w, h, d, r), material, at);
  const round = (parent, key, create, at, material) => mesh(parent, shape(key, () => shaded(create())), material, at);
  function text(ctx, value, x, y, size, color, align = "left", weight = 750, limit = 0) {
    ctx.font = weight + " " + size + "px " + font;
    if (limit) { const long = ctx.measureText(value).width; if (long > limit) ctx.font = weight + " " + size * limit / long + "px " + font; }
    ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillStyle = color; ctx.fillText(value, x, y);
  }
  // A canvas face that is redrawn only when its key changes.
  function face(parent, w, h, at, res = 140) {
    const c = document.createElement("canvas");
    c.width = Math.round(w * res); c.height = Math.round(h * res);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.push(texture);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    const part = mesh(parent, shape("plane" + w + "," + h, () => new THREE.PlaneGeometry(w, h)), material, at);
    part.renderOrder = 4;
    let old;
    return { mesh: part, material, draw(key, paintFace) {
      if (key === old) return;
      old = key;
      const ctx = c.getContext("2d");
      ctx.clearRect(0, 0, c.width, c.height);
      paintFace(ctx, c.width, c.height);
      texture.needsUpdate = true;
      busy = true;
    } };
  }
  // A rounded label that only needs its words and colours.
  function label(parent, w, h, at, options = {}) {
    const panel = face(parent, w, h, at, options.res);
    return { ...panel, set(value, { color = "#d9e6fb", back = "", size = .56, weight = 720, align = "center" } = {}) {
      panel.mesh.visible = value !== "";
      panel.draw([value, color, back, size].join("|"), (ctx, cw, ch) => {
        if (back) { ctx.fillStyle = back; ctx.beginPath(); ctx.roundRect(2, 2, cw - 4, ch - 4, Math.min(cw, ch) * .24); ctx.fill(); }
        String(value).split("\n").forEach((row, i, all) => text(ctx, row, align === "center" ? cw / 2 : cw * .06, ch * ((i + .5) / all.length) + ch * .02, ch * size / all.length, color, align, weight, cw * .9));
      });
    } };
  }
  const glowMap = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const ctx = c.getContext("2d"), g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.35, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const halo = (parent, w, h, at, color) => { const part = mesh(parent, shape("glow", () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color }), at); part.scale.set(w, h, 1); return part; };
  const flow = (fragment, uniforms = {}, options = {}) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, time: shared.time }, transparent: true, depthWrite: false, ...options,
    vertexShader: "varying vec2 at; void main(){ at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying vec2 at; uniform float time;" + fragment,
  });
  // Light that travels along a tube, for cables, tracks and planned links.
  function tube(color = tints.mint, radius = .045) {
    const material = flow(`uniform vec3 tint; uniform float run; uniform float rate; uniform float density;
      void main() {
        float p = fract(at.x * density - time * rate);
        p = smoothstep(.45, .95, p) * smoothstep(1., .97, p);
        gl_FragColor = vec4(mix(tint * .7, vec3(1.), p * .7), (.4 + .6 * p) * run);
      }`, { tint: { value: new THREE.Color(color) }, run: { value: 1 }, rate: { value: 1.3 }, density: { value: 5 } });
    const part = new THREE.Mesh(new THREE.BufferGeometry(), material);
    part.renderOrder = 2;
    part.frustumCulled = false;
    room.add(part);
    let old = "";
    return { mesh: part, uniforms: material.uniforms, along(points) {
      const key = points.map(p => p.map(v => v.toFixed(2)).join()).join("|");
      if (key === old) return;
      old = key;
      part.geometry.dispose();
      part.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 30, radius, 7);
    } };
  }

  // One pool of sparks, embers and splashes for the whole board.
  const POOL = 300, motes = Array.from({ length: POOL }, () => ({ life: 0 })), moteShape = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["color", 3], ["size", 1]]) moteShape.setAttribute(name, new THREE.BufferAttribute(new Float32Array(POOL * size), size));
  const moteUnit = { value: 40 };
  const cloud = new THREE.Points(moteShape, new THREE.ShaderMaterial({
    uniforms: { unit: moteUnit }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "attribute float size; attribute vec3 color; varying vec3 tint; uniform float unit; void main(){ tint = color; gl_PointSize = size * unit; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying vec3 tint; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .05, d); gl_FragColor = vec4(tint * a, a); }",
  }));
  cloud.frustumCulled = false;
  cloud.renderOrder = 9;
  scene.add(cloud);
  let moteAt = 0;
  function emit(count, at, color, { speed = 3, up = 2, life = .8, size = .2, gravity = 6, spread = .4 } = {}) {
    if (reduced) return;
    const tint = color.isColor ? color : new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const m = motes[moteAt++ % POOL], a = Math.random() * 6.283, v = speed * (.3 + .7 * Math.random());
      Object.assign(m, { x: at.x + (Math.random() - .5) * spread, y: at.y + (Math.random() - .5) * spread, z: (at.z ?? 0) + .4, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .7 + up, full: life * (.6 + .4 * Math.random()), size, gravity, color: tint });
      m.life = m.full;
    }
  }

  // id makes an actor something the player can pick up, tap or drop onto.
  function actor(id, [w, h, d], { radius = .1, color = tints.pale, body = true, material } = {}) {
    const group = new THREE.Group(), tint = material ?? surface(color);
    room.add(group);
    const hit = body ? box(group, [w, h, d], [0, 0, 0], tint, radius) : mesh(group, rounded(w, h, d, radius), new THREE.MeshBasicMaterial({ visible: false }));
    const edge = box(group, [w + .15, h + .15, d * .7], [0, 0, -d * .28], new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), radius + .03);
    edge.visible = false;
    const item = { id, group, tint, hit, edge, goal: new THREE.Vector3(), vel: new THREE.Vector3(), size: 1, want: 1, stiff: 95, tilt: 0, spin: 0, nudge: 0, placed: false, warn: 0, lean: 1,
      // Start somewhere without sliding in from the last place.
      put(x, y, z) { group.position.set(x, y, z); item.vel.set(0, 0, 0); item.placed = true; return item; },
      to(x, y, z = 0) { item.goal.set(x, y, z); return item; } };
    hit.userData.id = id;
    actors.set(id ?? Symbol(), item);
    return item;
  }
  function zone(id, [w, h], [x, y, z]) {
    const part = mesh(room, rounded(w, h, .1, .12), new THREE.MeshBasicMaterial({ visible: false }), [x, y, z]);
    const edge = box(room, [w, h, .06], [x, y, z - .05], new THREE.MeshBasicMaterial({ color: tints.mint, transparent: true, opacity: 0, depthWrite: false }), .14);
    part.userData.id = id;
    zones.set(id, { id, part, edge });
    return zones.get(id);
  }
  // Labels that show what a better strategy chose at this moment.
  function ghosts(list) {
    while (tags.length < list.length) {
      const group = new THREE.Group(), body = box(group, [2.3, .74, .16], [0, 0, 0], new THREE.MeshBasicMaterial({ color: GHOST, transparent: true, opacity: 0, depthWrite: false }), .07), words = label(group, 2.24, .7, [0, 0, .12]);
      body.renderOrder = 6; words.mesh.renderOrder = 7;
      room.add(group);
      tags.push({ group, body, words, level: 0 });
    }
    tags.forEach((tag, i) => {
      const next = list[i], goal = next ? 1 : 0;
      if (next) {
        const p = tag.group.position, snap = tag.level < .05 || reduced;
        p.set(snap ? next.x : damp(p.x, next.x, 12, kit.dt), snap ? next.y : damp(p.y, next.y, 12, kit.dt), 1.6);
        tag.words.set(next.text.length > 14 ? next.text.replace(": ", "\n") : next.text, { color: "#eef1ff", size: .6 });
      }
      tag.level = fresh || reduced ? goal : damp(tag.level, goal, 11, kit.dt);
      if (Math.abs(tag.level - goal) > .01) busy = true;
      tag.group.visible = tag.level > .02;
      tag.body.material.opacity = tag.level * .42;
      tag.words.material.opacity = tag.level;
    });
  }

  const kit = {
    THREE, room, box, mesh, round, shape, face, label, text, halo, flow, tube, emit, actor, zone, ghosts, paint, surface, glow, rounded, reduced, shared, tints, damp, clamp,
    dt: 0, color: value => new THREE.Color(value),
    get narrow() { return narrow; }, get clock() { return clock; }, get fresh() { return fresh; }, get over() { return over; }, get holding() { return drag?.moved ? drag.id : null; },
    actorOf: id => actors.get(id), stir() { busy = true; },
    // Ease a number, or jump to it when motion is reduced or the board is new.
    ease(from, to, rate = 8) { const next = fresh || reduced ? to : damp(from, to, rate, kit.dt); if (Math.abs(next - to) > .003) busy = true; else return to; return next; },
    jolt(strength = 1) { if (!reduced) { shake = Math.max(shake, strength); flash = Math.max(flash, strength); } },
    floor: (w, y) => studio.fit(w, y),
  };

  function clear() {
    board?.dispose?.();
    const keep = new Set(paints.values());
    room.traverse(part => {
      if (!part.isMesh) return;
      for (const material of [part.material].flat()) if (!keep.has(material)) material.dispose();
      part.geometry.dispose();
      if (part.isInstancedMesh) part.dispose();
    });
    textures.splice(0).forEach(texture => texture.dispose());
    shapes.forEach(geometry => geometry.dispose());
    shapes.clear(); actors.clear(); zones.clear(); tags.length = 0;
    room.clear();
  }
  function build() {
    clear();
    fresh = true; drag = null; over = null;
    line = tube(tints.mint, .05);
    line.mesh.visible = false;
    board = make(kit, level);
  }

  const ray = new THREE.Raycaster(), cursor = new THREE.Vector2(), spot = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.2);
  function aim({ clientX, clientY }) {
    const r = canvas.getBoundingClientRect();
    cursor.set(2 * (clientX - r.left) / r.width - 1, 1 - 2 * (clientY - r.top) / r.height);
    ray.setFromCamera(cursor, camera);
    return ray.ray.intersectPlane(plane, spot);
  }
  // Something being carried should not hide the place beneath it.
  function under(event, skip) {
    aim(event);
    const parts = [...actors.values()].filter(item => item.id && item !== skip && item.group.visible && item.size > .4).map(item => item.hit), found = ray.intersectObjects(parts, false)[0];
    return (found ?? ray.intersectObjects([...zones.values()].map(item => item.part), false)[0])?.object.userData.id ?? null;
  }
  const grab = id => view?.live && id ? board?.drag?.(id, view) ?? null : null;
  canvas.addEventListener("pointerdown", event => {
    if (event.button) return;
    const id = under(event), held = grab(id);
    drag = { tapped: id, id: held?.id ?? null, held: held?.actor ?? null, x: event.clientX, y: event.clientY, moved: false };
    if (drag.id) canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener("pointermove", event => {
    if (!drag?.id) { const id = view?.live && under(event); canvas.style.cursor = id ? "pointer" : ""; return; }
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) drag.moved = true;
    if (!drag.moved) return;
    canvas.style.cursor = "grabbing";
    const next = under(event, drag.held);
    if (next !== over) { over = next === drag.id ? null : next; onHover(drag.id, over); }
    drag.at = spot.clone();
    wake();
  }, { signal });
  function release(event) {
    const was = drag, target = over;
    drag = null; over = null;
    canvas.style.cursor = "";
    if (!was) return;
    wake();
    if (was.moved) { onHover(null, null); if (target && event.type === "pointerup") onDrop(was.id, target); return; }
    if (event.type === "pointerup" && was.tapped && Math.hypot(event.clientX - was.x, event.clientY - was.y) < 12) onTap(was.tapped);
  }
  canvas.addEventListener("webglcontextlost", onLost, { signal });
  canvas.addEventListener("pointerup", release, { signal });
  canvas.addEventListener("pointercancel", release, { signal });
  // Let a phone scroll the page unless the finger lands on something movable.
  canvas.addEventListener("touchstart", event => { if (grab(under(event.touches[0]))) event.preventDefault(); }, { signal, passive: false });

  function move(item, dt) {
    const { position: p } = item.group, v = item.vel, held = drag?.moved && drag.held === item && drag.at;
    if (held) item.goal.copy(drag.at);
    const stiff = held ? 260 : item.stiff, want = held ? 1.06 : item.want;
    if (fresh || reduced || !item.placed) { p.copy(item.goal); v.set(0, 0, 0); item.size = want; item.placed = true; }
    else {
      // Two half steps keep a stiff spring steady on a slow device.
      const c = 2 * Math.sqrt(stiff) * .82, step = dt / 2;
      for (let n = 0; n < 2; n++) for (const axis of ["x", "y", "z"]) { v[axis] += (stiff * (item.goal[axis] - p[axis]) - c * v[axis]) * step; p[axis] += v[axis] * step; }
      item.size = damp(item.size, want, 12, dt);
    }
    // Parts that are out of sight never keep the board awake.
    const seen = !item.hidden && (want > .02 || item.size > .02);
    if (seen && (v.lengthSq() > .0006 || Math.abs(item.size - want) > .004 || p.distanceToSquared(item.goal) > .0004)) busy = true;
    item.group.visible = item.size > .02 && !item.hidden;
    if (!item.group.visible) return;
    item.nudge = Math.max(0, item.nudge - dt * 2.4);
    if (item.nudge) busy = true;
    item.group.scale.setScalar(Math.max(.001, item.size));
    const lean = reduced ? 0 : item.lean;
    item.group.rotation.set(clamp(v.y * .018, -.3, .3) * lean, clamp(v.x * .03, -.45, .45) * lean, item.tilt + lean * clamp(-v.x * .012, -.18, .18) + (reduced ? 0 : Math.sin(clock * 46) * (item.nudge * .11 + (view.flowing ? item.warn * .03 : 0))));
    const named = item.id != null, chosen = named && view.selected === item.id, target = named && over === item.id, focus = named && view.focus === item.id;
    const strength = chosen ? .85 : target ? .6 : focus ? .5 + .35 * Math.sin(clock * 9) : item.warn > .5 ? .3 : 0;
    item.edge.visible = strength > 0;
    item.edge.material.color.copy(chosen || target ? MINT : HOT);
    item.edge.material.opacity = strength;
    if (chosen || (focus && view.flowing)) busy = true;
  }

  function render(dt, next) {
    view = next;
    if (!board || !width) return false;
    clock += dt;
    kit.dt = dt;
    busy = view.flowing;
    if (view.flowing) shared.time.value += dt * view.pace;
    board.update(view, kit);
    for (const item of actors.values()) move(item, dt);
    for (const item of zones.values()) {
      const goal = over === item.id ? .5 : board.open?.(item.id, view) ? .14 + .06 * Math.sin(clock * 5) : 0;
      item.edge.material.opacity = goal;
      item.edge.visible = goal > 0;
    }
    // A pointer being drawn by hand follows the cursor as a line of light.
    const from = drag?.moved && drag.id && !drag.held && drag.at && (actors.get(drag.id)?.group ?? zones.get(drag.id)?.part);
    line.mesh.visible = Boolean(from);
    if (from) { const a = from.position, b = drag.at; line.along([[a.x, a.y, a.z + .5], [(a.x + b.x) / 2, Math.max(a.y, b.y) + .5, 1], [b.x, b.y, 1]]); }

    const { position, color, size } = moteShape.attributes;
    motes.forEach((m, k) => {
      if (m.life > 0) {
        m.life -= dt; m.vy -= m.gravity * dt; m.x += m.vx * dt; m.y += m.vy * dt; busy = true;
        const a = Math.max(0, m.life / m.full);
        position.setXYZ(k, m.x, m.y, m.z); color.setXYZ(k, m.color.r * a, m.color.g * a, m.color.b * a); size.setX(k, m.size * (.4 + .6 * a));
      } else size.setX(k, 0);
    });
    position.needsUpdate = color.needsUpdate = size.needsUpdate = true;

    // Lean towards whatever is about to go wrong, then ease back.
    const held = view.focus && !reduced && (actors.get(view.focus)?.group.position ?? zones.get(view.focus)?.part.position), frame = board.frame;
    cam.zoom = kit.ease(cam.zoom, held ? 1.07 : 1, 3.2); cam.x = kit.ease(cam.x, held ? held.x * .06 : 0, 3.2); cam.y = kit.ease(cam.y, held ? (held.y - frame.y) * .04 : 0, 3.2);
    shake = Math.max(0, shake - dt * 1.9);
    flash = Math.max(0, flash - dt * 2.6);
    if (shake || flash) busy = true;
    const scale = Math.min(width / frame.w, height / frame.h) * cam.zoom, x = cam.x + Math.sin(clock * 61) * shake * shake * .2, y = frame.y + cam.y + Math.cos(clock * 53) * shake * shake * .16;
    camera.position.set(x + 24 * Math.sin(frame.yaw ?? .1), y + 24 * Math.tan(frame.pitch ?? .22), 24 * Math.cos(frame.yaw ?? .1));
    camera.lookAt(x, y, 0);
    camera.right = width / (2 * scale); camera.left = -camera.right; camera.top = height / (2 * scale); camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    moteUnit.value = scale * renderer.getPixelRatio();
    host.style.setProperty("--flash", flash.toFixed(3));
    finish.render();
    fresh = false;
    return busy || Boolean(drag?.moved) || Boolean(view.selected);
  }

  return {
    render,
    set wake(fn) { wake = fn; },
    load(create, nextLevel) { make = create; level = nextLevel; if (width) build(); },
    resize() {
      width = host.clientWidth; height = host.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
      renderer.setSize(width, height, false);
      const slim = width / height < 1.35;
      if (slim !== narrow || !board) { narrow = slim; if (make) build(); }
    },
    event(event) {
      if (event.type === "refuse") { const item = actors.get(event.id) ?? actors.get(view?.selected); if (item && !reduced) item.nudge = 1; return; }
      board?.event?.(event, kit);
    },
    // Screen positions, so play tests can drag real objects.
    locate(id) {
      const p = (actors.get(id)?.group.position ?? zones.get(id)?.part.position)?.clone().project(camera), r = canvas.getBoundingClientRect();
      return p && { x: r.left + (p.x + 1) * r.width / 2, y: r.top + (1 - p.y) * r.height / 2 };
    },
    dispose() { controller.abort(); clear(); paints.forEach(material => material.dispose()); moteShape.dispose(); cloud.material.dispose(); glowMap.dispose(); studio.dispose(); finish.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); },
  };
}
