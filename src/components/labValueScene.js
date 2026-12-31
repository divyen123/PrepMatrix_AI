import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { addStudio } from "./placementLabRenderer.js";
import { createLabStudio, labSurface } from "./labStudio.js";
import { displayValue, matchCells } from "../utils/labVisualData.js";

const pitch = 1.34;
const rise = .88;
const xFor = (i, count) => (i - (count - 1) / 2) * pitch;
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;

export function fitValueCamera(camera, target, width, height, count, stack) {
  const rackHeight = stack ? Math.max(3, count) * rise : 0;
  const railWidth = stack ? 3.86 : Math.max(count, 1) * pitch + .36;
  // Move the camera with the stack's centre to preserve the user's orbit and zoom.
  const center = stack ? rackHeight / 2 : 1.62;
  camera.position.y += center - target.y;
  target.y = center;
  camera.updateMatrixWorld();

  // Project the width, height and depth of the model onto the camera's up axis.
  const axes = camera.matrixWorldInverse.elements;
  const projectedHeight = railWidth * Math.abs(axes[1]) + (stack ? rackHeight + 1.1 : 4.8) * axes[5]
    + 2.6 * Math.abs(axes[9]);
  const spanX = stack ? 5.6 : pitch * Math.max(count, 3) + 1.45;
  const spanY = Math.max(stack ? rackHeight + 2.1 : 6.15, projectedHeight);
  const scale = Math.max(1, Math.min((width - 30) / spanX, (height - 20) / spanY));
  camera.right = width / (2 * scale);
  camera.left = -camera.right;
  camera.top = height / (2 * scale);
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  return {
    rackHeight, railWidth,
    spacing: scale * camera.zoom * (stack ? rise * axes[5] : pitch * axes[0]),
    labelSize: clamp(scale * camera.zoom * .292, 10, 19),
  };
}

