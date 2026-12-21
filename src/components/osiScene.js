import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { OSI_LAYERS } from "../utils/osiLab.js";

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const basic = color => new THREE.MeshBasicMaterial({ color });
const tier = n => (n - 4) * .88;
const slot = (left, n) => left ? 7 - n : 6 + n;

function mesh(parent, shape, material, x, y, z) {
  const obj = new THREE.Mesh(shape, material);
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}

function createStack(scene, host, side, inspect) {
  const left = side === -1;
  const group = new THREE.Group();
  group.position.x = 2.48 * side;
  scene.add(group);
  const heading = document.createElement("span");
  heading.className = "osi-heading";
  heading.textContent = left ? "PC A · Sender" : "PC B · Receiver";
  host.append(heading);
  const plates = OSI_LAYERS.map(({ name, color }, i) => {
    const n = 7 - i;
    const block = new THREE.Group();
    block.position.y = tier(n);
    group.add(block);
    const glass = new THREE.MeshStandardMaterial({
      color, transparent: true, opacity: .38, roughness: .24, depthWrite: false,
    });
    const panel = mesh(block, new RoundedBoxGeometry(3.16, .6, 1.38, 3, .09), glass, 0, 0, 0);
    panel.userData.step = slot(left, n);
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.09, .54, 1.31)),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: .42 }),
    );
    block.add(outline);
    const face = mesh(block, new RoundedBoxGeometry(3.06, .52, .04, 2, .02),
      basic(0x122139), 0, 0, .688);
    face.userData.step = panel.userData.step;
    mesh(block, new THREE.BoxGeometry(.07, .42, .04), basic(color), 1.43 * -side, 0, .71);
    const tag = document.createElement("button");
    tag.type = "button";
    tag.className = "pl-btn osi-tag";
    tag.style.setProperty("--layer", color);
    tag.setAttribute("aria-label", (left ? "Sender " : "Receiver ") + name);
    const number = document.createElement("b");
    number.textContent = n;
    tag.append(number, name);
    tag.onclick = () => inspect(null, panel.userData.step);
    host.append(tag);
    return { block, panel, tag, face, outline, n };
  });
  return { plates, heading, group, left };
}

