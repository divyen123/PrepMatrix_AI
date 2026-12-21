import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Crosshair, Minus, Plus, Tags } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import modelUrl from "../assets/anatomy/human.glb?url";

// Approximate surface territories on the atlas mesh, in millimetres.
// These are teaching boundaries, not a segmentation of individual gyri.
function region(x, y, z) {
  if ((y < 323 && Math.abs(x) < 16 && z > -58) || y < 296) return "brainstem";
  if (y < 344 + .11 * (z + 70) && z < -42 && Math.abs(x) < 56) return "cerebellum";
  if (z < -86 + .23 * (y - 365)) return "occipital";
  if (y < 362 - .29 * (z + 12) && z < 23) return "temporal";
  if (z > -27 - .39 * (y - 398)) return "frontal";
  return "parietal";
}

const anchors = {
  frontal: [45, 393, 26], parietal: [47, 401, -62], temporal: [61, 349, -25],
  occipital: [41, 362, -99], cerebellum: [38, 321, -72], brainstem: [10, 294, -40],
};

function brainScene(host, parts, choose, fail) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  const controls = new AbortController();
  const { signal } = controls;
  const camera = new THREE.OrthographicCamera(-130,130,130,-130,1,1400);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minZoom = .72;
  orbit.maxZoom = 3;
  const world = new THREE.Scene();
  const light = new THREE.DirectionalLight(0xfff5f2, 2.2);
  light.position.set(.65,1,.34);
  const rim = new THREE.DirectionalLight(0xb5d3ff,1.6);
  rim.position.set(-1,.4,-1);
  world.add(light, rim, new THREE.HemisphereLight(0xffeced,0x91aeeb,1.6));
  const material = new THREE.MeshStandardMaterial({ roughness: .55, vertexColors: true });
  const tags = parts.map(part => {
    const button = document.createElement("button");
    button.className = "brain-tag";
    button.type = "button";
    button.textContent = part.name;
    button.style.setProperty("--tone", part.color);
    button.addEventListener("click", () => choose(part.id), { signal });
    host.append(button);
    return { button, point: new THREE.Vector3(...anchors[part.id]) };
  });
  let mesh, selected, showLabels = true, width, height, request, down, hover, paint;
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  function draw() {
    if (request || signal.aborted) return;
    request = requestAnimationFrame(() => {
      request = null;
      renderer.render(world, camera);
      const side = camera.position.x < 0 ? -1 : 1;
      const boxes = [];
      for (const { button, point } of tags) {
        point.x = Math.abs(point.x) * side;
        const p = point.clone().project(camera);
        button.hidden = !showLabels || !mesh || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
        if (button.hidden) continue;
        const x = THREE.MathUtils.clamp((1+p.x)*width/2, button.offsetWidth/2+3, width-button.offsetWidth/2-3);
        const y = THREE.MathUtils.clamp((1-p.y)*height/2, 16, height-16);
        const half = button.offsetWidth/2;
        if (boxes.some(box => Math.abs(x-box.x) < half+box.half+2 && Math.abs(y-box.y)<29)) {
          button.hidden = true;
          continue;
        }
        boxes.push({x,y,half});
        button.style.left = x+"px";
        button.style.top = y+"px";
      }
    });
  }
  function tint() {
    const palette = parts.map(({id,color}, i) => {
      tags[i].button.setAttribute("aria-pressed",String(selected === id));
      const strength = id === hover ? 1.25 : id === selected ? 1.05 : selected ? .52 : .93;
      return new THREE.Color(color).multiplyScalar(strength);
    });
    paint?.(palette);
    draw();
  }
  function resize() {
    width = host.clientWidth || 1;
    height = host.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.setSize(width,height,false);
    camera.top = Math.max(103,114 * height / width);
    camera.right = camera.top * width / height;
    camera.bottom = -camera.top;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    draw();
  }
  function reset() {
    camera.position.set(430,412,-6);
    orbit.target.set(0,357,-30);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    orbit.update();
    draw();
  }
  function pick(e) {
    if (!mesh) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
    ray.setFromCamera(pointer,camera);
    const hit = ray.intersectObject(mesh)[0];
    return hit && region(hit.point.x,hit.point.y,hit.point.z);
  }
  canvas.addEventListener("pointerdown", e => { down = e.button === 0 && e.isPrimary ? e : null; }, {signal});
  canvas.addEventListener("pointermove", e => {
    if (down && Math.hypot(e.clientX-down.clientX, e.clientY-down.clientY)>5) down = null;
    if (e.buttons) return;
    const id = pick(e);
    if (id !== hover) {
      hover = id;
      canvas.style.cursor = id ? "pointer" : "grab";
      tint();
    }
  }, {signal});
  canvas.addEventListener("pointerup", e => {
    const id = down && pick(e);
    down = null;
    if (id) choose(id);
  }, {signal});
  canvas.addEventListener("pointercancel", () => { down = null; }, {signal});
  canvas.addEventListener("webglcontextlost", fail, {signal});
  orbit.addEventListener("change",draw);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  reset();
  async function load() {
    const response = await fetch(modelUrl, { signal });
    if (!response.ok) throw new Error("Atlas unavailable");
    const model = await new GLTFLoader().parseAsync(await response.arrayBuffer(),"");
    const geometry = model.scene.getObjectByName("brain")?.geometry.clone();
    model.scene.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); });
    if (!geometry) throw new Error("Brain unavailable");
    if (signal.aborted) return geometry.dispose();
    geometry.scale(1000,1000,1000);
    geometry.computeVertexNormals();
    const {position,normal} = geometry.attributes;
    const indices = geometry.index.array;
    const shade = new Float32Array(position.count);
    const counts = new Uint16Array(position.count);
    const a = new THREE.Vector3(), b = a.clone(), n = a.clone();
    for (let i=0;i<indices.length;i+=3) {
      const tri = indices.subarray(i,i+3);
      tri.forEach((j,k) => {
        a.fromBufferAttribute(position,j);
        b.fromBufferAttribute(position,tri[(k+1)%3]);
        shade[j] += b.sub(a).normalize().dot(n.fromBufferAttribute(normal,j));
        counts[j]++;
      });
    }
    // Blend across the original triangles and darken recessed folds.
    const zones = new Uint8Array(position.count);
    const lookup = new Map(parts.map((part,i)=>[part.id,i]));
    shade.forEach((value,i) => {
      a.fromBufferAttribute(position,i);
      zones[i] = lookup.get(region(a.x,a.y,a.z));
      shade[i] = THREE.MathUtils.clamp(.94-1.9*value/(counts[i]||1),.24,1);
    });
    const colors = new THREE.BufferAttribute(new Float32Array(position.count*3),3);
    geometry.setAttribute("color",colors);
    paint = palette => {
      for (let i=0;i<zones.length;i++) {
        const tone = palette[zones[i]];
        colors.setXYZ(i,tone.r*shade[i],tone.g*shade[i],tone.b*shade[i]);
      }
      colors.needsUpdate = true;
    };
    mesh = new THREE.Mesh(geometry,material);
    world.add(mesh);
    tint();
  }
  return {
    load, reset,
    zoom(factor) { camera.zoom = THREE.MathUtils.clamp(camera.zoom*factor,orbit.minZoom,orbit.maxZoom); camera.updateProjectionMatrix(); draw(); },
    update(id, labels) { selected = id; showLabels = labels; tint(); },
    dispose() {
      controls.abort();
      observer.disconnect();
      orbit.dispose();
      cancelAnimationFrame(request);
      material.dispose();
      mesh?.geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.replaceChildren();
    },
  };
}

