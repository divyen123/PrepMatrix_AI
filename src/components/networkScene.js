import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { addNetworkDisplay, createNetworkDevice } from "./networkDevices.js";

const active = 0x47efcf, gold = 0xffbe52;
const colors = { pc: 0x69baff, switch: 0x49dace, router: 0x978cff };
const unlit = color => new THREE.MeshBasicMaterial({ color });
const point = (x, y, z) => new THREE.Vector3(x, y, z);

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

function bridge(parent, a, b, radius, material) {
  const axis = b.clone().sub(a);
  const rod = mesh(parent, new THREE.CylinderGeometry(radius, radius, axis.length(), 10), material);
  rod.position.lerpVectors(a, b, .5);
  rod.quaternion.setFromUnitVectors(point(0, 1, 0), axis.normalize());
  return rod;
}

function envelope() {
  const group = new THREE.Group();
  const ink = unlit(0x673617);
  const body = mesh(group, new RoundedBoxGeometry(.65, .455, .17, 3, .065),
    new THREE.MeshStandardMaterial({ color: gold, emissive: 0xb5610c, emissiveIntensity: .6 }));
  for (const side of [-1, 1]) {
    bridge(group, point(0, -.045, .09), point(side * .268, .151, .09), .021, ink);
    bridge(group, point(side * .095, .024, .09), point(side * .252, -.14, .09), .014, ink);
  }
  const halo = mesh(group, new THREE.SphereGeometry(.43, 22, 14), new THREE.MeshBasicMaterial({
    color: gold, transparent: true, opacity: .12, depthWrite: false,
  }));
  group.userData.id = "packet";
  group.userData.setColor = color => {
    body.material.color.set(color);
    body.material.emissive.set(color).multiplyScalar(.5);
    halo.material.color.set(color);
  };
  return group;
}

function station(button) {
  const { device, kind } = button.dataset;
  const group = new THREE.Group();
  group.userData.id = device;
  const tint = colors[kind];
  const radius = kind === "router" ? .87 : 1.09;
  const plinth = new THREE.MeshStandardMaterial({ color: 0x243957, metalness: .24, roughness: .48 });
  mesh(group, new THREE.CylinderGeometry(radius, radius * .94, .18, 48), plinth, 0, -.1);
  const rim = mesh(group, new THREE.TorusGeometry(radius - .035, .022, 8, 64), unlit(tint), 0, 0);
  rim.rotation.x = Math.PI / 2;
  const ring = mesh(group, new THREE.RingGeometry(radius * 1.08, radius * 1.13, 64), unlit(active), 0, -.16);
  ring.rotation.x = -Math.PI / 2;
  const model = createNetworkDevice(kind, tint);
  group.add(model);
  const display = kind === "pc" ? addNetworkDisplay(model) : null;
  return { group, model, ring, rim, button, device, kind, tint, display };
}

function wire(index) {
  const group = new THREE.Group();
  group.userData.id = "link-" + index;
  const line = mesh(group, new THREE.CylinderGeometry(.047, .047, 1, 12), unlit(0x678fbc));
  const sleeve = mesh(group, new THREE.CylinderGeometry(.12, .12, 1, 12),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: .13, depthWrite: false }));
  const arrow = mesh(group, new THREE.ConeGeometry(.132, .30, 16), unlit(0xa7c8ea));
  const pulse = mesh(group, new THREE.CylinderGeometry(.083, .083, .53, 12), unlit(0xe0fffb));
  for (const side of [-1, 1]) {
    const plug = mesh(group, new THREE.CylinderGeometry(.107, .107, .26, 10),
      new THREE.MeshStandardMaterial({ color: 0xb2c5d8, metalness: .65, roughness: .36 }));
    plug.userData.side = side;
  }
  return { group, line, sleeve, arrow, pulse };
}

