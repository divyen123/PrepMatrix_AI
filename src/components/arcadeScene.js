import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createLabStudio, labSurface } from "./labStudio.js";

// Orthographic projection in CSS pixels keeps the raised game pieces aligned
// with the keyboard controls, including after resizing or browser zoom.
export function createArcadeScene(host, map, { shape, color }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "low-power" });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,1,2400);
  camera.position.z = 1100;
  const studio = createLabStudio(renderer, scene, camera);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden","true");
  host.prepend(canvas);
  scene.add(new THREE.HemisphereLight(0xe8f4ff,0x90a7ee,1.42));
  for (const [tint,x,y,z,power] of [[0xffffff,-3,6,4,2.3],[0xabc8ff,4,1,-1,2.1],[color,-3,2,-5,1.9]]) {
    const light = new THREE.DirectionalLight(tint,power);
    light.position.set(x,y,z);
    scene.add(light);
  }

  const sides = shape === "hex" ? 6 : 48;
  const geometry = shape === "square" ? new RoundedBoxGeometry(1,.21,1,2,.095) :
    new THREE.CylinderGeometry(.5,.5,.21,sides);
  if (shape === "hex") geometry.rotateY(Math.PI / 6);
  const materials = new Map();
  function material(tint, bright = false) {
    const key = tint + "/" + bright;
    if (!materials.has(key)) materials.set(key, bright ? new THREE.MeshBasicMaterial({ color: tint }) :
      labSurface({ color: tint, metalness: .17, roughness: .51 }));
    return materials.get(key);
  }
  function piece() {
    const group = new THREE.Group();
    group.rotation.x = Math.PI / 2 - .48;
    function layer(y, width, height, tint) {
      const part = new THREE.Mesh(geometry, material(tint));
      part.position.y = y;
      part.scale.set(width,height/.21,width);
      group.add(part);
      return part;
    }
    layer(-.19,1.02,.17,"#101d36");
    const belt = layer(-.12,1.024,.042,color);
    layer(-.066,1.02,.086,"#243958");
    const rim = layer(-.012,1.012,.047,color);
    const cap = layer(.016,.93,.056,"#324368");
    scene.add(group);
    return { group, belt, rim, cap };
  }

  const pool = [];
  let frame = 0, width = 0, height = 0, size = 0, latest, disposed = false;
  function draw(time) {
    frame = 0;
    if (disposed || !width || !height) return;
    let animating = false;
    for (const item of pool) {
      if (!item.group.visible) continue;
      const t = reduced.matches ? 1 : THREE.MathUtils.clamp((time - item.changed) / 320, 0, 1);
      const lift = Math.sin(t * Math.PI);
      const s = size * (.94 + lift * .075);
      item.group.scale.set(s,s,s);
      let dx = 0, dy = 0;
      if (item.flight) {
        // Heap jobs keep their identity when they trade places. Opposing
        // arcs separate the two labels while the keyboard targets stay put.
        const { x, y, label } = item.flight;
        const remaining = 1 - t*t*(3-2*t);
        dx = x * remaining + Math.sign(y) * size * .66 * lift;
        dy = y * remaining;
        label.style.translate = t < 1 ? dx + "px " + dy + "px" : "";
        if (t === 1) item.flight = null;
      }
      item.group.position.set(item.x + dx,item.y - dy + lift * size * .07,lift * size);
      if (t < 1) animating = true;
    }
    studio.render();
    host.dataset.rendered = "true";
    if (animating) frame = requestAnimationFrame(draw);
  }
  function update(data) {
    if (disposed) return;
    const previous = host.dataset.board === "heap" && latest?.nodes;
    latest = data;
    const { nodes, target, error } = data;
    const left = map.offsetLeft, top = map.offsetTop;
    const w = map.offsetWidth, h = map.offsetHeight;
    const controls = map.querySelectorAll("button");
    size = controls[0]?.offsetWidth || 44;
    for (let i = nodes.length; i < pool.length; i++) pool[i].group.visible = false;
    nodes.forEach((n,i) => {
      const item = pool[i] ??= piece();
      item.group.visible = true;
      const light = n.id === error ? "#ff7b8b" : n.id === target ? "#ffd166" :
        n.active ? color : n.done ? "#68f1cc" : n.empty ? "#6a86ad" : "#9cbfff";
      const stamp = n.label + light;
      if (stamp !== item.stamp) {
        item.changed = performance.now();
        if (item.flight) item.flight.label.style.translate = "";
        const from = previous && previous.find(node => node.label === n.label);
        item.flight = from && from.id !== n.id && !reduced.matches ? {
          x: (from.x - n.x) * w / 100, y: (from.y - n.y) * h / 100,
          label: controls[i].querySelector("b"),
        } : null;
      }
      item.stamp = stamp;
      item.x = left + n.x * w / 100 - width / 2;
      item.y = height / 2 - top - n.y * h / 100;
      item.cap.material = material(n.active ? color : n.done ? "#115760" : n.empty ? "#132344" : "#294789");
      item.belt.material = item.rim.material = material(light,true);
    });
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    renderer.setSize(width,height,false);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
    if (latest) update(latest);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  observer.observe(map);
  resize();
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    cancelAnimationFrame(frame);
    canvas.removeEventListener("webglcontextlost",dispose);
    for (const item of pool) if (item.flight) item.flight.label.style.translate = "";
    delete host.dataset.rendered;
    studio.dispose();
    geometry.dispose();
    materials.forEach(m => m.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  canvas.addEventListener("webglcontextlost",dispose);
  return { update, dispose };
}
