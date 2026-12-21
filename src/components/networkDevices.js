import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const silver = 0xb4c7de, graphite = 0x273957, recess = 0x071125, white = 0xf1f9ff;
const box = (w, h, d, radius) => radius
  ? new RoundedBoxGeometry(w, h, d, radius > .03 ? 2 : 1, radius)
  : new THREE.BoxGeometry(w, h, d);
const face = points => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));

// A real texture on the tilted monitor, readable even when the student
// zooms all the way in. Redraw only on a change of content or delivery.
export function addNetworkDisplay(device) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext("2d");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.456, .816)
    .translate(0, .023, .083).rotateX(-.2).translate(0, .825, -.22),
  new THREE.MeshBasicMaterial({ map }));
  device.add(panel);
  let previous = "";
  return (title, message, done = false) => {
    const key = JSON.stringify([title, message, done]);
    if (previous === key) return;
    previous = key;
    const gradient = ctx.createLinearGradient(0, 0, 390, 288);
    gradient.addColorStop(0, done ? "#16aa76" : "#396dca");
    gradient.addColorStop(1, done ? "#075e50" : "#102657");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#07183270";
    ctx.fillRect(0, 0, 512, 58);
    for (const x of [28, 52, 76]) {
      ctx.fillStyle = x === 28 ? "#69ffd4" : "#bddeff";
      ctx.beginPath();
      ctx.arc(x, 29, 7, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 32px system-ui";
    ctx.fillText(title, 261, 40, 305);
    ctx.font = "bold 94px system-ui";
    ctx.fillText(message, 256, 202, 448);
    map.needsUpdate = true;
  };
}

// Local screen coordinates keep the artwork flush with the tilted glass.
function computer(add, accent) {
  add(box(.76, .066, .39, .03).translate(0, .033, -.225), silver);
  add(box(.24, .48, .13, .027).translate(0, .28, -.265), silver);
  const panel = (shape, ...finish) => add(shape.rotateX(-.2).translate(0, .825, -.22), ...finish);
  panel(box(1.59, .99, .124, .06), silver);
  panel(box(1.55, .918, .074, .036).translate(0, .023, .034), recess);
  panel(new THREE.PlaneGeometry(1.456, .816).translate(0, .023, .073),
    new THREE.Color(0x245ada).lerp(new THREE.Color(accent), .38), true, 0x101e58);
  panel(box(.082, .017, .01).translate(.598, -.46, .062), accent, true);
  for (let i = 0; i < 3; i++) {
    panel(new THREE.CircleGeometry(.018, 10).translate(-.636 + .06 * i, .352, .076), i ? white : accent, true);
  }
  // Envelope and trailing lines remain legible when the whole route is in view.
  panel(face([[-.215, .208], [.405, .208], [.095, -.016]]).translate(0, 0, .076), white, true);
  panel(face([[-.23, .164], [.095, -.074], [.42, .164], [.42, -.18], [-.23, -.18]])
    .translate(0, 0, .076), white, true);
  for (let i = 0; i < 3; i++) {
    const length = i === 1 ? .28 : .16;
    panel(new THREE.PlaneGeometry(length, .035).translate(-.304 - length / 2, .11 - i * .095, .076), accent, true);
  }
  for (let i = -4; i <= 4; i++) {
    panel(box(.04, .12, .006).translate(.092 * i, .29, -.061), graphite);
  }

  add(box(1.12, .055, .37, .026).translate(-.094, .0275, .313), silver);
  add(box(1.06, .014, .316).translate(-.094, .057, .313), recess);
  for (let row = 0; row < 3; row++) {
    for (let key = 0; key < 10; key++) {
      if (row === 2 && key > 3 && key < 7) continue;
      const space = row === 2 && key === 3;
      const x = -.56 + .1035 * (space ? 4.5 : key);
      add(box(space ? .399 : .088, .021, .081).translate(x, .073, .214 + row * .098),
        key === 9 && row === 1 ? accent : 0x546987);
    }
  }
  add(box(.186, .095, .269, .046).translate(.635, .048, .293), silver);
  add(box(.028, .025, .069, .01).translate(.635, .091, .238), graphite);
}

function ethernetSwitch(add, accent) {
  add(box(1.55, .109, .859, .039).translate(0, .0545, 0), recess);
  add(box(1.702, .445, .966, .06).translate(0, .284, 0), silver);
  add(box(1.649, .333, .094, .044).translate(0, .274, .449), graphite);
  add(box(1.47, .19, .021).translate(0, .25, .499), 0x8397b4);
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * .18;
    // Eight sockets with recessed latches, gold contacts and link lights.
    add(box(.15, .118, .012).translate(x, .26, .51), recess);
    add(box(.066, .028, .012).translate(x, .187, .51), recess);
    for (let j = -1; j <= 1; j++) {
      add(box(.02, .039, .006).translate(x + j * .032, .299, .516), 0xe2b261);
    }
    add(box(.073, .03, .009).translate(x, .39, .497), i === 6 ? 0xffbd59 : i % 3 ? accent : 0x57728d, true);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      add(box(.027, .006, .416).translate(side * (.516 + .052 * i), .506, 0), graphite);
    }
    add(box(.01, .044, .71).translate(side * .85, .245, 0), accent, true);
  }
  add(box(.897, .016, .634, .008).translate(0, .507, 0), 0x203754);
  for (const angle of [0, Math.PI]) {
    const arrow = face([[-.356, .075], [.163, .075], [.163, .015], [.362, .139],
      [.163, .263], [.163, .203], [-.356, .203]]);
    add(arrow.rotateZ(angle).rotateX(-Math.PI / 2).translate(0, .519, 0), angle ? accent : white, true);
  }
}

