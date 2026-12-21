import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import chamberUrl from "../assets/anatomy/chambers.glb?url";

// Points in mm, measured in the exported BodyParts3D frame. Patient right is
// on the viewer's left from the front. The routes trace successive portions of
// the circulation, while both sides pump on every beat.
const blue = 0x42bbff;
const red = 0xff5260;
const routes = [
  [
    [[-15,119,6],[-16,86,6],[-20,45,7]],
    [[-15,-27,6],[-15,6,6],[-20,45,7]],
    [[-20,45,7],[-13,37,17],[2,24,24],[10,15,34],[21,9,47]],
  ],
  [
    [[21,9,47],[21,26,52],[26,46,46],[27,65,33],[28,82,26],[25,92,9]],
    [[25,92,9],[6,87,-10],[-24,78,-17],[-43,68,-25],[-52,45,-40]],
    [[25,92,9],[39,91,-10],[52,80,-37],[64,63,-45],[73,42,-46]],
  ],
  [
    [[-34,67,-8],[-24,54,-16],[-10,49,-21],[15,48,-22]],
    [[-30,25,-30],[-14,33,-27],[15,48,-22]],
    [[72,40,-8],[52,60,-17],[35,63,-25],[15,48,-22]],
    [[69,29,-24],[43,42,-34],[15,48,-22]],
    [[15,48,-22],[33,30,-4],[49,19,9],[54,10,24]],
  ],
  [
    [[54,10,24],[42,23,17],[25,42,10],[19,55,9],[9,72,14],[5,94,15],
      [10,108,6],[20,115,-12],[24,110,-35],[24,93,-50]],
  ],
];

const valves = [
  [[2,24,24], [1,-.7,.6], 11, 3],
  [[27,65,33], [.1,1,-.5], 10, 3],
  [[33,30,-4], [1,-1,.9], 11, 2],
  [[19,55,9], [-.5,1,.1], 10, 3],
];

const mm = p => new THREE.Vector3(...p).multiplyScalar(.001);
const smooth = THREE.MathUtils.smoothstep;
const pulse = (t, a, b, c, d) => smooth(t, a, b) * (1 - smooth(t, c, d));

// Two displacement fields anchored at the great vessels. Ventricular shortening
// and inward twist peak after the atrial kick. This is an illustrative motion
// model, independent of the camera and reversible when scrubbing.
function heartbeat(mesh) {
  const position = mesh.geometry.attributes.position;
  const base = position.array.slice();
  const atrial = new Float32Array(base.length);
  const ventricular = new Float32Array(base.length);
  const isCavity = mesh.name.includes("Ventricle") || mesh.name.includes("Atrium");
  for (let i = 0; i < base.length; i += 3) {
    const x = base[i], y = base[i + 1], z = base[i + 2];
    const left = smooth(x - z, -.017, .045);
    const inlet = Math.max(1 - smooth(x, -.02, .009), 1 - smooth(z, -.025, .006));
    const a = inlet * smooth(y, -.008, .04) * (1 - smooth(y, .054, .09));
    const v = (1 - a) * (1 - smooth(y + .32 * x, .033, .09));
    const contraction = isCavity ? .23 : .14;
    atrial[i] = a * ((-.013 + left * .033) - x) * .16;
    atrial[i + 1] = a * (.022 - y) * .18;
    atrial[i + 2] = a * (.009 - left * .031 - z) * .14;
    const dx = x - .027, dz = z - .024;
    ventricular[i] = v * (-dx * contraction + dz * .09);
    ventricular[i + 1] = v * (.025 - y) * .16;
    ventricular[i + 2] = v * (-dz * contraction - dx * .09);
  }
  return (a, v) => {
    for (let i = 0; i < base.length; i++) position.array[i] = base[i] + a * atrial[i] + v * ventricular[i];
    position.needsUpdate = true;
  };
}

