import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { drawLabModel } from "./placementLabModel.js";
import { createLabStudio, labSurface } from "./labStudio.js";

const { clamp } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const white = 0xf1faff;

// Scene resources are local to one WebGL context. Share materials across
// steps instead of recompiling shaders on every comparison or swap.
function resources() {
  const materials = new Map();
  const geometries = new Map();
  const used = new Set();

  function geometry(key, create) {
    if (!geometries.has(key)) geometries.set(key, create());
    const shape = geometries.get(key);
    used.add(shape);
    return shape;
  }

  function paint(color, { opacity = 1, lit = true, edge = false } = {}) {
    const key = [color, opacity, lit, edge].join();
    if (!materials.has(key)) {
      const options = { color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 };
      materials.set(key, lit
        ? labSurface({ ...options, roughness: .36, vertexColors: true })
        : new THREE.MeshBasicMaterial({ ...options, side: edge ? THREE.BackSide : THREE.FrontSide }));
    }
    return materials.get(key);
  }

  function rounded(size, radius) {
    return geometry([...size, radius].join(), () => {
      const box = new RoundedBoxGeometry(...size, radius < .02 ? 1 : 3, radius);
      const { position } = box.attributes;
      const colors = [];
      for (let i = 0; i < position.count; i++) {
        const light = .77 + .54 * position.getY(i) / size[1];
        colors.push(light, light, light);
      }
      box.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      return box;
    });
  }

  function prune() {
    geometries.forEach((shape, key) => {
      if (!used.has(shape)) {
        shape.dispose();
        geometries.delete(key);
      }
    });
    used.clear();
  }

  return { paint, geometry, rounded, prune, retain: shape => used.add(shape), dispose() {
    materials.forEach(material => material.dispose());
    geometries.forEach(shape => shape.dispose());
  } };
}

