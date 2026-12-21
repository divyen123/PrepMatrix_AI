import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { addNetworkDisplay, createNetworkDevice } from "./networkDevices.js";
import { units } from "../utils/transportLab.js";

const colors = { TCP: 0x5aaeff, UDP: 0x39dcb5, lost: 0xff7567, delayed: 0xffbe57, buffered: 0xffbe57 };
const solid = color => new THREE.MeshStandardMaterial({ color, roughness: .47, metalness: .16 });
const bright = color => new THREE.MeshBasicMaterial({ color });

function box(group, size, material, x, y, z, radius = .04) {
  const geometry = new RoundedBoxGeometry(...size, 1, radius);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function position(status, slot) {
  if (status === "lost") return [0, -.53];
  if (status === "delayed") return [-1.60, 1.74];
  const start = status === "ready" ? -2.12 : 2.12;
  return [start + (slot - 1.5) * .94, .48];
}

function makeLane(protocol, label) {
  const group = new THREE.Group();
  const color = colors[protocol];
  group.userData.part = protocol;
  const depth = protocol === "TCP" ? -1 : 1;
  group.position.set(0, -depth * 1.18 - .36, depth * 2.01);
  const deck = solid(0x263955), trim = bright(color), slot = solid(0x101c32);
  box(group, [11.86, .29, 1.66], deck, 0, -.165, 0, .13);
  box(group, [11.56, .035, .035], trim, 0, -.145, .833);
  const displays = {};
  for (const side of [-1, 1]) {
    const name = side < 0 ? "sender" : "receiver";
    const id = protocol + "-" + name;
    const pc = createNetworkDevice("pc", color);
    displays[name] = addNetworkDisplay(pc);
    pc.position.x = side * 5;
    pc.rotation.y = -side * .27;
    pc.userData.part = id;
    group.add(pc);
    label(group, [pc.position.x, -.54, .92], name, id, "host").setAttribute("aria-label", protocol + " " + name);
    for (let i = 0; i < 4; i++) {
      box(group, [.87, .075, 1.05], slot, side * 2.12 + (i - 1.5) * .94, .018, 0);
    }
  }
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(.154, .27, 4), trim);
  arrow.rotation.z = -Math.PI / 2;
  arrow.position.set(.25, .09, .03);
  group.add(arrow);
  box(group, [.55, .09, .09], trim, -.11, .09, 0);
  label(group, [-5, 1.88, -.22], protocol, protocol, "protocol");
  const pieces = units.map(id => {
    const part = protocol + "-" + id;
    const piece = box(group, [.79, .79, .79], solid(color), 0, 0, 0, .092);
    piece.userData.part = part;
    const marker = box(piece, [.46, .067, .027], bright(0xffffff), 0, -.28, .398, .012);
    const button = label(piece, [0, 0, .12], id, part, "unit");
    button.setAttribute("aria-label", protocol + " block " + id);
    return { piece, marker, button, part, id };
  });
  return { group, protocol, pieces, displays };
}