function valve(step) {
  const [center, axis, radius, count] = valves[step];
  const group = new THREE.Group();
  group.position.copy(mm(center));
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axis).normalize());
  group.scale.setScalar(radius * .001);
  const gold = new THREE.MeshBasicMaterial({
    color: 0xffdf8d, transparent: true, opacity: .95, depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .067, 8, 48), gold);
  ring.renderOrder = 4;
  group.add(ring);
  const leaves = [];
  const sector = Math.PI / count;
  const tissue = new THREE.MeshStandardMaterial({
    color: 0xffd29a, roughness: .5, transparent: true, opacity: .74,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const shape = new THREE.CircleGeometry(.96, 14, -sector, 2 * sector);
  shape.translate(-.86, 0, 0);
  for (let i = 0; i < count; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.z = i * sector * 2;
    const leaf = new THREE.Mesh(shape, tissue);
    leaf.position.x = .86;
    leaf.renderOrder = 4;
    pivot.add(leaf);
    leaves.push(leaf);
    group.add(pivot);
  }
  return { group, open(amount) {
    for (const leaf of leaves) leaf.rotation.y = amount * 1.34;
  } };
}

// A biconcave cross section. Cells and the current valve ring are enlarged
// teaching cues. Blue indicates low oxygen, not the actual color of blood.
function cellShape() {
  const half = [[0,.13],[.26,.18],[.56,.29],[.78,.31],[.93,.22],[1,0]];
  const lower = half.map(([x, y]) => [x, -y]);
  const profile = [...lower, ...half.slice(0, -1).reverse()];
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 14);
}

function stream(points, color, cell, wide) {
  const curve = new THREE.CatmullRomCurve3(points.map(mm));
  const group = new THREE.Group();
  const radius = wide ? .0025 : .0019;
  const conduit = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, radius, 8), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: .37, depthWrite: false,
  }));
  conduit.renderOrder = 3;
  const length = curve.getLength();
  const number = Math.ceil(length / .012);
  const cells = new THREE.InstancedMesh(cell, new THREE.MeshStandardMaterial({
    color, roughness: .32, emissive: color, emissiveIntensity: .46, transparent: true, depthWrite: false,
  }), number);
  cells.frustumCulled = false;
  cells.renderOrder = 5;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.77, .010, 16), new THREE.MeshBasicMaterial({
    color: color === red ? 0xffebd9 : 0xdeffff, transparent: true, depthWrite: false,
  }));
  arrow.renderOrder = 6;
  group.add(conduit, cells, arrow);
  const pose = new THREE.Object3D();
  const tangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function place(object, u) {
    curve.getPointAt(u, object.position);
    curve.getTangentAt(u, tangent);
    object.quaternion.setFromUnitVectors(up, tangent);
  }
  return { group, flow(distance) {
    for (let i = 0; i < number; i++) {
      const u = (i / number + distance / length) % 1;
      place(pose, u);
      const fade = Math.min(1, u * 16, (1 - u) * 16);
      pose.rotateZ(.52 * Math.cos(17 * u + i));
      pose.scale.setScalar(radius * 1.31 * fade);
      pose.updateMatrix();
      cells.setMatrixAt(i, pose.matrix);
    }
    cells.instanceMatrix.needsUpdate = true;
    const progress = (distance / length) % 1;
    place(arrow, .16 + .69 * progress);
    arrow.scale.setScalar(.72 + .28 * Math.sin(progress * Math.PI));
  } };
}