function buildModel(host, scene, assets, { labId, frame, capacity, sentinel, world }, previous, animate) {
  const { paint, geometry, rounded } = assets;
  const parts = new Map();
  const labels = [];
  const hits = [];
  const highlights = [];
  const root = new THREE.Group();
  scene.add(root);

  function part(id, x, y, z = 0, key = id) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const end = group.position.clone();
    const old = previous?.parts.get(key);
    const start = animate && old ? old.group.position.clone() : end.clone();
    const record = { id, group, end, start, arc: 0, entering: false };
    parts.set(key, record);
    root.add(group);
    return record;
  }

  function item(index, x, y) {
    const key = `cell:${frame.ids?.[index] ?? index}:${frame.values[index]}`;
    const cell = part(`item:${index}`, x, y, 0, key);
    if (animate && !previous?.parts.has(key)) {
      cell.entering = true;
      if (labId === "queue") cell.start.x += 1.4;
      else cell.start.y += labId === "stack" ? 1.45 : 1;
    }
    if (labId === "sorting" && cell.start.x !== x) cell.arc = Math.sign(x - cell.start.x);
    if (labId === "queue" && cell.start.x < x - 1) cell.arc = 2;
    if (frame.split != null && labId === "stack" && cell.start.x !== x) cell.arc = 2;
    if (animate && frame.timeline?.at(-1)?.id === frame.values[index]) cell.dispatch = true;
    return cell;
  }

  function mesh(owner, shape, material, at, pickable = true) {
    const object = new THREE.Mesh(shape, material);
    object.position.fromArray(at);
    owner.group.add(object);
    if (pickable) {
      object.userData.id = owner.id;
      hits.push(object);
    }
    return object;
  }

  function box(owner, size, at, color, radius, options) {
    const body = mesh(owner, rounded(size, radius), paint(color, options), at);
    if (options?.deck) {
      owner.width = size[0];
      highlights.push({ body, material: body.material, focus: paint(0x526c9b) });
    }
  }

  function block(owner, size, at, color) {
    const shape = rounded(size, .11);
    const body = mesh(owner, shape, paint(color), at);
    const rim = mesh(owner, shape, paint(white, { lit: false, edge: true }), at, false);
    rim.scale.fromArray(size.map(value => 1 + .051 / value));
    rim.visible = false;
    const brighter = new THREE.Color(color).lerp(new THREE.Color(white), .12);
    highlights.push({ body, rim, material: body.material, focus: paint(brighter.getHex()) });
  }

  function dot(owner, at, color, radius) {
    const sphere = geometry("dot", () => new THREE.SphereGeometry(1, 16, 12));
    const body = mesh(owner, sphere, paint(color, { lit: false }), at);
    body.scale.setScalar(radius);
    highlights.push({ body, material: body.material, focus: paint(white, { lit: false }) });
  }

  function roller(owner, at) {
    const shape = geometry("roller", () => {
      const cylinder = new THREE.CylinderGeometry(.094, .094, 1.31, 16);
      cylinder.rotateX(Math.PI / 2);
      const rgb = new Float32Array(cylinder.attributes.position.count * 3).fill(1);
      cylinder.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
      return cylinder;
    });
    mesh(owner, shape, paint(0x596d93), at);
  }

  function arrow(owner, from, to, color, control) {
    if (control) {
      const path = new THREE.QuadraticBezierCurve3(...[from, control, to].map(p => new THREE.Vector3(...p)));
      const shape = geometry(["bypass", from, control, to].join(), () => new THREE.TubeGeometry(path, 20, .04, 8));
      const material = paint(color, { lit: false });
      const body = mesh(owner, shape, material, [0, 0, 0]);
      highlights.push({ body, material, focus: paint(white, { lit: false }) });
      from = path.getPoint(.89).toArray();
    }
    const tail = new THREE.Vector3(...from);
    const direction = new THREE.Vector3(...to).sub(tail);
    const length = direction.length();
    direction.normalize();
    const shaft = geometry("shaft", () => new THREE.CylinderGeometry(.031, .031, 1, 12));
    const point = geometry("tip", () => new THREE.ConeGeometry(.133, .265, 12));
    const material = paint(color, { lit: false });
    for (const shape of [shaft, point]) {
      const body = mesh(owner, shape, material, from);
      if (shape === shaft) body.scale.y = length - .22;
      body.position.addScaledVector(direction, shape === shaft ? (length - .22) / 2 : length - .1325);
      body.quaternion.setFromUnitVectors(up, direction);
      highlights.push({ body, material, focus: paint(white, { lit: false }) });
    }
  }

  function cable(owner, x, y, color, direction) {
    const start = new THREE.Vector3(.58 * direction, .05, .76);
    const tip = new THREE.Vector3(x, y + .82, 0);
    const lift = y < 0 ? -1 : Math.max(0, y) + 1.9;
    const path = new THREE.CubicBezierCurve3(start, new THREE.Vector3(.7 * direction, lift, 1.6),
      new THREE.Vector3(x, lift, y < 0 ? 1.5 : .4), tip);
    const shape = geometry(["cable", x, y, direction].join(), () => new THREE.TubeGeometry(path, 32, .04, 8));
    mesh(owner, shape, paint(color, { lit: false }), [0, 0, 0]);
    arrow(owner, [x, y + 1.05, 0], [x, y + .7, 0], color);
  }

  function label(owner, text, at, kind, id, size) {
    const button = document.createElement("button");
    const index = id.split(":")[1];
    button.type = "button";
    button.className = "scene-part scene-" + kind;
    button.dataset.part = id;
    button.textContent = String(text);
    if ((kind === "index" && !id.startsWith("slot:")) || kind.startsWith("mark")) button.tabIndex = -1;
    const name = kind === "arrow" ? "Next pointer at index " + index
      : kind === "index" ? "Index " + text
      : index !== undefined ? `Value ${text} at index ${index}` : text;
    button.setAttribute("aria-label", String(name));
    host.appendChild(button);
    labels.push({ button, owner, at: new THREE.Vector3(...at), kind, id, size });
  }

  const view = drawLabModel({ item, box, block, dot, roller, arrow, cable, label, part, world }, labId, frame, capacity, host.clientWidth, sentinel);
  // A copy travels from the original value to the readout. Project the source
  // every frame so rotating or zooming during the read keeps it attached.
  let copy;
  const target = host.parentElement.querySelector(".scene-guide [data-target]");
  const source = labels.find(entry => entry.kind === "value" && entry.id === "item:" + frame.readIndex);
  if (target && source && animate) {
    copy = document.createElement("span");
    copy.className = "scene-readout";
    copy.textContent = frame.values[frame.readIndex];
    copy.setAttribute("aria-hidden", "true");
    host.parentElement.appendChild(copy);
  }
  // Eject the departing value without keeping it selectable for another step.
  let departing;
  if (animate && previous.count === frame.values.length + 1) {
    for (const [key, cell] of previous.parts) {
      if (!key.startsWith("cell:") || parts.has(key)) continue;
      departing = cell;
      root.add(cell.group);
      cell.start.copy(cell.group.position);
      cell.group.children.forEach(child => assets.retain(child.geometry));
      const caption = previous.labels.find(entry => entry.owner === cell);
      delete caption.button.dataset.part;
      caption.button.tabIndex = -1;
      caption.button.setAttribute("aria-hidden", "true");
      caption.button.style.pointerEvents = "none";
      host.appendChild(caption.button);
      labels.push(caption);
      break;
    }
  }
  previous = null;
  assets.prune();

  const vertex = new THREE.Vector3();
  function positionLabels(camera, width, height, scale, tilt, progress) {
    let goal;
    if (copy) {
      if (progress >= 1) {
        copy.remove();
        copy = null;
      } else {
        const dest = target.getBoundingClientRect();
        const origin = host.getBoundingClientRect();
        goal = [(dest.left + dest.width / 2 - origin.left) * width / origin.width,
          (dest.top + dest.height / 2 - origin.top) * height / origin.height];
      }
    }
    for (const { button, owner, at, size, kind } of labels) {
      vertex.copy(at).applyMatrix4(owner.group.matrixWorld).project(camera);
      const x = (vertex.x + 1) * width / 2;
      const y = (1 - vertex.y) * height / 2;
      const large = kind === "value" || kind === "bar";
      const font = clamp(scale * size, large ? 12 : kind.startsWith("mark") ? 9 : 10, large ? 29 : 14);
      const angle = kind === "index" || kind === "value" ? tilt : 0;
      button.style.left = x + "px";
      button.style.top = y + "px";
      button.style.setProperty("--part-size", font + "px");
      button.style.setProperty("--part-tilt", angle + "rad");
      const dim = frame.dim?.includes(Number(owner.id.split(":")[1]));
      button.style.opacity = owner.group.scale.x * (dim ? (frame.order || frame.jobs ? .79 : .46) : 1);
      if (copy && button === source.button) {
        const t = THREE.MathUtils.smoothstep(progress, .07, .96);
        copy.style.left = x + (goal[0] - x) * t + "px";
        copy.style.top = y + (goal[1] - y) * t - Math.sin(t * Math.PI) * 36 + "px";
        copy.style.opacity = Math.min(1, progress * 10, (1 - progress) * 8);
      }
    }
  }

  return {
    parts, hits, view, labels, positionLabels, count: frame.values.length, width: parts.get("base").width,
    animate(progress) {
      const eased = progress * progress * (3 - 2 * progress);
      if (departing) {
        const { group, start } = departing;
        group.position.copy(start);
        if (labId === "cpu") {
          group.position.lerp(parts.get("CPU").end, eased);
          group.position.z = 1.36 * Math.sin(Math.PI * eased);
        } else if (labId === "queue") group.position.x -= 1.6 * eased;
        else group.position.y += 1.6 * eased;
        group.scale.setScalar(1 - eased);
        if (progress >= 1) {
          labels.pop().button.remove();
          group.removeFromParent();
          departing = null;
        }
      }
      parts.forEach(({ start, end, group, entering, arc, dispatch }) => {
        group.position.lerpVectors(start, end, eased);
        // A preempted chip returns to its socket. Only completed chips
        // disappear into the processor.
        if (dispatch) {
          const lift = Math.sin(Math.PI * eased);
          group.position.lerp(parts.get("CPU").end, .74 * lift * lift);
          group.position.z = 1.9 * lift;
          group.scale.setScalar(1 - .42 * lift);
        }
        if (entering) group.scale.setScalar(.35 + .65 * eased);
        if (arc) {
          const lift = Math.sin(Math.PI * eased);
          group.position.z = arc * lift * 1.05;
          if (arc === 2) {
            // Lift free of the stack before crossing the gantry.
            if (labId === "stack") {
              const clearance = Math.max(start.y, end.y) + .96;
              group.position.x = THREE.MathUtils.lerp(start.x, end.x, THREE.MathUtils.smoothstep(progress,.22,.78));
              group.position.y = THREE.MathUtils.lerp(start.y,clearance,THREE.MathUtils.smoothstep(progress,0,.3))
                + (end.y - clearance) * THREE.MathUtils.smoothstep(progress,.7,1);
            } else group.position.y += lift * 1.2;
          }
          if (arc < 0) group.position.y += lift * .51;
        }
      });
      const scanner = parts.get("scanner");
      if (scanner) scanner.group.position.y -= .94 * Math.sin(progress * Math.PI);
    },
    highlight(selected, hovered) {
      for (const { body, rim, material, focus } of highlights) {
        const id = body.userData.id;
        body.material = id === hovered || id === selected ? focus : material;
        if (rim) rim.visible = id === selected || id === hovered;
      }
      for (const { button, id } of labels) button.setAttribute("aria-pressed", id === selected ? "true" : "false");
    },
    dispose() {
      copy?.remove();
      root.removeFromParent();
      labels.forEach(({ button }) => button.remove());
    },
  };
}