export function createTransportScene(host, inspect, unavailable) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = .78;
  controls.maxZoom = 3.2;
  controls.minPolarAngle = .82;
  controls.maxPolarAngle = 1.37;
  controls.minAzimuthAngle = -.7;
  controls.maxAzimuthAngle = .7;
  controls.rotateSpeed = .52;
  const light = new THREE.DirectionalLight(0xf9fbff, 2.35);
  light.position.set(-3, 5, 4);
  const edge = new THREE.DirectionalLight(0x8fc7ff, 2.2);
  edge.position.set(4, 4, -4);
  scene.add(light, edge, new THREE.HemisphereLight(0xf3f6ff, 0x8097cc, 1.46));

  let width = 1, height = 1, request, frame, selected, start;
  const events = new AbortController();
  const { signal } = events;
  const labels = [];
  function label(parent, xyz, text, key, type) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pl-btn transport-label transport-" + type;
    button.textContent = String(text);
    button.dataset.part = key;
    button.addEventListener("click", () => inspect(key), { signal });
    host.append(button);
    labels.push({ parent, point: new THREE.Vector3(...xyz), button, key });
    return button;
  }
  const lanes = ["TCP", "UDP"].map(protocol => makeLane(protocol, label));
  scene.add(...lanes.map(lane => lane.group));
  const screen = new THREE.Vector3();
  function render() {
    request = null;
    renderer.render(scene, camera);
    for (const { parent, point, button } of labels) {
      screen.copy(point).applyMatrix4(parent.matrixWorld).project(camera);
      button.hidden = Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1;
      button.style.left = (1 + screen.x) * width / 2 + "px";
      button.style.top = (1 - screen.y) * height / 2 + "px";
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
    controls.update();
    fit();
  }
  function fit() {
    const yaw = Math.abs(Math.sin(controls.getAzimuthalAngle()));
    const tilt = Math.cos(controls.getPolarAngle());
    const span = Math.max(7.1 + yaw * tilt * 9, (12.78 + yaw * 2.4) * height / width);
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.right = camera.top * width / height;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    host.style.setProperty("--transport-size", Math.max(17, Math.min(54, height / span * camera.zoom * .64)) + "px");
    draw();
  }
  function reset() {
    camera.position.set(0, 9, 22);
    camera.zoom = 1;
    controls.target.set(0, 0, 0);
    controls.update();
    fit();
  }

  // Changes in one lane never advance the other lane's clock. A lost copy
  // is retired in place and a retransmission starts at the sender again.
  function sample(t) {
    if (!frame) return;
    for (const { pieces, protocol, displays } of lanes) {
      // The inspector previews the end of the step. The monitor updates
      // only after the flying block actually lands in its receiver slot.
      const inFlight = frame.id && t < .91;
      const readable = inFlight ? frame.beforeReadable : frame.readable;
      const complete = protocol === "TCP" ? frame.bytes === 400 : frame.datagrams.join("") === "1234";
      const delivered = complete && (!inFlight || protocol === "UDP" && frame.action === "retry");
      displays.receiver(delivered ? "✓ Received" : "Receiver", readable[protocol] || "…", delivered);
      for (const { piece, marker, id, part, button } of pieces) {
        const before = frame.before[protocol][id - 1];
        const after = frame.states[protocol][id - 1];
        const moving = id === frame.id && (protocol === "TCP" || frame.action !== "retry");
        const prior = moving && frame.action === "retry" ? { status: "ready", slot: id - 1 } : before;
        const [a, b] = position(prior.status, prior.slot);
        const [x, y] = position(after.status, after.slot);
        // Leave the rail before crossing occupied slots. The middle of a
        // paused step must keep both the moving label and its neighbors clear.
        const phase = moving ? THREE.MathUtils.smoothstep(t, .18, .73) : 1;
        const takeoff = moving ? THREE.MathUtils.smoothstep(t, .02, .24) : 1;
        const landing = moving ? THREE.MathUtils.smoothstep(t, .68, .91) : 1;
        const lost = after.status === "lost";
        const travelY = lost ? y : 1.74;
        const altitude = THREE.MathUtils.lerp(THREE.MathUtils.lerp(b, travelY, takeoff), y, landing);
        piece.position.set(THREE.MathUtils.lerp(a, x, phase), altitude, lost ? takeoff * 1.25 : 0);
        piece.rotation.z = lost ? takeoff * -.15 : 0;
        marker.visible = moving || part === selected;
        piece.material.color.set(part === selected ? 0xffcb75 : colors[after.status] ?? colors[protocol]);
        piece.material.emissive.copy(piece.material.color).multiplyScalar(part === selected ? .44 : .09);
        button.dataset.status = after.status;
      }
    }
    draw();
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pick = event => {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    ray.setFromCamera(pointer, camera);
    let part = ray.intersectObjects(lanes.map(lane => lane.group), true)[0]?.object;
    while (part && !part.userData.part) part = part.parent;
    return part?.userData.part;
  };
  canvas.addEventListener("pointerdown", event => {
    start = event.isPrimary && event.button === 0 ? [event.clientX, event.clientY] : null;
  }, { signal });
  canvas.addEventListener("pointermove", event => {
    if (!event.buttons) canvas.style.cursor = pick(event) ? "pointer" : "";
    if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) start = null;
  }, { signal });
  canvas.addEventListener("pointerup", event => {
    if (start) {
      const key = pick(event);
      if (key) inspect(key);
    }
    start = null;
  }, { signal });
  canvas.addEventListener("pointercancel", () => { start = null; }, { signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  controls.addEventListener("change", fit);
  reset();
  resize();
  return {
    update(next, key) {
      frame = next;
      selected = key;
      for (const { displays, protocol } of lanes) displays.sender(protocol + " · Send", next.message || "—");
      for (const { key: part, button } of labels) button.setAttribute("aria-pressed", String(part === selected));
    },
    sample,
    reset,
    dispose() {
      events.abort();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(request);
      const assets = new Set();
      scene.traverse(mesh => {
        if (mesh.isMesh) {
          assets.add(mesh.material);
          assets.add(mesh.geometry);
          if (mesh.material.map) assets.add(mesh.material.map);
        }
      });
      for (const asset of assets) asset.dispose();
      for (const { button } of labels) button.remove();
      canvas.remove();
      host.style.removeProperty("--transport-size");
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