// Horizontal position is time. One column is one clock interval, and
// the bright bar above the cable tracks the receiver's sampling clock.
function signalChart(host) {
  const group = new THREE.Group();
  const cursor = mesh(group, new THREE.BoxGeometry(.065, 2.97, .07), unlit(gold), 0, 1.25, -1.38);
  const cells = [...host.querySelectorAll("[data-bit]")].map((button, i) => {
    const cell = new THREE.Group();
    cell.userData.id = "bit-" + i;
    cell.position.set((i - 4) * 1.01, 0, -1.85);
    const bar = mesh(cell, new THREE.BoxGeometry(.91, 1, .72),
      new THREE.MeshStandardMaterial({ transparent: true, opacity: .65, roughness: .46 }));
    const top = mesh(cell, new THREE.BoxGeometry(1.02, .065, .73), unlit(active));
    const edge = mesh(cell, new THREE.BoxGeometry(.05, 1, .73), unlit(active), -.505);
    group.add(cell);
    return { button, cell, bar, top, edge };
  });
  let index = -2;
  return {
    group,
    project(camera, width, height) {
      for (const { button, cell, top } of cells) {
        const p = cell.position.clone();
        p.y = top.position.y + .56;
        p.project(camera);
        button.hidden = Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
        button.style.left = (1 + p.x) * width / 2 + "px";
        button.style.top = Math.max(14, (1 - p.y) * height / 2) + "px";
      }
    },
    update(signal) {
      index = signal.index;
      let prev;
      cells.forEach(({ bar, top, edge, cell, button }, i) => {
        const high = signal.received[i];
        const level = high ? 2.24 : .52;
        const color = signal.flip === i ? 0xff7868 : i === 8 ? colors.router : high ? active : colors.pc;
        cell.visible = i !== 8 || index !== -2;
        button.style.visibility = cell.visible ? "visible" : "hidden";
        bar.material.color.set(color);
        bar.material.opacity = index === i ? .98 : .52;
        bar.scale.y = level;
        bar.position.y = level / 2;
        top.position.y = level;
        top.material.color.set(i === index ? gold : color);
        edge.visible = i > 0 && level !== prev;
        if (edge.visible) {
          edge.scale.y = Math.abs(level - prev);
          edge.position.y = (level + prev) / 2;
          edge.material.color.set(color);
        }
        prev = level;
      });
    },
    sample(t) {
      cursor.visible = index >= 0 && index <= 8;
      cursor.position.x = (index - 4.5 + t) * 1.01;
    },
  };
}