export function addStudio(scene) {
  scene.add(new THREE.HemisphereLight(0xc8e2ff, 0x8995ce, 1.23));
  function light(color, strength, x, y, z) {
    const source = new THREE.DirectionalLight(color, strength);
    source.position.set(x, y, z);
    scene.add(source);
  }
  light(0xffffff, 2.9, -4, 6, 4);
  light(0xaedcff, 2.25, 2, 4, -5);
  light(0xa8bbff, .75, 5, 2, 2);

  // Draw a fading grid and soft contact shadow in a single transparent plane.
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), new THREE.ShaderMaterial({
    uniforms: { halfWidth: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 local;
      void main() {
        local = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 local;
      uniform float halfWidth;
      void main() {
        vec2 edge = abs(fract(local + 0.5) - 0.5) / fwidth(local);
        float line = 1.0 - smoothstep(0.0, 1.0, min(edge.x, edge.y));
        float fade = exp(-0.022 * dot(local, local));
        vec2 outDist = max(abs(local) - vec2(halfWidth, 0.68), 0.0);
        float shadow = 0.78 * exp(-3.8 * dot(outDist, outDist));
        float grid = .16 * line * fade * (1. - shadow);
        float alpha = grid + shadow;
        vec3 color = vec3(.11, .31, .85) * grid + vec3(0., .001, .008) * shadow;
        gl_FragColor = vec4(color / max(.0001, alpha), alpha);
      }
    `,
  }));
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = -.54;
  scene.add(grid);
  return {
    fit(width, baseY) {
      grid.position.y = baseY - .54;
      grid.material.uniforms.halfWidth.value = width / 2;
    },
    dispose() {
      grid.geometry.dispose();
      grid.material.dispose();
    },
  };
}

export function createLabScene(host, select, unavailable) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: "low-power" });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);
  const studio = addStudio(scene);
  const lighting = createLabStudio(renderer, scene, camera);
  const assets = resources();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listeners = new AbortController();
  const { signal } = listeners;
  const ray = new THREE.Raycaster();
  const cursor = new THREE.Vector2();
  const touches = new Map();
  let model, data, hovered, drag;
  let yaw = 0, pitch = 0, zoom = 1;
  let width = 0, height = 0, request = 0, start = 0, duration = 400;

  // Only render on a camera change, a simulation step or a selection.
  function render(now) {
    request = 0;
    if (!model || !width || !height) return;
    const progress = !start || reduced.matches ? 1 : clamp((now - start) / duration, 0, 1);
    model.animate(progress);
    const { center: [x, y], span } = model.view;
    const scale = Math.max(1, Math.min((width - 32) / span[0], (height - 32) / span[1])) * zoom;
    camera.position.set(x + 24 * Math.sin(yaw), y + 24 * Math.tan(pitch), 24 * Math.cos(yaw));
    camera.lookAt(x, y, 0);
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    lighting.render();
    model.positionLabels(camera, width, height, scale, Math.atan(Math.sin(pitch) * Math.tan(yaw)), progress);
    if (progress < 1) invalidate();
  }

  function invalidate() {
    if (!request) request = requestAnimationFrame(render);
  }

  function highlight(id) {
    hovered = id;
    host.toggleAttribute("data-hover", Boolean(id));
    model?.highlight(data.selected, id);
    invalidate();
  }

  function update(next, resized = false) {
    const fresh = data?.labId !== next.labId;
    const reset = fresh || data.resetKey !== next.resetKey || next.world !== data.world;
    if (fresh || resized || data.frame !== next.frame || next.capacity !== data.capacity || data.sentinel !== next.sentinel || next.world !== data.world) {
      const focus = host.contains(document.activeElement) && document.activeElement.dataset.part;
      const animate = !reset && !resized && !reduced.matches && next.capacity === data.capacity &&
        (data.frame.cursor !== next.frame.cursor || next.frame.readIndex != null || data.frame.probe !== next.frame.probe ||
          (next.frame.algorithm && data.frame.clock !== next.frame.clock) ||
          data.frame.split !== next.frame.split || data.frame.values.length !== next.frame.values.length ||
          next.frame.values.some((v, i) => data.frame.values[i] !== v));
      model?.dispose();
      model = buildModel(host, scene, assets, next, model, animate);
      if (focus) model.labels.find(entry => entry.id === focus && entry.button.tabIndex === 0)?.button.focus({ preventScroll: true });
      studio.fit(model.width, model.parts.get("base").end.y);
      duration = (next.frame.readIndex != null ? 1220 : next.labId === "sorting" ? 400 : 770) / (next.speed || 1);
      start = animate ? performance.now() : 0;
    }
    if (reset) {
      yaw = model.view.yaw;
      pitch = model.view.pitch;
      zoom = 1;
    }
    data = next;
    highlight(null);
  }

  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    width = host.clientWidth;
    height = host.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    if (data?.labId === "linked" || data?.frame.algorithm && data.labId === "cpu") update(data, true);
    invalidate();
  }

  function pick(event) {
    if (event.target.dataset.part) return event.target.dataset.part;
    const rect = canvas.getBoundingClientRect();
    cursor.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    ray.setFromCamera(cursor, camera);
    const hits = ray.intersectObjects(model.hits, false);
    // A transparent stack wall can be in front of the intended block.
    const hit = hits.find(({ object }) => !object.material.transparent) ?? hits[0];
    return hit?.object.userData.id;
  }

  function distance() {
    const [a, b] = touches.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  // A translucent copy of the lifted item tracks the pointer in camera space.
  // It shares geometry and stays out of model.hits so the drop target is usable.
  const previewMaterial = new THREE.MeshBasicMaterial({ color: 0x65ffe7, opacity: .42, transparent: true, depthWrite: false });
  let preview;
  function clearPreview() {
    if (!preview) return;
    scene.remove(preview);
    preview = null;
    invalidate();
  }
  function movePreview(event) {
    if (!preview) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left) / rect.width * 2 - 1;
    const y = 1 - (event.clientY-rect.top) / rect.height * 2;
    preview.position.set(x,y,-.68).unproject(camera);
    invalidate();
  }

  // Capture keeps a drag alive outside the canvas. Raycast at release because
  // the captured pointer's event.target is the host, even over a DOM label.
  function destination(event) {
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    return host.contains(hit) ? hit?.dataset.part || pick(event) : null;
  }

  const tether = document.createElement("span");
  tether.className = "scene-tether";
  tether.setAttribute("aria-hidden", "true");

  host.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !model) return;
    clearPreview();
    tether.remove();
    host.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, event);
    drag = { yaw, pitch, zoom, x: event.clientX, y: event.clientY, id: pick(event), moved: false };
    if (touches.size > 1) {
      drag.moved = true;
      drag.distance = Math.max(1, distance());
    }
  }, { signal });

  host.addEventListener("pointermove", event => {
    if (!model) return;
    if (!touches.has(event.pointerId)) {
      const id = pick(event);
      if (id !== hovered) highlight(id);
      return;
    }
    touches.set(event.pointerId, event);
    if (!drag) return;
    if (touches.size > 1) {
      zoom = clamp(drag.zoom * distance() / drag.distance, .68, 2.4);
      invalidate();
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      host.setAttribute("data-dragging", "");
      highlight(null);
      if (data.onDrop && /^(item|link|slot):/.test(drag.id)) {
        drag.move = data.onDrop;
        const part = model.labels.find(entry => entry.owner.id === drag.id)?.owner;
        const body = part?.group.children.find(child => child.visible && child.isMesh);
        if (body && drag.id.startsWith("item:")) {
          preview = new THREE.Mesh(body.geometry, previewMaterial);
          scene.add(preview);
        }
        const bounds = host.getBoundingClientRect();
        tether.style.left = (drag.x - bounds.left) * width / bounds.width + "px";
        tether.style.top = (drag.y - bounds.top) * height / bounds.height + "px";
        host.append(tether);
      }
    }
    if (drag.move) {
      movePreview(event);
      tether.style.width = Math.hypot(dx, dy) * width / host.getBoundingClientRect().width + "px";
      tether.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
      const id = destination(event);
      if (id !== hovered) highlight(id);
      return;
    }
    // Keep the front faces in sight so labels never reverse.
    const limit = data.labId === "stack" ? 1.0 : .72;
    yaw = clamp(drag.yaw - dx * .008, -limit, limit);
    pitch = clamp(drag.pitch + dy * .006, .05, .74);
    invalidate();
  }, { signal });

  function finish(event) {
    touches.delete(event.pointerId);
    clearPreview();
    tether.remove();
    host.removeAttribute("data-dragging");
    if (event.type === "pointerup" && drag?.move) drag.move(drag.id, destination(event));
    if (event.type === "pointerup" && drag?.id && !drag.moved) select(drag.id);
    drag = null;
  }
  host.addEventListener("pointerup", finish, { signal });
  host.addEventListener("pointercancel", finish, { signal });
  host.addEventListener("lostpointercapture", finish, { signal });
  host.addEventListener("pointerleave", () => highlight(null), { signal });
  host.addEventListener("keydown", event => {
    if (!model || event.ctrlKey || event.altKey || event.metaKey) return;
    const limit = data.labId === "stack" ? 1 : .72;
    switch (event.key) {
      case "ArrowLeft": yaw = Math.max(-limit, yaw - .1); break;
      case "ArrowRight": yaw = Math.min(limit, yaw + .1); break;
      case "ArrowUp": pitch = Math.min(.74, pitch + .08); break;
      case "ArrowDown": pitch = Math.max(.05, pitch - .08); break;
      case "+": case "=": zoom = Math.min(2.4, zoom * 1.1); break;
      case "-": zoom = Math.max(.68, zoom / 1.1); break;
      case "Home": yaw = model.view.yaw; pitch = model.view.pitch; zoom = 1; break;
      default: return;
    }
    event.preventDefault();
    invalidate();
  }, { signal });
  host.addEventListener("click", event => {
    if (event.detail === 0 && event.target.dataset.part) select(event.target.dataset.part);
  }, { signal });
  host.addEventListener("wheel", event => {
    event.preventDefault();
    event.stopPropagation();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    zoom = clamp(zoom * Math.exp(-delta * .0016), .68, 2.4);
    invalidate();
  }, { passive: false, signal });
  canvas.addEventListener("webglcontextlost", unavailable, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  return {
    update,
    dispose() {
      listeners.abort();
      observer.disconnect();
      clearPreview();
      previewMaterial.dispose();
      cancelAnimationFrame(request);
      tether.remove();
      model?.dispose();
      studio.dispose();
      lighting.dispose();
      assets.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
