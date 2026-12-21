import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import modelUrl from "../assets/anatomy/human.glb?url";
import skeletonUrl from "../assets/anatomy/skeleton.glb?url";
import { createOrganMotion } from "./anatomyMotion.js";
import { motionGuide } from "../utils/anatomyGuide.js";

// Landmarks in the exported model's coordinate system (mm). Keep leaders on a
// single lobe or loop instead of the empty space between paired structures.
const landmarks = {
  brain: [38, 370, 46],
  thyroid: [-16, 199, 5],
  trachea: [4, 150, -3],
  esophagus: [9, 108, -37],
  lungs: [-83, 90, 62],
  heart: [34, 23, 60],
  liver: [-71, -63, 69],
  stomach: [60, -90, 68],
  spleen: [100, -103, -9],
  gallbladder: [-50, -132, 60],
  pancreas: [36, -134, 11],
  kidneys: [-65, -166, -11],
  "small-intestine": [31, -247, 49],
  "large-intestine": [-86, -225, 57],
  bladder: [-8, -381, 17],
};

function makeLabels(host, model) {
  const labels = [...host.querySelectorAll("[data-landmark]")].map(button => {
    const key = button.dataset.landmark;
    const anchor = new THREE.Vector3(...landmarks[key]).multiplyScalar(.001);
    const verts = model.get(key).geometry.attributes.position;
    const temp = new THREE.Vector3();
    const point = anchor.clone();
    let closest = Infinity;
    for (let i = 0; i < verts.count; i++) {
      temp.fromBufferAttribute(verts, i);
      const dist = temp.distanceToSquared(anchor);
      if (dist < closest) {
        closest = dist;
        point.copy(temp);
      }
    }
    return { button, point, projected: point.clone(), path: host.querySelector('[data-leader="' + key + '"]') };
  });
  return (camera, width, height, back) => {
    const sides = [[], []];
    for (const item of labels) {
      const { button, path, point, projected } = item;
      projected.copy(point).project(camera);
      const visible = Math.abs(projected.x) < 1 && Math.abs(projected.y) < .98;
      button.hidden = !visible;
      path.style.display = visible ? "" : "none";
      if (!visible) continue;
      item.x = (1 + projected.x) * width / 2;
      item.y = (1 - projected.y) * height / 2;
      sides[Number((point.x > 0) !== back)].push(item);
    }
    sides.forEach((items, side) => {
      items.sort((a, b) => a.y - b.y);
      const inset = Math.min(34, width * .04);
      const gap = Math.min(43, (height - 42) / Math.max(1, items.length - 1));
      let prev = 21 - gap;
      for (const item of items) {
        item.top = prev = Math.max(prev + gap, item.y);
      }
      let bottom = height - 21;
      for (let i = items.length - 1; i >= 0; i--) {
        const { button, path, top, x, y } = items[i];
        const dest = Math.min(top, bottom);
        bottom = dest - gap;
        button.style.top = dest + "px";
        button.style[side ? "right" : "left"] = inset + "px";
        button.style[side ? "left" : "right"] = "";
        const edge = side ? width - inset - button.offsetWidth - 4 : inset + button.offsetWidth + 4;
        const bend = edge + (x - edge) * .42;
        path.firstElementChild.setAttribute("d", `M${edge} ${dest} H${bend} L${x} ${y}`);
        path.lastElementChild.setAttribute("cx", x);
        path.lastElementChild.setAttribute("cy", y);
      }
    });
  };
}