export function createValueScene(host, select, unavailable) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "low-power" });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);
  const floor = addStudio(scene);
  const studio = createLabStudio(renderer, scene, camera);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = true;
  controls.minZoom = .7;
  controls.maxZoom = 2.2;
  controls.minPolarAngle = .68;
  controls.maxPolarAngle = 1.53;
  controls.minAzimuthAngle = -.8;
  controls.maxAzimuthAngle = .8;
  controls.rotateSpeed = .52;
  controls.target.set(0, 1.62, 0);
  const listeners = new AbortController();
  const { signal } = listeners;
  const geometry = new Map(), materials = new Map();
  function finish(color, glow = false) {
    const id = color + "/" + glow;
    if (!materials.has(id)) materials.set(id, glow ? new THREE.MeshBasicMaterial({ color }) :
      labSurface({ color, roughness: .34, metalness: .24 }));
    return materials.get(id);
  }
  function box(parent, size, pos, color, bevel = .05, glow = false) {
    const id = size.join() + "/" + bevel;
    if (!geometry.has(id)) geometry.set(id, new RoundedBoxGeometry(...size, 2, bevel));
    const mesh = new THREE.Mesh(geometry.get(id), finish(color, glow));
    mesh.position.set(...pos);
    parent.add(mesh);
    return mesh;
  }
  const rail = new THREE.Group(), rack = new THREE.Group();
  scene.add(rail, rack);
  box(rail, [1, .25, 2.12], [0, -.385, 0], 0x142742, .084);
  box(rail, [1, .042, 1.94], [0, -.24, 0], 0x7799c5, .018);
  box(rail, [.94, .024, .018], [0, -.373, 1.064], 0x71eedb, .006, true);
  for (const side of [-1, 1]) {
    box(rack, [.105, 1, .13], [side * 1.53, .5, -.72], 0x546d99, .027);
    box(rack, [.056, .91, .014], [side * 1.53, .51, -.649], 0x67dbff, .006, true);
  }

  // Grow on demand and reuse the slots when stepping backwards or changing variables.
  const slots = [];
  function createSlot(i) {
    const socket = new THREE.Group(), column = new THREE.Group();
    scene.add(socket, column);
    box(socket, [1.28, .2, 1.93], [0, -.115, 0], 0x274065);
    box(socket, [1.13, .11, 1.25], [0, .027, -.18], 0x101f39);
    const strip = box(socket, [.84, .042, .025], [0, -.09, .963], 0x77bed7, .01, true);
    for (const sign of [-1, 1]) {
      box(socket, [.072, .055, .102], [sign * .536, .002, .783], 0x7d94b7, .015);
    }
    const body = box(column, [1.014, 1, 1.048], [0, 0, 0], 0x4261cf, .09);
    const cap = box(column, [1.023, .128, 1.06], [0, 0, 0], 0x87baff, .06);
    const seam = box(column, [.973, .046, 1.024], [0, 0, 0], 0xabeeff, .017, true);
    const plaque = box(column, [.84, .458, .063], [0, 0, .515], 0x102240, .03);
    const edge = box(column, [.038, 1, .048], [-.404, 0, .514], 0x9ae5ff, .01, true);
    const ticks = Array.from({ length: 7 }, (_, k) =>
      box(column, [k % 2 ? .095 : .16, .019, .022], [.32, .25 + k * .42, .527], 0x92bdeb, .007, true));
    const label = document.createElement("button"), tag = document.createElement("span");
    label.type = "button";
    label.className = "lv-value";
    tag.className = "lv-slot";
    tag.setAttribute("aria-hidden", "true");
    const slot = { socket, column, body, cap, seam, plaque, edge, strip, ticks, label, tag, i };
    label.addEventListener("click", () => select(i), { signal });
    label.addEventListener("pointerenter", () => hover(slot), { signal });
    label.addEventListener("pointerleave", () => hover(), { signal });
    host.append(label, tag);
    return slot;
  }

  let request = 0, width = 0, height = 0, cells = [], name = "", began = 0, disposed = false;
  let stack = false, fromCount = 0;
  const point = new THREE.Vector3();
  function project(element, x, y, z) {
    point.set(x, y, z).project(camera);
    element.style.transform = "translate(" + ((point.x + 1) * width / 2) + "px," +
      ((1 - point.y) * height / 2) + "px) translate(-50%,-50%)";
  }
  function draw(time) {
    request = 0;
    if (disposed || !width || !height) return;
    const t = reduced.matches || !began ? 1 : clamp((time - began) / 415, 0, 1);
    const k = t * t * (3 - 2 * t);
    const count = stack ? mix(fromCount, cells.length, k) : cells.length;
    const { rackHeight, railWidth, spacing, labelSize } = fitValueCamera(camera, controls.target, width, height, count, stack);
    rack.scale.y = rackHeight;
    rail.scale.x = railWidth;
    floor.fit(railWidth, 0);
    for (const s of slots) {
      if (!s.column.visible) continue;
      if (s.leaving) {
        s.column.position.set(1.4 * k, s.i * rise + .06 + .7 * k, .34 * k);
        s.column.scale.set(2.67 * (1 - k), 1 - k, 1.5 * (1 - k));
        if (t === 1) s.column.visible = false;
        continue;
      }
      const arc = Math.sin(Math.PI * k);
      const x = stack ? 0 : mix(s.fromX, s.socket.position.x, k);
      const h = mix(s.fromHeight, s.toHeight, k);
      const y = stack ? mix(s.fromY, s.i * rise + .06, k) : .08 + (s.travel ? .58 : 0) * arc;
      const z = stack ? 0 : -.19 + s.travel * arc * .97;
      s.column.position.set(x, y, z);
      s.body.position.y = h / 2;
      s.body.scale.y = h;
      s.cap.position.y = h + .042;
      s.seam.position.y = h - .048;
      s.plaque.position.y = h - .353;
      s.edge.scale.y = Math.max(.018, h - .735);
      s.edge.position.y = s.edge.scale.y / 2 + .055;
      for (const tick of s.ticks) tick.visible = !stack && tick.position.y < h - .68;
      s.label.style.fontSize = Math.min(labelSize, spacing * (stack ? .78 : s.valueFit)) + "px";
      s.tag.style.fontSize = Math.min(clamp(labelSize * .734, 9, 13), spacing * (stack ? .75 : s.tagFit)) + "px";
      project(s.label, x, y + h - .353, z + (stack ? .85 : .563));
      if (stack) project(s.tag, -1.86, s.i * rise + .42, .85);
      else project(s.tag, s.socket.position.x, -.58, 1.28);
    }
    studio.render();
    if (t < 1) invalidate();
  }
  function invalidate() {
    if (!request && !disposed) request = requestAnimationFrame(draw);
  }
  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    invalidate();
  }
  function reset() {
    // Keep even the widest output rail inside the depth range during orbit.
    camera.position.set(10, 13, 40).add(controls.target);
    camera.zoom = 1;
    controls.update();
    invalidate();
  }
  function update(next, variable, selected, pointers, asStack) {
    const sameView = name === variable && stack === asStack;
    // A loop often updates only an index. Refresh its highlight without
    // restarting the animation of the values beneath it.
    const changed = !sameView || cells.length !== next.length || (cells !== next && next.some((cell, i) =>
      cell.label !== cells[i].label || cell.height !== cells[i].height ||
      JSON.stringify(cell.value) !== JSON.stringify(cells[i].value)));
    const old = sameView ? cells : [];
    cells = next;
    if (changed) {
      if (stack !== asStack) reset();
      stack = asStack;
      fromCount = Math.abs(old.length - next.length) === 1 ? old.length : next.length;
      while (slots.length < next.length) slots.push(createSlot(slots.length));
      const prior = matchCells(old, next);
      const heights = slots.map(s => s.body.scale.y);
      const positions = slots.map(s => s.column.position.x);
      name = variable;
      began = performance.now();
      rack.visible = stack;
      rail.visible = cells.length > 0 || stack;
      for (const s of slots) {
        const i = s.i, cell = cells[i];
        s.leaving = stack && old.length === next.length + 1 && i === next.length && !prior.includes(i);
        s.column.visible = !!cell || s.leaving;
        s.socket.visible = !!cell && (!stack || i === 0);
        s.label.hidden = s.tag.hidden = !cell;
        if (!cell) continue;
        s.socket.position.x = stack ? 0 : xFor(i, cells.length);
        s.socket.scale.x = stack ? 2.9 : 1;
        s.column.scale.set(stack ? 2.67 : 1, 1, stack ? 1.5 : 1);
        const source = prior[i];
        s.fromY = (source < 0 ? i + 1 : source) * rise + .06;
        s.fromHeight = stack || source < 0 ? .72 : heights[source];
        s.fromX = source < 0 ? s.socket.position.x : positions[source];
        s.travel = source < 0 || source === i ? 0 : Math.sign(source - i);
        s.toHeight = stack ? .72 : .78 + cell.height * 2.96;
        s.label.textContent = displayValue(cell.value, 5);
        s.label.title = displayValue(cell.value, 90);
        s.label.setAttribute("aria-label", cell.label + " · " + s.label.title);
        s.tag.textContent = displayValue(cell.label, 7);
        // Leave a small gap between adjacent monospace labels on dense rails.
        s.valueFit = 1.4 / s.label.textContent.length;
        s.tagFit = 1.4 / s.tag.textContent.length;
      }
    }
    for (const s of slots) {
      const cell = cells[s.i];
      if (!cell) continue;
      const active = selected === cell.index;
      const focus = pointers.points.includes(cell.index);
      const dim = pointers.range && (cell.index < pointers.range[0] || cell.index > pointers.range[1]);
      const [tone, light] = active ? [0xf19a31, 0xffdf8e] :
        focus || cell.changed ? [0x078d94, 0x68ffe0] : dim ? [0x304467, 0x7185a2] :
        typeof cell.value === "number" && cell.value < 0 ? [0xb64c80, 0xffacce] : [0x4263cf, 0x99c8ff];
      s.body.material = finish(tone);
      s.cap.material = finish(light);
      s.seam.material = s.strip.material = s.edge.material = finish(light, true);
      s.label.setAttribute("aria-pressed", String(active));
      s.tag.style.color = "#" + light.toString(16);
    }
    invalidate();
  }
  const ray = new THREE.Raycaster();
  let down, hovered;
  function hitSlot(e) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: 2 * (e.clientX - rect.left) / rect.width - 1, y: 1 - 2 * (e.clientY - rect.top) / rect.height }, camera);
    const shown = slots.filter(s => s.column.visible && !s.leaving);
    const hit = ray.intersectObjects(shown.flatMap(s => s.socket.visible ? [s.column, s.socket] : [s.column]))[0];
    return shown.find(s => [s.socket, s.column].includes(hit?.object.parent));
  }
  function hover(slot) {
    if (slot === hovered) return;
    if (hovered) hovered.plaque.material = finish(0x102240);
    hovered = slot;
    if (slot) slot.plaque.material = finish(0x117e86);
    canvas.style.cursor = slot ? "pointer" : "";
    invalidate();
  }
  canvas.addEventListener("pointermove", e => { if (!e.buttons) hover(hitSlot(e)); }, { signal });
  canvas.addEventListener("pointerleave", () => hover(), { signal });
  canvas.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; }, { signal });
  canvas.addEventListener("pointerup", e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    select(hitSlot(e)?.i ?? null);
  }, { signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  controls.addEventListener("change", invalidate);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  reset();
  resize();
  return {
    update, reset,
    zoom(factor) { camera.zoom = clamp(camera.zoom * factor, .7, 2.2); invalidate(); },
    dispose() {
      disposed = true;
      listeners.abort();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(request);
      studio.dispose();
      floor.dispose();
      geometry.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      for (const { label, tag } of slots) {
        label.remove();
        tag.remove();
      }
    },
  };
}