export function createHeartMotion({ meshes, draw = () => {} }) {
  const group = new THREE.Group();
  const shell = [meshes.get("heart"), meshes.get("heart_vessels")];
  const originals = shell.map(mesh => mesh.material);
  const pumps = shell.map(heartbeat);
  for (const mesh of shell) {
    const mat = mesh.material = mesh.material.clone();
    mat.transparent = true;
    mat.opacity = mesh === shell[0] ? .31 : .49;
    mat.depthWrite = false;
    mat.side = THREE.FrontSide;
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
        float rim = pow(1. - abs(normal.z), 1.8);
        diffuseColor.a += .46 * rim;
        outgoingLight += rim * vec3(.38, .10, .065);
        #include <opaque_fragment>
      `);
    };
  }
  const cell = cellShape();
  const phases = routes.map((paths, index) => {
    const gate = valve(index);
    const streams = paths.map(path => stream(path, index < 2 ? blue : red, cell, path.length >= 5));
    const stage = new THREE.Group();
    stage.add(gate.group, ...streams.map(s => s.group));
    group.add(stage);
    return { stage, streams, gate };
  });
  const cavities = [];
  let currentStep = 0;
  let currentTime = 0;
  let cycleState;
  const abort = new AbortController();

  // The small optional add-on contains measured chamber interiors and vessels.
  // Flow, valves and moving exterior remain usable when the extra file fails.
  async function loadChambers() {
    const response = await fetch(chamberUrl, { signal: abort.signal });
    if (!response.ok) return;
    const interior = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
    for (const mesh of [...interior.scene.children]) {
      mesh.material.dispose();
      if (abort.signal.aborted) {
        mesh.geometry.dispose();
        continue;
      }
      mesh.geometry.computeVertexNormals();
      const venous = ["rightAtrium", "rightVentricle", "inferiorCava", "pulmonaryArteries"].includes(mesh.name);
      const color = venous ? 0x1d97ec : 0xff4654;
      mesh.material = new THREE.MeshStandardMaterial({
        color, transparent: true, depthWrite: false, roughness: .46,
        emissive: color, emissiveIntensity: .15, opacity: .49,
      });
      mesh.renderOrder = 2;
      cavities.push({ mesh, venous });
      pumps.push(heartbeat(mesh));
      group.add(mesh);
    }
    if (!abort.signal.aborted) {
      if (cycleState) sampleCycle(cycleState);
      else {
        applyStage(currentStep);
        sample(currentStep, currentTime);
      }
    }
  }

  function applyStage(step) {
    currentStep = step;
    phases.forEach(({ stage, streams }, i) => {
      stage.visible = i === step;
      if (stage.visible) for (const stream of streams) stream.group.visible = true;
    });
    for (const { mesh, venous } of cavities) {
      mesh.material.opacity = venous === (step < 2) ? .60 : .17;
    }
  }

  function sample(step, t) {
    currentTime = t;
    if (cycleState || step !== currentStep) applyStage(step);
    cycleState = null;
    const cycle = (step + t) * 2.5;
    const tick = cycle % 1;
    const atria = pulse(tick, .04, .19, .21, .38);
    const ventricles = pulse(tick, .25, .50, .53, .79);
    const ejection = step % 2 === 1;
    const opening = ejection ? pulse(tick, .27, .32, .58, .63) : 1 - pulse(tick, .20, .25, .66, .73);
    for (const pump of pumps) pump(atria, ventricles);
    const { gate, streams } = phases[step];
    gate.open(opening);
    // Advance only the portion crossing the valve during its open interval.
    const offset = Math.floor(cycle) + (ejection ? smooth(tick, .29, .62)
      : .43 * smooth(tick, 0, .23) + .57 * smooth(tick, .7, 1));
    streams.forEach((s, i) => {
      const crossesGate = ejection ? i === 0 : i === streams.length - 1;
      s.flow(.095 * (crossesGate ? offset : cycle));
    });
  }

  // The guided route isolates one valve at a time. In the simulator both
  // ventricles move together, and closed valves never pass flow markers.
  function sampleCycle(state) {
    const { index, volume, fraction, t } = state;
    if (!cycleState) {
      for (const { mesh } of cavities) mesh.material.opacity = .47;
      for (const { stage } of phases) stage.visible = true;
    }
    cycleState = state;
    const contraction = (1 - fraction) * volume / 80;
    const atria = index === 0 ? smooth(t, .65, 1) : index === 1 ? 1 - smooth(t, 0, 1) : 0;
    for (const pump of pumps) pump(atria, contraction);
    phases.forEach(({ gate, streams }, i) => {
      const inlet = i % 2 === 0;
      const active = index === (inlet ? 0 : 2);
      const opening = active ? pulse(t, 0, .065, .935, 1) : 0;
      gate.open(opening);
      for (const stream of streams) {
        stream.group.visible = opening > .35;
        if (stream.group.visible) stream.flow(.14 * (inlet ? fraction : 1 - fraction));
      }
    });
  }
  applyStage(0);
  loadChambers().then(draw).catch(() => { /* Optional surfaces never block the animation. */ });
  return {
    group, sample, sampleCycle,
    dispose() {
      abort.abort();
      for (const pump of pumps) pump(0, 0);
      shell.forEach((mesh, i) => {
        mesh.material.dispose();
        mesh.material = originals[i];
      });
      group.removeFromParent();
      const assets = new Set();
      group.traverse(child => {
        if (!child.isMesh) return;
        assets.add(child.geometry);
        assets.add(child.material);
        if (child.isInstancedMesh) child.dispose();
      });
      for (const asset of assets) asset.dispose();
    },
  };
}