export function createNetworkScene(host, inspect, unavailable) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.prepend(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 90);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = .72;
  controls.maxZoom = 3.8;
  controls.maxPolarAngle = 1.32;
  controls.minPolarAngle = .19;
  controls.zoomSpeed = .7;
  controls.rotateSpeed = .56;
  const sky = new THREE.HemisphereLight(0xf3fcff, 0x7385be, 1.68);
  const sun = new THREE.DirectionalLight(0xfff6eb, 2.1);
  sun.position.set(-4, 7, 5);
  const edge = new THREE.DirectionalLight(0x93cbff, 2.4);
  edge.position.set(5, 3, -6);
  scene.add(sky, sun, edge);

  const stations = [...host.querySelectorAll("[data-device]")].map(station);
  const links = stations.slice(1).map((_, i) => wire(i));
  const local = stations.length === 3;
  const packet = envelope();
  const world = [...stations, ...links].map(item => item.group);
  const chart = stations.length === 2 ? signalChart(host) : null;
  world.push(chart ? chart.group : packet);
  scene.add(...world);
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const p = new THREE.Vector3();
  const up = point(0, 1, 0);
  const viewUp = new THREE.Vector3();
  const viewRight = new THREE.Vector3();
  const center = point(0, .24, 0);
  const events = new AbortController();
  const { signal } = events;
  let width, height, baseSpan, start, hover, selected, from = 0, to = 0, t = 0;
  let received = false;
  let request = 0;

  function labelOffset(kind) {
    const depth = Math.hypot(viewUp.x, viewUp.z);
    if (kind === "pc") return -.40 * viewUp.y - 1.14 * depth;
    return (kind === "router" ? 1.13 : .97) * viewUp.y + .62 * depth;
  }

  // Fit the projected layout as the camera turns. Measure from the original
  // center so deliberate pans and zooms still move the model out of frame.
  function fitProjection() {
    if (!baseSpan) return;
    camera.updateMatrixWorld();
    viewUp.setFromMatrixColumn(camera.matrixWorld, 1);
    viewRight.setFromMatrixColumn(camera.matrixWorld, 0);
    let span = baseSpan;
    const margin = Math.max(.7, 1 - 34 / height);
    for (const { group, kind } of stations) {
      p.subVectors(group.position, center);
      const y = p.dot(viewUp);
      const reach = Math.max(Math.abs(y + labelOffset(kind)) / margin, Math.abs(y) + 1.12,
        y + (kind === "pc" ? 1.95 : 1.1) * viewUp.y);
      const halfWidth = Math.abs(p.dot(viewRight)) + 1.3;
      span = Math.max(span, 2 * reach, 2 * halfWidth * height / width);
    }
    if (chart) {
      for (const x of [-4.5, 4.5]) {
        p.set(x, 2.8, -1.85).sub(center);
        span = Math.max(span, 2 * Math.abs(p.dot(viewUp)) / margin,
          2 * (Math.abs(p.dot(viewRight)) + .34) * height / width);
      }
    }
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.right = camera.top * width / height;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    draw();
  }

  function render() {
    request = 0;
    host.dataset.moved = String(Math.abs(controls.getAzimuthalAngle()) > .25 ||
      Math.abs(controls.getPolarAngle() - .9) > .17 || camera.zoom > 1.14 || controls.target.distanceTo(center) > .25);
    packet.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    chart?.project(camera, width, height);
    for (const { group, button, kind } of stations) {
      p.copy(group.position).addScaledVector(viewUp, labelOffset(kind)).project(camera);
      button.hidden = Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
      button.style.left = Math.max(36, Math.min(width - 36, (1 + p.x) * width / 2)) + "px";
      button.style.top = Math.max(14, Math.min(height - 14, (1 - p.y) * height / 2)) + "px";
    }
  }

  function draw() {
    if (!request) request = requestAnimationFrame(render);
  }

  function sample(value) {
    t = value;
    if (chart) {
      chart.sample(t);
      draw();
      return;
    }
    // Each endpoint has one consistent position across adjoining time steps.
    // The same path works in reverse for the SYN-ACK.
    const a = stations[from], b = stations[to];
    const ease = THREE.MathUtils.smoothstep(t, .05, .95);
    const altitude = kind => kind === "pc" ? 1.82 : kind === "router" ? .99 : .93;
    packet.position.lerpVectors(a.group.position, b.group.position, ease);
    packet.position.y = THREE.MathUtils.lerp(altitude(a.kind), altitude(b.kind), ease);
    if (from === to) {
      packet.position.y += .085 * Math.sin(t * Math.PI * 2);
    } else {
      packet.position.y -= .75 * Math.sin(ease * Math.PI);
      const { pulse, line } = links[Math.min(from, to)];
      pulse.position.y = (ease - .5) * Math.sign(to - from) * line.scale.y;
    }
    draw();
  }

  function highlight() {
    const lit = key => key === selected || key === hover;
    stations.forEach(({ device, ring, rim, model, tint }, index) => {
      const onPath = index === to || index === from;
      ring.visible = onPath || lit(device) || (received && device === "b");
      ring.material.color.set(lit(device) ? gold : active);
      rim.material.color.set(lit(device) ? gold : onPath ? active : tint);
      model.position.y = lit(device) ? .07 : 0;
    });
    links.forEach(({ group, line, sleeve, arrow, pulse }, i) => {
      const live = from !== to && i === Math.min(from, to);
      const crossed = from < to ? i < from : from > to ? i >= from : false;
      const color = lit(group.userData.id) ? gold : live ? active : crossed ? 0x258f91 : 0x6184ad;
      line.material.color.set(color);
      sleeve.material.color.set(color);
      sleeve.material.opacity = live || lit(group.userData.id) ? .29 : .13;
      arrow.material.color.set(live ? 0xcffff8 : 0x8fb2da);
      arrow.rotation.x = to < from ? Math.PI : 0;
      arrow.visible = live;
      pulse.visible = live && !chart;
    });
    packet.scale.setScalar((lit("packet") ? 1.24 : 1) * (width < 510 ? 1.18 : 1));
    draw();
  }

  function reset() {
    controls.target.copy(center);
    camera.position.set(0, 13, 16);
    camera.zoom = 1;
    controls.update();
    fitProjection();
  }

  function size() {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    const ratio = width / height;
    const wide = Math.max(.78, Math.min(1.23, ratio / 1.52));
    const h = chart ? 3.45 : (local ? 2.78 : 3.86) / wide;
    const x = (local ? 3.7 : 4.86) * wide;
    const inner = 1.79 * wide;
    const layout = chart ? [[-3.65, 2.7], [3.65, 2.7]]
      : local ? [[-x, h * .62], [0, -h], [x, h * .62]]
      : [[-inner * 1.28, h * .83], [-x, -h * .17], [-inner, -h], [inner, -h], [x, -h * .17], [inner * 1.28, h * .83]];
    stations.forEach(({ group, model }, i) => {
      const [left, z] = layout[i];
      group.position.set(left, 0, z);
      model.rotation.y = -Math.sign(left) * .24;
    });
    links.forEach(({ group, line, sleeve, arrow }, i) => {
      const a = stations[i].group.position, b = stations[i + 1].group.position;
      group.position.lerpVectors(a, b, .5);
      group.position.y = -.115;
      group.quaternion.setFromUnitVectors(up, p.subVectors(b, a).normalize());
      const length = a.distanceTo(b);
      line.scale.y = sleeve.scale.y = length;
      for (const plug of group.children) {
        const side = plug.userData.side;
        if (side) {
          const end = stations[i + (side > 0 ? 1 : 0)];
          plug.position.y = side * (length / 2 - (end.kind === "router" ? .94 : 1.16));
        }
      }
      arrow.position.y = 0;
    });
    baseSpan = Math.max((chart ? 10.8 : 2 * x + 3) / ratio, (local ? 1.08 : 1.22) * h + 2.96);
    fitProjection();
    highlight();
    sample(t);
  }

  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    ray.setFromCamera(pointer, camera);
    for (const { object } of ray.intersectObjects(world, true)) {
      let part = object;
      while (part.visible && part.parent && !part.userData.id) part = part.parent;
      if (part.visible && part.userData.id) return part.userData.id;
    }
  }

  canvas.addEventListener("pointerdown", event => {
    start = event.isPrimary && event.button === 0 ? [event.clientX, event.clientY] : null;
  }, { signal });
  canvas.addEventListener("pointermove", event => {
    if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) start = null;
    if (event.buttons) return;
    const current = pick(event);
    if (hover !== current) {
      hover = current;
      canvas.style.cursor = hover ? "pointer" : "";
      highlight();
    }
  }, { signal });
  canvas.addEventListener("pointerleave", () => {
    hover = null;
    canvas.style.cursor = "";
    highlight();
  }, { signal });
  canvas.addEventListener("pointercancel", () => { start = null; }, { signal });
  canvas.addEventListener("pointerup", event => {
    if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) < 6) {
      const key = pick(event);
      if (key) inspect(key);
    }
    start = null;
  }, { signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  const observer = new ResizeObserver(size);
  observer.observe(host);
  controls.addEventListener("change", fitProjection);
  reset();
  size();

  return {
    select(key) { selected = key; highlight(); },
    route(frame, message) {
      chart?.update(frame.signal);
      from = stations.findIndex(s => s.device === frame.from);
      to = stations.findIndex(s => s.device === frame.to);
      const reverse = frame.phase === 1 || frame.phase === 4;
      const control = frame.phase < 3;
      const done = frame.signal?.index === 9;
      received = frame.received != null || (done && frame.signal.valid);
      packet.userData.setColor(reverse ? 0x93c8ff : received ? active : gold);
      packet.visible = !(received && from === to);
      const displayA = stations[0].display;
      const displayB = stations.at(-1).display;
      if (chart) {
        displayA("PC A", String(frame.signal.value));
        displayB("PC B", done ? frame.signal.valid ? "✓ " + frame.signal.value : "Error" : "…", received);
      } else {
        const confirmed = reverse && received && from === to;
        const statusA = frame.connected ? "Ready" : frame.phase === 1 ? "Waiting" : frame.packet?.flags;
        displayA("PC A", confirmed ? "✓ ACK" : control ? statusA : (message || "—"), confirmed);
        displayB(received ? "✓ Received" : "PC B", received ? (frame.received || "—") :
          frame.connected || frame.phase === 3 ? "Ready" : frame.phase === 1 ? "SYN-ACK" : "…", received);
      }
      highlight();
      sample(0);
    },
    sample,
    reset,
    dispose() {
      events.abort();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(request);
      const assets = new Set();
      scene.traverse(item => {
        if (!item.isMesh) return;
        assets.add(item.geometry);
        assets.add(item.material);
        if (item.material.map) assets.add(item.material.map);
      });
      for (const asset of assets) asset.dispose();
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
