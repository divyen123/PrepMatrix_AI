import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createNetworkDevice } from "./networkDevices.js";
import { createLabStudio, labSurface } from "./labStudio.js";
import { INITIAL_LINKS, ROUTERS, linkId } from "../utils/routingLab.js";

const classic = {
  A: new THREE.Vector3(-4.2, 0, 0), B: new THREE.Vector3(0, 0, -3),
  C: new THREE.Vector3(0, 0, 3), D: new THREE.Vector3(4.2, 0, 0),
};
const mint = 0x45e4ce, sky = 0x70afff, gold = 0xffbc51, red = 0xf47f7a;
const solid = color => new THREE.MeshBasicMaterial({ color });

function device(id, points) {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(.89, .81, .17, 48),
    labSurface({ color: 0x263c5d, metalness: .22, roughness: .52 }));
  shell.position.y = -.09;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.84, .024, 8, 48), solid(sky));
  rim.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(.96, 1.02, 64), solid(gold));
  ring.rotation.x = -Math.PI / 2;
  const router = createNetworkDevice("router", sky);
  router.scale.setScalar(1.18);
  router.rotation.y = id === "D" ? -.25 : .25;
  group.add(shell, ring, rim, router);
  group.position.copy(points[id]);
  return { group, rim, ring };
}

function wire(id, points) {
  const [a, b] = [...id].map(key => points[key]);
  const group = new THREE.Group();
  const axis = b.clone().sub(a);
  const length = axis.length();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, length, 12), solid(mint));
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(.164, .164, length, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: .17, depthWrite: false }));
  const broken = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -length / 2, 0), new THREE.Vector3(0, length / 2, 0),
  ]), new THREE.LineDashedMaterial({ color: red, dashSize: .26, gapSize: .14 }));
  broken.computeLineDistances();
  group.add(beam, sleeve, broken);
  group.position.lerpVectors(a, b, .5);
  group.position.y = -.085;
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  return { group, beam, sleeve, broken };
}

// A city underneath the mission network. Instances share a single cube
// geometry and material, including the illuminated windows and street lines.
function city() {
  const blocks = [];
  const add = (position, size, color) => blocks.push({ position, size, color });
  add([0, -.61, 0], [10.5, .29, 8.28], 0x172842);
  for (let i = -4; i <= 4; i++) {
    add([i, -.46, 0], [.029, .025, 8], 0x314c6a);
    if (i > -4 && i < 4) add([0, -.46, i], [10.24, .025, .029], 0x314c6a);
  }
  for (const sign of [-1, 1]) {
    add([sign * 5.12, -.449, 0], [.032, .022, 8], 0x4c8b9c);
    add([0, -.449, sign * 4.01], [10.24, .022, .032], 0x4c8b9c);
    for (const side of [-1, 1]) {
      for (const [cx, cz, stories] of [[4.54, 2.53, 4], [3.55, 3.47, 2], [4.54, 3.47, 3], [3.55, 2.53, 2], [2.52, 3.47, 1]]) {
        const x = sign * cx, z = side * cz;
        const h = stories * .226;
        add([x, -.44 + h / 2, z], [.65, h, .65], 0x32496b);
        add([x, -.435 + h, z], [.72, .05, .72], 0x506a86);
        add([x + .04, -.38 + h, z], [.38, .12, .4], 0x2c4764);
        for (let i = 0; i < stories; i++) {
          add([x, -.31 + i * .226, z], [.67, .06, .67], i === 1 ? 0xae884e : 0x4f819f);
        }
      }
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), labSurface({ roughness: .65 }), blocks.length);
  const transform = new THREE.Object3D();
  blocks.forEach(({ position, size, color }, i) => {
    transform.position.fromArray(position);
    transform.scale.fromArray(size);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, new THREE.Color(color));
  });
  return mesh;
}

