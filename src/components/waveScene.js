import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { voltageAt } from "../utils/waveLab.js";

const colors = { sent: 0x5ce9cf, received: 0x89acff };
const gold = 0xffcb71;
const vector = (x, y, z) => new THREE.Vector3(x, y, z);
const xAt = t => 10 * (t - .5);
const plain = color => new THREE.MeshBasicMaterial({ color });

// A single polyline gives the tube a fast arc-length lookup even as a
// slider moves. Include every vertex in that lookup to preserve bit edges.
class WavePath extends THREE.Curve {
  constructor(points) {
    super();
    this.points = points;
    this.arcLengthDivisions = points.length - 1;
  }

  getPoint(t, target = new THREE.Vector3()) {
    const position = t * this.arcLengthDivisions;
    const i = Math.min(Math.floor(position), this.points.length - 2);
    return target.lerpVectors(this.points[i], this.points[i + 1], position - i);
  }
}

function mesh(parent, geometry, material) {
  const item = new THREE.Mesh(geometry, material);
  parent.add(item);
  return item;
}

function scope(key, label) {
  const group = new THREE.Group();
  group.userData.key = key;
  const side = key === "sent" ? 1 : -1;
  group.position.set(0, 1.76 * side, -.95 * side);
  const plate = mesh(group, new RoundedBoxGeometry(10.65, 2.92, .2, 3, .09),
    new THREE.MeshStandardMaterial({ color: 0x132544, roughness: .55 }));
  plate.position.z = -.23;
  const grid = [];
  for (let i = -5; i <= 5; i++) grid.push(vector(i, -1.3, -.1), vector(i, 1.3, -.1));
  for (const y of [-1, -.5, .5, 1]) grid.push(vector(-5, y, -.1), vector(5, y, -.1));
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grid),
    new THREE.LineBasicMaterial({ color: 0x2c4265 })));
  const axis = mesh(group, new THREE.BoxGeometry(10, .018, .02), plain(0x7790ae));
  axis.position.z = -.08;
  const needle = mesh(group, new THREE.BoxGeometry(.017, 2.58, .018), plain(gold));
  needle.position.z = .09;
  const probe = mesh(group, new THREE.SphereGeometry(.108, 24, 12), plain(gold));
  const line = mesh(group, new THREE.BufferGeometry(), plain(colors[key]));
  const fill = mesh(group, new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
    color: colors[key], transparent: true, opacity: .14, side: THREE.DoubleSide, depthWrite: false,
  }));

  function update(trace, scale) {
    const path = [];
    const curtain = [];
    let previous;
    for (const point of trace.points) {
      const p = vector(xAt(point.t), point[key] * scale, .04);
      if (previous) {
        const a = vector(previous.x, 0, previous.z);
        const b = vector(p.x, 0, p.z);
        curtain.push(a, previous, b, b, previous, p);
      }
      path.push(p);
      previous = p;
    }
    line.geometry.dispose();
    line.geometry = new THREE.TubeGeometry(new WavePath(path), 620, .037, 7);
    fill.geometry.dispose();
    fill.geometry = new THREE.BufferGeometry().setFromPoints(curtain);
  }
  return { key, label, group, update, line, probe, needle, plate };
}