const outlines = [
  "M122 18 C69 8 10 40 13 90 Q15 127 68 112 L116 87Z",
  "M122 18 Q182 5 218 62 L190 106 L116 87Z",
  "M68 112 L116 87 L190 106 Q161 145 104 144 Q66 147 68 112Z",
  "M218 62 Q266 139 177 132 L190 106Z",
  "M151 130 Q225 120 208 159 Q185 187 149 166Z",
  "M123 144 L150 134 L158 183 L138 185Z",
];

export default function BrainExplorer({ parts, selected, onSelect, quiz }) {
  const host = useRef(null);
  const scene = useRef(null);
  const callback = useRef(onSelect);
  const [state, setState] = useState("loading");
  const [labels, setLabels] = useState(true);
  useLayoutEffect(() => { callback.current = onSelect; },[onSelect]);
  useEffect(() => {
    let active = true;
    const fail = error => {
      if (!active) return;
      console.warn("Brain explorer switched to an interactive diagram", error);
      setState("flat");
    };
    try {
      scene.current = brainScene(host.current,parts,id=>callback.current(id),fail);
      scene.current.load().then(()=>{ if (active) setState("ready"); }).catch(fail);
    } catch (error) { fail(error); }
    return () => { active = false; scene.current?.dispose(); scene.current = null; };
  }, [parts]);
  useLayoutEffect(() => { scene.current?.update(selected, labels && !quiz); }, [state,selected,labels,quiz]);
  return <div className="brain-view">
    <div className="brain-scene" ref={host} hidden={state === "flat"}/>
    {state === "loading" && <div className="atlas-loading">Opening model…</div>}
    {state === "flat" ? <><div className="study-caption">WebGL unavailable · Interactive diagram</div>
    <svg className="brain-diagram" viewBox="0 0 250 200" aria-label="Interactive brain diagram">
      {parts.map(({id,name,color},i)=><path key={id} role="button" tabIndex={0} d={outlines[i]} aria-label={quiz ? "Region "+(i+1) : name}
        onClick={()=>onSelect(id)} onKeyDown={event=>{if (["Enter"," "].includes(event.key)) onSelect(id);}}
        opacity={!selected || id===selected ? 1 : .5} fill={color} stroke="#0a1d2c"/>)}
    </svg></> : <div className="study-bar">
      {!quiz && <button type="button" className="study-btn" aria-pressed={labels} onClick={()=>setLabels(!labels)}><Tags size={15}/>Labels</button>}
      <button className="study-btn" type="button" aria-label="Zoom out" onClick={()=>scene.current?.zoom(.8)}><Minus size={15}/></button>
      <button className="study-btn" type="button" aria-label="Zoom in" onClick={()=>scene.current?.zoom(1.25)}><Plus size={15}/></button>
      <button className="study-btn" type="button" aria-label="Reset brain view" onClick={()=>scene.current?.reset()}><Crosshair size={15}/></button>
    </div>}
  </div>;
}