export function createOsiScene(host, inspect, unavailable) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.prepend(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 70);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = .75;
  controls.maxZoom = 2.3;
  controls.minPolarAngle = .91;
  controls.maxPolarAngle = 1.78;
  controls.minAzimuthAngle = -.72;
  controls.maxAzimuthAngle = .72;
  controls.rotateSpeed = .52;
  const light = new THREE.DirectionalLight(0xffffff, 2.4);
  light.position.set(-2, 6, 4);
  scene.add(light, new THREE.HemisphereLight(0xf1ffff, 0x6894ee, 1.72));
  const stacks = [-1, 1].map(side => createStack(scene, host, side, inspect));
  const lane = .51;
  const rail = [-lane, lane].map(x => {
    const column = mesh(scene, new THREE.CylinderGeometry(.028, .028, 5.28), basic(0x466281), x, 0, 0);
    for (const dir of [-1, 1]) {
      const arrow = mesh(scene, new THREE.ConeGeometry(.118, .22, 16), basic(0x80e8de), x, dir * 1.32, 0);
      if (x < 0) arrow.rotation.z = Math.PI;
    }
    return column;
  });
  const link = mesh(scene, new THREE.CylinderGeometry(.036, .036, lane * 2), basic(0x688caa), 0, tier(1), 0);
  link.rotation.z = Math.PI / 2;
  const token = new THREE.Group();
  // Each colored rim is an extra wrapper around the same message.
  // Keep the envelope facing the camera, including while crossing the wire.
  const box = mesh(token, new RoundedBoxGeometry(.39, .29, .14, 2, .042), basic(0xffce72), 0, 0, 0);
  for (const side of [-1,1]) {
    const line = mesh(token, new THREE.BoxGeometry(.207, .029, .017), basic(0x7c3d05), side * .075, .035, .077);
    line.rotation.z = side * .62;
  }
  const wrappers = [4,3,2].map((layer, i) => {
    const panel = mesh(token, new RoundedBoxGeometry(.49 + i * .11, .39 + i * .11, .08, 2, .037),
      basic(OSI_LAYERS[7-layer].color), 0, 0, -.11 - i * .09);
    return { panel, layer };
  });
  mesh(token, new THREE.SphereGeometry(.35, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xffb44d, opacity: .17, transparent: true, depthWrite: false }), 0, 0, 0);
  scene.add(token);

  const p = vec(0,0,0);
  let frame, width, height, request = 0;
  function place(el, position) {
    p.copy(position).project(camera);
    el.hidden = Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
    el.style.left = (p.x + 1) * width / 2 + "px";
    el.style.top = (1 - p.y) * height / 2 + "px";
  }
  function render() {
    request = 0;
    token.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    for (const { heading, group, plates } of stacks) {
      place(heading, p.set(group.position.x, 3.42, 0));
      for (const { tag, face } of plates) {
        face.getWorldPosition(p);
        place(tag, p);
      }
    }
  }
  function draw() {
    if (!request) request = requestAnimationFrame(render);
  }
  function resize() {
    width = host.clientWidth || 1;
    height = host.clientHeight || 1;
    const span = Math.max(7.85, 9.26 * height / width);
    const scale = height / span;
    host.style.setProperty("--osi-font", Math.min(15, Math.max(10, .275 * scale)) + "px");
    host.style.setProperty("--osi-height", Math.min(36, Math.max(18, .50 * scale)) + "px");
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(width, height, false);
    camera.top = span / 2;
    camera.right = camera.top * width / height;
    camera.bottom = -camera.top;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    draw();
  }
  function reset() {
    camera.position.set(2, 3.5, 20);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  }
  function update(next, selected) {
    frame = next;
    for (const { plates, heading, left } of stacks) {
      heading.dataset.active = String(frame.sending === left);
      if (!left) {
        heading.dataset.received = String(frame.delivered);
        heading.textContent = frame.delivered ? "✓ PC B · " + (frame.text || "Empty message") : "PC B · Receiver";
      }
      for (const { block, panel, face, tag, n, outline } of plates) {
        const active = frame.sending === left && frame.number === n;
        tag.setAttribute("aria-pressed", String(active));
        block.position.z = active ? .27 : 0;
        panel.material.opacity = active ? .92 : .36;
        outline.material.opacity = active ? 1 : .38;
        face.material.color.set(active ? frame.layer.color : 0x122139);
      }
    }
    const field = frame.fields.find(part => part.label === selected);
    for (const { panel, layer } of wrappers) {
      panel.material.color.set(field?.layer === layer ? 0xffffff : OSI_LAYERS[7-layer].color);
    }
    box.material.color.set(frame.delivered ? 0x76fac6 : field?.layer === 7 ? 0xffffff : 0xffce72);
    rail.forEach((part, i) => part.material.color.set((i === 0) === frame.sending ? 0x4fc5b8 : 0x47617a));
    link.material.color.set(frame.number === 1 ? 0xffbf70 : 0x688caa);
    draw();
  }
  function sample(t) {
    if (!frame) return;
    const { sending, number } = frame;
    const travel = THREE.MathUtils.smoothstep(t, 0, 1);
    const x = sending ? -lane : lane;
    // Each step straddles its layer. At the physical layer the two halves
    // meet at the cable midpoint, so motion stays continuous on playback.
    let start = vec(x, tier(number) + .44, 0);
    let end = vec(x, tier(number) - .44, 0);
    if (number === 7) start.y = tier(7);
    if (number === 1) end.set(0, tier(1), 0);
    if (!sending) [start, end] = [end, start];
    token.position.lerpVectors(start, end, travel);
    if (number === 1) {
      token.position.x = x * (sending ? 1 - Math.max(0, travel * 2 - 1) : Math.min(1, travel * 2));
      token.position.y = tier(1) + .44 * Math.max(0, sending ? 1 - travel * 2 : 2 * travel - 1);
    }
    for (const { panel, layer } of wrappers) {
      const change = sending ? THREE.MathUtils.smoothstep(t, .08, .48) : THREE.MathUtils.smoothstep(t, .52, .92);
      const progress = sending ? change : 1 - change;
      const scale = layer === number ? progress : Number(layer > number);
      panel.visible = scale > 0;
      panel.scale.setScalar(scale);
    }
    draw();
  }

  const ray = new THREE.Raycaster();
  const events = new AbortController();
  const { signal } = events;
  let down;
  canvas.addEventListener("pointerdown", e => { down = e.button ? null : e; }, { signal });
  canvas.addEventListener("pointerup", e => {
    if (!down || Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 5) return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera({
      x: (e.clientX - rect.left) / rect.width * 2 - 1,
      y: 1 - (e.clientY - rect.top) / rect.height * 2,
    }, camera);
    const hit = ray.intersectObjects(stacks.map(s => s.group), true).find(hit => hit.object.userData.step != null);
    if (hit) inspect(null, hit.object.userData.step);
    down = null;
  }, { signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  controls.addEventListener("change", draw);
  reset();
  resize();
  return {
    update, sample, reset,
    dispose() {
      events.abort();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(request);
      scene.traverse(object => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