function router(add, accent) {
  function band(top, bottom, height, center, color, glow = false) {
    add(new THREE.CylinderGeometry(top, bottom, height, 40).translate(0, center, 0), color, glow);
  }
  band(.51, .459, .082, .041, graphite);
  band(.552, .51, .052, .108, 0x5276ae);
  band(.552, .552, .328, .298, 0x3563ad);
  band(.543, .543, .08, .502, recess);
  band(.546, .546, .037, .502, accent, true);
  band(.552, .552, .093, .5885, 0x5185c5);
  band(.508, .552, .051, .6605, 0x8ab8ee);
  band(.485, .485, .01, .691, 0x1a4c98);
  for (let i = 0; i < 4; i++) {
    const arrow = face([[.064, -.055], [.241, -.055], [.241, -.142], [.44, 0],
      [.241, .142], [.241, .055], [.064, .055]]);
    add(arrow.rotateZ(Math.PI * (.25 + .5 * i)).rotateX(-Math.PI / 2).translate(0, .699, 0), white, true);
  }
  add(box(.538, .176, .092, .04).translate(0, .296, .514), graphite);
  for (const x of [-.15, -.05, .05, .15]) {
    add(new THREE.CircleGeometry(.026, 12).translate(x, .296, .562), x === .15 ? 0xffbd59 : accent, true);
  }
  for (let i = -3; i <= 3; i++) {
    for (const side of [-1, 1]) {
      add(box(.039, .164, .009).translate(0, .293, .552).rotateY(side * Math.PI / 2 + i * .158), graphite);
    }
  }
}

// All the details on a device are static. Bake them into two draws so even a
// fully populated network has just one lit and one luminous mesh per device.
export function createNetworkDevice(kind, accent = 0x5df4d5) {
  const solid = [], luminous = [];
  function add(geometry, color, glow = false, bottom = color) {
    const shape = geometry.index ? geometry.toNonIndexed() : geometry;
    shape.deleteAttribute("uv");
    const { position } = shape.attributes;
    const colors = new Float32Array(position.count * 3);
    const top = new THREE.Color(color), base = new THREE.Color(bottom);
    const tint = new THREE.Color();
    if (bottom !== color) shape.computeBoundingBox();
    for (let i = 0; i < position.count; i++) {
      if (bottom === color) top.toArray(colors, i * 3);
      else {
        const { min, max } = shape.boundingBox;
        tint.lerpColors(base, top, (position.getY(i) - min.y) / (max.y - min.y)).toArray(colors, i * 3);
      }
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    (glow ? luminous : solid).push(shape);
  }
  const build = { pc: computer, switch: ethernetSwitch, router }[kind];
  build(add, accent);
  const device = new THREE.Group();
  device.add(
    new THREE.Mesh(mergeGeometries(solid), new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: .23, roughness: .4,
    })),
    new THREE.Mesh(mergeGeometries(luminous), new THREE.MeshBasicMaterial({ vertexColors: true })),
  );
  return device;
}