function silhouette() {
  return new THREE.ShaderMaterial({
    uniforms: { full: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 normalView;
      varying vec3 pos;
      void main() {
        normalView = normalize(normalMatrix * normal);
        pos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float full;
      varying vec3 normalView;
      varying vec3 pos;
      void main() {
        float edge = pow(1. - abs(normalize(normalView).z), 2.6);
        float waist = smoothstep(-.45, -.38, pos.y);
        float arms = mix(1., smoothstep(-.22, .08, pos.y), smoothstep(.15, .21, abs(pos.x)));
        gl_FragColor = vec4(.27, .73, .98, (.036 + .38 * edge) * mix(waist * arms, .45, full));
      }`,
  });
}

// Darken recessed folds using the deviation from neighbouring vertices.
// The subtle surface variation is fixed in model space while the organ moves.
function tissue(mesh) {
  const geo = mesh.geometry;
  const { position, normal } = geo.attributes;
  const colors = new Float32Array(position.count * 3);
  const counts = new Uint16Array(position.count);
  const bend = new Float32Array(position.count);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3();
  const triangles = geo.index.array;
  for (let i = 0; i < triangles.length; i++) {
    const a = triangles[i], b = triangles[i % 3 === 2 ? i - 2 : i + 1];
    p.fromBufferAttribute(position, a);
    q.fromBufferAttribute(position, b);
    n.fromBufferAttribute(normal, a);
    bend[a] += q.sub(p).normalize().dot(n);
    counts[a]++;
  }
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).multiplyScalar(1000);
    const shade = THREE.MathUtils.clamp(.97 - 1.55 * bend[i] / (counts[i] || 1), .38, 1.08);
    const mottling = Math.sin(p.x * .41 + Math.sin(p.y * .79)) * Math.sin(p.z * .65 + p.y * .23);
    colors.set([shade, shade * (.95 + .12*mottling), shade * (.93 + .14*mottling)], i*3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors,3));
  mesh.material.vertexColors = true;
  mesh.material.roughness = mesh.userData.organ === "brain" ? .49 : .41;
}

function studio() {
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffeddd, 2.15);
  key.position.set(-3, 4, 4);
  const rim = new THREE.DirectionalLight(0xa1ddff, 2.6);
  rim.position.set(2, 3, -2);
  scene.add(new THREE.HemisphereLight(0xfffaff, 0xc9d0f2, 1.28), key, rim);
  return scene;
}

export function createAnatomyScene(host, onSelect, onStatus, onSkeleton) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.prepend(canvas);
  renderer.autoClear = false;
  const scene = studio();
  // Draw the selected organ in a separate depth pass. A deep organ such as the
  // pancreas is visible even when the stomach would otherwise cover it.
  const focus = studio();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 8);
  camera.position.z = 2;
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = true;
  controls.minZoom = .68;
  controls.maxZoom = 7;
  controls.zoomSpeed = .8;
  controls.rotateSpeed = .65;
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const meshes = new Map();
  const parts = [];
  // Expand back faces by a constant width in screen space, even when zoomed.
  const outline = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { pixel: { value: new THREE.Vector2() } },
    vertexShader: `
      uniform vec2 pixel;
      void main() {
        vec2 n = (normalMatrix * normal).xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_Position.xy += n / max(.3, length(n)) * pixel;
      }`,
    fragmentShader: "void main() { gl_FragColor = vec4(.40, .95, .84, 1.); }",
  });
  const rims = new Map();
  const events = new AbortController();
  const { signal } = events;
  let selection, showLabels, showBones, isolated, animating, motion, skeleton;
  let loadingBones = false;
  const pin = host.querySelector(".atlas-pin");
  let pinWidth = 0;
  const point = new THREE.Vector3();
  let currentPhase = 0;
  let width = 1, height = 1, frame = 0, span = .96;
  let layout, start, hover;

  function render() {
    frame = 0;
    renderer.clear();
    if (!isolated) renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(focus, camera);
    if (showLabels && !isolated && layout) {
      layout(camera, width, height, camera.position.z < controls.target.z);
    }
    if (animating && pin) {
      const [label,x,y,z] = motionGuide[selection].pins[currentPhase];
      point.set(x,y,z).multiplyScalar(.001).project(camera);
      const dx = (1 + point.x) * width * .5, dy = (1 - point.y) * height * .5;
      pin.hidden = Math.abs(point.x) > .99 || Math.abs(point.y) > .96;
      if (pin.hidden) return;
      if (pin.textContent !== label) {
        pin.textContent = label;
        pinWidth = 0;
      }
      pinWidth ||= pin.offsetWidth;
      // Point outwards so the caption doesn't cover the opposite lung,
      // kidney or hemisphere. Flip only when the nearer margin is too tight.
      const nearLeft = dx < width / 2;
      const fits = Math.min(dx, width - dx) >= pinWidth + 34;
      const left = fits ? nearLeft : !nearLeft;
      const available = (left ? dx : width - dx) - pinWidth - 9;
      pin.style.setProperty("--limit", Math.max(10, available) + "px");
      pin.style.left = dx + "px";
      pin.style.top = dy + "px";
      pin.classList.toggle("to-left", left);
    }
  }

  function draw() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function projection() {
    const aspect = width / height;
    const half = Math.max(span, (isolated ? span : .53) / aspect) / 2;
    camera.top = half;
    camera.bottom = -half;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.updateProjectionMatrix();
    draw();
  }

  function resize() {
    pinWidth = 0;
    width = host.clientWidth || 1;
    height = host.clientHeight || 1;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    outline.uniforms.pixel.value.set(3.3 / width, 3.3 / height);
    renderer.setSize(width, height, false);
    projection();
  }

  function reset() {
    const bounds = new THREE.Box3();
    for (const mesh of parts) {
      if (mesh.userData.organ === selection) bounds.expandByObject(mesh);
    }
    span = showBones ? 1.82 : .96;
    controls.target.set(0, showBones ? -.407 : 0, 0);
    if (isolated && !bounds.isEmpty()) {
      bounds.getCenter(controls.target);
      span = bounds.getSize(new THREE.Vector3()).length() * .99;
      if (animating) {
        const framing = {
          heart: [10,48,6,212], lungs: [0,42,0,406], thyroid: [0,199,0,110],
          brain: [0,350,0,258], bladder: [0,-387,-21,119], trachea: [0,150,-17,148],
          esophagus: [3,68,-15,380], kidneys: [0,-238,-20,380],
          "large-intestine": [0,-265,0,432], "small-intestine": [0,-222,0,371],
        }[selection];
        if (framing) {
          const [x,y,z,size] = framing;
          controls.target.set(x,y,z).multiplyScalar(.001);
          span = size * .001;
        }
      }
    }
    camera.position.copy(controls.target);
    camera.position.z += 2;
    if (isolated && selection === "brain") camera.position.set(1.83,.62,-.74);
    camera.zoom = 1;
    controls.update();
    projection();
  }

  function style() {
    for (const mesh of parts) {
      const organ = mesh.userData.organ;
      const selected = organ === selection;
      const parent = selected ? focus : scene;
      if (parent !== mesh.parent) parent.add(mesh);
      rims.get(mesh).visible = selected && !isolated;
      mesh.material.emissive.copy(mesh.userData.color);
      if (!animating) {
        mesh.material.emissiveIntensity = isolated ? 0 : selected ? .13 : organ === hover ? .2 : 0;
        mesh.material.color.copy(mesh.userData.color).multiplyScalar(selected || organ === hover ? 1 : .83);
      }
    }
    if (skeleton) skeleton.visible = showBones;
    const skin = meshes.get("skin");
    if (skin) skin.material.uniforms.full.value = showBones ? 1 : 0;
    draw();
  }

  async function loadSkeleton() {
    loadingBones = true;
    onSkeleton("loading");
    try {
      const response = await fetch(skeletonUrl, { signal });
      if (!response.ok) throw Error("Skeleton unavailable");
      const model = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
      if (signal.aborted) return model.scene.children.forEach(release);
      skeleton = model.scene;
      for (const part of skeleton.children) {
        part.geometry.computeVertexNormals();
        part.material.dispose();
        const id = part.userData.part;
        const translucent = ["skull", "ribs", "cartilage", "pelvis"].includes(id);
        const color = ["cartilage", "discs"].includes(id) ? 0x92b8bd : 0xf3e6d3;
        part.material = new THREE.MeshStandardMaterial({
          color, roughness: .63, transparent: translucent, depthWrite: !translucent,
          opacity: id === "skull" ? .64 : translucent ? .66 : 1,
        });
        part.renderOrder = 1;
      }
      scene.add(skeleton);
      skeleton.visible = showBones;
      onSkeleton("ready");
      draw();
    } catch {
      if (!signal.aborted) onSkeleton("error");
    } finally {
      loadingBones = false;
    }
  }

  function update(next) {
    const changed = selection !== next.selection;
    const reframe = changed && isolated || isolated !== next.isolated || showBones !== next.bones || animating !== next.animating;
    if (motion && (changed || !next.animating)) {
      motion.dispose();
      motion = null;
    }
    selection = next.selection;
    isolated = next.isolated;
    animating = next.animating;
    showLabels = next.labels;
    showBones = next.bones;
    if (showBones && !skeleton && !loadingBones) loadSkeleton();
    style();
    if (animating && !motion) {
      for (const mesh of parts) {
        mesh.material.color.copy(mesh.userData.color);
        mesh.material.emissiveIntensity = 0;
      }
      currentPhase = 0;
      motion = createOrganMotion(selection, meshes, () => { if (!signal.aborted) draw(); });
      focus.add(motion.group);
      motion.sample(0,0);
    }
    if (pin && !animating) pin.hidden = true;
    if (reframe) reset();
    else if (changed && meshes.has(selection)) {
      const center = new THREE.Box3().setFromObject(meshes.get(selection)).getCenter(new THREE.Vector3());
      const projected = center.clone().project(camera);
      if (Math.abs(projected.x) > .75 || Math.abs(projected.y) > .84) {
        camera.position.add(center).sub(controls.target);
        controls.target.copy(center);
        controls.update();
      }
    }
  }

  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(focus.children, false)[0] ?? ray.intersectObjects(parts, false)[0];
    return hit?.object.userData.organ;
  }

  function highlight(id) {
    if (hover === id) return;
    hover = id;
    canvas.style.cursor = hover ? "pointer" : "";
    style();
  }

  canvas.addEventListener("pointerdown", e => {
    start = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY } : null;
  }, { signal });
  canvas.addEventListener("pointermove", e => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) start = null;
    if (!e.buttons && !isolated) highlight(pick(e));
  }, { signal });
  canvas.addEventListener("pointerup", e => {
    if (start && !isolated && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) {
      const id = pick(e);
      if (id) onSelect(id);
    }
    start = null;
  }, { signal });
  canvas.addEventListener("pointerleave", () => highlight(null), { signal });
  canvas.addEventListener("pointercancel", () => { start = null; }, { signal });
  canvas.addEventListener("webglcontextlost", () => onStatus("error"), { signal });
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function release(mesh) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  async function load() {
    try {
      const response = await fetch(modelUrl, { signal });
      if (!response.ok) throw Error("Anatomy model unavailable");
      const model = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
      for (const mesh of [...model.scene.children]) {
        if (signal.aborted) {
          release(mesh);
          continue;
        }
        mesh.geometry.computeVertexNormals();
        const { part } = mesh.userData;
        meshes.set(part, mesh);
        if (part === "skin") {
          mesh.material.dispose();
          mesh.material = silhouette();
          scene.add(mesh);
        } else {
          mesh.material.side = THREE.DoubleSide;
          mesh.material.flatShading = false;
          tissue(mesh);
          mesh.userData.color = mesh.material.color.clone();
          const rim = new THREE.Mesh(mesh.geometry, outline);
          rim.renderOrder = 1;
          mesh.add(rim);
          rims.set(mesh, rim);
          parts.push(mesh);
        }
      }
      if (signal.aborted) return;
      layout = makeLabels(host, meshes);
      style();
      reset();
      onStatus("ready");
    } catch {
      if (!signal.aborted) onStatus("error");
    }
  }
  load();

  return {
    update, reset,
    sample(phase, t) {
      currentPhase = phase;
      motion?.sample(phase,t);
      draw();
    },
    sampleCycle(state) {
      currentPhase = state.pin;
      motion?.sampleCycle(state);
      draw();
    },
    zoom(factor) {
      camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
      projection();
    },
    dispose() {
      events.abort();
      observer.disconnect();
      controls.dispose();
      cancelAnimationFrame(frame);
      motion?.dispose();
      skeleton?.children.forEach(release);
      outline.dispose();
      meshes.forEach(release);
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