export function createWaveScene(host, inspect, unavailable) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  host.classList.add("wave-view");
  const events = new AbortController();
  const { signal } = events;
  const camera = new THREE.OrthographicCamera(-6, 6, 4, -4, .1, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = .72;
  controls.maxZoom = 3.2;
  controls.minPolarAngle = 1.02;
  controls.maxPolarAngle = 1.68;
  controls.minAzimuthAngle = -.88;
  controls.maxAzimuthAngle = .88;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff4dc, 2);
  sun.position.set(-3, 6, 4);
  scene.add(new THREE.HemisphereLight(0xc6dcff, 0x354776, 1.4), sun);
  const scopes = ["sent", "received"].map(key => {
    const label = document.createElement("button");
    label.className = "pl-btn wave-label";
    label.type = "button";
    label.dataset.wave = key;
    label.setAttribute("aria-label", key === "sent" ? "Inspect sent signal" : "Inspect received signal");
    label.addEventListener("click", () => inspect(key), { signal });
    host.append(label);
    const row = scope(key, label);
    scene.add(row.group);
    return row;
  });
  const dots = Array.from({ length: 12 }, (_, i) => {
    const dot = mesh(scopes[1].group, new THREE.SphereGeometry(.09, 16, 10), plain(0xffffff));
    dot.userData.key = "sample-" + i;
    return dot;
  });
  const reference = new THREE.Line(new THREE.BufferGeometry(),
    new THREE.LineDashedMaterial({ color: gold, dashSize: .12, gapSize: .07 }));
  scopes[1].group.add(reference);
  let width, height, request, trace, scale, start, inspectedSample;
  const anchor = new THREE.Vector3();
  function render() {
    request = null;
    renderer.render(scene, camera);
    for (const { group, label } of scopes) {
      anchor.copy(group.position).add(vector(-4.04, 1.66, .05)).project(camera);
      label.hidden = Math.abs(anchor.y) > 1.06;
      label.style.left = THREE.MathUtils.clamp((1 + anchor.x) * width / 2, 60, width - 60) + "px";
      label.style.top = THREE.MathUtils.clamp((1 - anchor.y) * height / 2, 14, height - 14) + "px";
    }
  }
  function draw() {
    if (!request) request = requestAnimationFrame(render);
  }
  function resize() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(width, height, false);
    const ratio = width / height;
    camera.top = Math.max(4.24, 5.96 / ratio);
    camera.bottom = -camera.top;
    camera.right = camera.top * ratio;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    draw();
  }
  function reset() {
    camera.position.set(2.5, 4.5, 20);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  function sample(t) {
    if (!trace) return;
    const values = inspectedSample ?? voltageAt(trace.settings, t);
    for (const { key, label, needle, probe } of scopes) {
      const value = values[key];
      needle.position.x = xAt(values.t);
      probe.position.set(xAt(values.t), value * scale, .13);
      const reading = Math.abs(value) < .005 ? "0.00" : value.toFixed(2);
      label.textContent = (key === "sent" ? "Sent" : "Received") + "  " + reading + " V";
    }
    draw();
  }
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    const [hit] = ray.intersectObjects(scene.children, true).filter(item => item.object.visible);
    let part = hit?.object;
    while (part && !part.userData.key) part = part.parent;
    return part?.userData.key;
  }
  canvas.addEventListener("pointerdown", e => {
    start = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null;
  }, { signal });
  canvas.addEventListener("pointermove", e => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) start = null;
    if (!e.buttons) canvas.style.cursor = pick(e) ? "pointer" : "";
  }, { signal });
  canvas.addEventListener("pointerup", e => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 6) {
      const key = pick(e);
      if (key) inspect(key);
    }
    start = null;
  }, { signal });
  canvas.addEventListener("pointercancel", () => { start = null; }, { signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  controls.addEventListener("change", draw);
  reset();
  resize();

  return {
    reset, sample,
    update(frame, selected, step) {
      const changed = frame.trace !== trace;
      trace = frame.trace;
      scale = 1.19 / Math.max(1.5, trace.peak + trace.settings.noise);
      inspectedSample = selected?.startsWith("sample-") ? trace.samples[Number(selected.slice(7))] : null;
      reference.visible = !!frame.showReference;
      if (changed) {
        reference.geometry.dispose();
        reference.geometry = new THREE.BufferGeometry().setFromPoints(
          trace.points.map(point => vector(xAt(point.t), point.attenuated * scale, .09)));
        reference.computeLineDistances();
      }
      const focus = selected || (step === 0 ? "sent" : "received");
      for (const row of scopes) {
        if (changed) row.update(trace, scale);
        const active = focus === row.key || (row.key === "received" && focus.startsWith("sample-"));
        row.label.setAttribute("aria-pressed", String(selected === row.key));
        row.plate.material.color.set(active ? 0x193153 : 0x101e35);
        row.line.material.color.set(colors[row.key]).multiplyScalar(active ? 1.23 : .8);
      }
      dots.forEach((dot, i) => {
        const p = trace.samples[i];
        dot.visible = trace.digital && !!p;
        if (!dot.visible) return;
        dot.position.set(xAt(p.t), p.received * scale, .14);
        dot.material.color.set(selected === dot.userData.key ? gold : p.error ? 0xff605b : 0xe8f3ff);
        dot.scale.setScalar(selected === dot.userData.key ? 1.55 : 1);
      });
      if (changed) sample(.5);
      draw();
    },
    dispose() {
      events.abort();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(request);
      for (const { label } of scopes) label.remove();
      scene.traverse(part => {
        part.geometry?.dispose();
        part.material?.dispose();
      });
      host.classList.remove("wave-view");
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