export function createRoutingScene(host, inspect, unavailable, topology) {
  const layout = topology?.layout;
  const routers = layout ? topology.nodes : ROUTERS;
  const columns = layout ? layout[routers.at(-1)][0] : 0;
  const rows = layout ? Math.max(...Object.values(layout).map(([, y]) => Math.abs(y))) * 2 : 0;
  const points = layout ? Object.fromEntries(Object.entries(layout).map(([id, [x, y]]) =>
    [id, new THREE.Vector3((x - columns / 2) * 3.6, 0, y * 4.25)])) : classic;
  const renderer = new THREE.WebGLRenderer({ alpha: true });
  const canvas = renderer.domElement;
  const root = document.createElement("div");
  root.className = "rt-scene";
  if (layout) {
    root.dataset.mesh = "";
    root.style.minWidth = (columns * 91 + 58) + "px";
    root.style.minHeight = (rows * 86 + 68) + "px";
  }
  root.append(canvas);
  host.append(root);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 80);
  const lighting = createLabStudio(renderer, scene, camera);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = .8;
  controls.maxZoom = 3;
  controls.minPolarAngle = .2;
  controls.maxPolarAngle = 1.06;
  controls.enablePan = false;
  controls.rotateSpeed = .6;
  const keyLight = new THREE.DirectionalLight(0xfff9eb, 2.1);
  keyLight.position.set(-5, 6, 5);
  const fill = new THREE.DirectionalLight(0x8eadff, 2.4);
  fill.position.set(4, 5, -4);
  scene.add(keyLight, fill, new THREE.HemisphereLight(0xf3fbff, 0x8198cc, 1.7));

  const events = new AbortController();
  const { signal } = events;
  const layers = [...routers, ...Object.keys(topology?.links ?? INITIAL_LINKS)].map(id => {
    const router = id.length === 1;
    const model = router ? device(id, points) : wire(id, points);
    if (layout && router) model.group.scale.setScalar(.82);
    model.group.userData.id = id;
    scene.add(model.group);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pl-btn rt-tag";
    if (!router) button.dataset.wire = id;
    button.addEventListener("click", () => inspect(id), { signal });
    root.append(button);
    return { ...model, router, button, id };
  });
  const packet = new THREE.Mesh(new RoundedBoxGeometry(.39, .39, .39, 2, .08),
    labSurface({ color: 0xffc354, emissive: 0xff8113, emissiveIntensity: .45 }));
  packet.add(new THREE.Mesh(new THREE.SphereGeometry(.39, 24, 16), new THREE.MeshBasicMaterial({
    color: gold, transparent: true, opacity: .22, depthWrite: false,
  })));
  scene.add(packet);

  const axisX = new THREE.Vector3(), axisY = new THREE.Vector3();
  const projection = new THREE.Vector3();
  let width = 1, height = 1, animation = 0;
  let frame, selected, hovered, start, district;

  function render() {
    animation = 0;
    lighting.render();
    for (const { id, group, button, router } of layers) {
      projection.copy(group.position).project(camera);
      const x = (projection.x + 1) * width / 2;
      const y = (1 - projection.y) * height / 2;
      const scale = height * camera.zoom / (camera.top - camera.bottom);
      const above = projection.y > .25;
      // Keep costs next to the wire so the packet never travels under a label.
      const left = !layout && id === "BC" ? x + Math.max(23, scale * .54) : x;
      const top = layout ? y + (router ? Math.min(scale * .59, 18) : 0)
        : router ? y + (above ? -1.25 : .84) * scale + (above ? -10 : 10)
        : y + (id === "BC" ? 0 : above ? -1 : 1) * Math.max(17, scale * .47);
      button.hidden = Math.abs(projection.x) > 1 || Math.abs(projection.y) > 1;
      button.style.left = Math.max(24, Math.min(width - 24, left)) + "px";
      button.style.top = Math.max(15, Math.min(height - 15, top)) + "px";
    }
  }
  function draw() {
    if (!animation) animation = requestAnimationFrame(render);
  }
  function fit() {
    camera.updateMatrixWorld();
    axisX.setFromMatrixColumn(camera.matrixWorld, 0);
    axisY.setFromMatrixColumn(camera.matrixWorld, 1);
    const positions = Object.values(points);
    const horizontal = Math.max(...positions.map(pos => Math.abs(pos.dot(axisX)))) + 1.25;
    const vertical = Math.max(...positions.map(pos => Math.abs(pos.dot(axisY)))) + 1.58;
    camera.top = Math.max(horizontal * height / width, vertical);
    camera.right = camera.top * width / height;
    camera.left = -camera.right;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    draw();
  }
  function resize() {
    width = Math.max(1, root.clientWidth);
    height = Math.max(1, root.clientHeight);
    renderer.setSize(width, height, false);
    fit();
  }
  function reset() {
    camera.position.set(0, layout ? 20 : 14, 13);
    camera.zoom = 1;
    controls.update();
    fit();
  }
  function highlight() {
    if (!frame) return;
    const { path, active, from, to } = frame;
    for (const { id, button, router, ring, rim, beam, sleeve, broken } of layers) {
      const focused = selected === id || hovered === id ||
        (!router && hovered?.length === 1 && id.includes(hovered)) ||
        (router && hovered?.length === 2 && hovered.includes(id));
      const live = router ? path.includes(id)
        : path.some((node, i) => i > 0 && linkId(path[i - 1], node) === id);
      const edge = frame.links[id];
      if (router) {
        ring.visible = active === id || focused;
        rim.material.color.set(live ? mint : sky);
      } else {
        const color = !edge.up ? red : focused ? gold : live ? mint : 0x597da4;
        beam.material.color.set(color);
        beam.visible = edge.up;
        sleeve.material.color.set(color);
        sleeve.material.opacity = from && linkId(from, to) === id ? .54 : focused ? .35 : .14;
        broken.visible = !edge.up;
        button.toggleAttribute("data-off", !edge.up);
      }
      const label = router ? id : edge.up ? String(edge.cost) : layout ? "×" : "Off";
      button.toggleAttribute("data-stop", router && frame.stop === id);
      button.textContent = label;
      button.setAttribute("aria-label", router ? "Router " + id : "Link " + id + ", " + (edge.up ? "cost " + label : "disconnected"));
      button.setAttribute("aria-pressed", String(selected === id));
      button.toggleAttribute("data-live", live);
    }
    draw();
  }
  function sample(t) {
    if (!frame) return;
    packet.visible = !!frame.from;
    if (packet.visible) {
      const progress = THREE.MathUtils.smoothstep(t, .04, .96);
      packet.position.lerpVectors(points[frame.from], points[frame.to], progress);
      packet.position.y = 1.18 - (frame.from === frame.to ? 0 : .74 * Math.sin(progress * Math.PI));
      packet.rotation.y = progress * Math.PI;
    }
    draw();
  }
  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const targets = layers.map(item => item.group);
  function hit(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    ray.setFromCamera(pointer, camera);
    let part = ray.intersectObjects(targets, true).find(h => h.object.visible)?.object;
    while (part && !part.userData.id) part = part.parent;
    return part?.userData.id;
  }
  function hover(id) {
    if (id === hovered) return;
    hovered = id;
    canvas.style.cursor = id ? "pointer" : "";
    highlight();
  }
  canvas.addEventListener("pointerdown", e => {
    start = e.isPrimary && !e.button ? new THREE.Vector2(e.clientX, e.clientY) : null;
  }, { signal });
  canvas.addEventListener("pointermove", e => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) start = null;
    if (!e.buttons) hover(hit(e));
  }, { signal });
  canvas.addEventListener("pointerleave", () => hover(null), { signal });
  canvas.addEventListener("pointercancel", () => { start = null; }, { signal });
  canvas.addEventListener("pointerup", e => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) inspect(hit(e) ?? null);
    start = null;
  }, { signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  controls.addEventListener("change", fit);
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  reset();
  resize();
  return {
    reset,
    sample,
    setWorld(visible) {
      if (!district && visible) {
        district = city();
        if (layout) {
          district.scale.set((columns * 3.6 + 3.6) / 10.5, .55, (rows * 4.25 + 5) / 8.28);
          district.position.y = -.24;
        }
        scene.add(district);
      }
      if (district) district.visible = visible;
      draw();
    },
    update(nextFrame, nextSelected) {
      const moved = layout && frame?.active !== nextFrame.active;
      frame = nextFrame;
      selected = nextSelected;
      highlight();
      if (moved && layout[frame.active]) {
        const [x, y] = layout[frame.active];
        host.scrollLeft = root.clientWidth * (x + .5) / (columns + 1) - host.clientWidth / 2;
        host.scrollTop = root.clientHeight * (.5 + y / (rows + 1)) - host.clientHeight / 2;
      }
    },
    dispose() {
      events.abort();
      district?.dispose();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(animation);
      scene.traverse(item => {
        item.geometry?.dispose();
        item.material?.dispose();
      });
      lighting.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
    },
  };
}
