import * as THREE from "three";
import { createHeartMotion } from "./anatomyHeart.js";

// Coordinates are millimetres in the Y-up atlas. Particles, cellular events,
// fluid paths and timing are illustrative and enlarged for visibility.
const air = 0x60ddff, warm = 0xffbc52, blood = 0xff5260, mint = 0x5df5bb, violet = 0xc29bfd;
const tau = 2 * Math.PI;
const ease = t => THREE.MathUtils.smoothstep(t, 0, 1);
const vec = p => new THREE.Vector3(...p);
const curve = path => new THREE.CatmullRomCurve3(path.map(vec));

const ureters = [
  [[-47,-175,-16],[-33,-192,-10],[-31,-224,-6],[-33,-264,6],[-33,-290,-1],[-38,-326,-45],[-37,-355,-45],[-19,-373,-37],[-10,-379,-29]],
  [[49,-151,-24],[36,-173,-20],[30,-207,-7],[29,-252,5],[31,-294,-2],[38,-332,-42],[39,-354,-46],[28,-368,-38],[11,-379,-28]],
];
const windpipe = [[0,200,-7],[-1,163,-13],[-1,127,-20],[0,102,-28]];
const bileDuct = [[-22,-105,23],[-28,-129,3],[-29,-147,1],[-39,-166,8]];
const duodenum = [[-18,-104,36],[-40,-113,20],[-55,-142,12],[-51,-170,20],[-17,-174,40],[20,-155,31],[50,-143,30]];

function toolsFor(meshes, id, group) {
  const updates = [];
  const originals = [];
  const shape = new THREE.SphereGeometry(1, 16, 10);
  const body = meshes.get(id);
  const add = (object, step, fn) => {
    group.add(object);
    updates.push((s, t, breath) => {
      // A separate step in the guided lesson, gas exchange continues on
      // both halves of each breath when the simulator is running.
      const exchange = !!breath && step === 1;
      object.visible = exchange || step === null || s === step;
      if (!object.visible) return;
      const airflow = breath && step !== null ? ease(t) : t;
      fn?.(object, exchange ? breath.position : airflow, s);
    });
    return object;
  };
  function paint(color, opacity = 1) {
    return new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: .37, roughness: .37,
      transparent: true, opacity, depthWrite: false, depthTest: false, side: THREE.FrontSide,
    });
  }
  function tube(path, color, radius, opacity = .34, step = null) {
    const obj = new THREE.Mesh(new THREE.TubeGeometry(curve(path), path.length * 9, radius, 10), paint(color, opacity));
    obj.renderOrder = 2;
    return add(obj, step);
  }
  function cell(step, color, radius, point, fn) {
    const obj = new THREE.Mesh(shape, paint(color));
    obj.position.set(...point);
    obj.scale.setScalar(radius);
    obj.renderOrder = 4;
    return add(obj, step, fn);
  }
  function pulse(step, color, point, radius) {
    const obj = cell(step, color, radius, point, (m, t) => {
      const p = (t * 3) % 1;
      m.scale.setScalar(radius * (.3 + p * .9));
      m.material.opacity = .57 * (1 - p);
    });
    obj.renderOrder = 3;
  }
  // Move markers at constant arc speed, keeping the leading arrow tangent
  // to the 3D path. Updating instance matrices avoids a mesh per molecule.
  function flow(step, points, color, radius, count = 7, speed = 1, track = true) {
    const route = curve(points);
    if (track) tube(points, color, radius * .56, .31, step);
    const beads = new THREE.InstancedMesh(shape, paint(color), count);
    beads.frustumCulled = false;
    beads.renderOrder = 5;
    const pose = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const position = (obj, p) => {
      route.getPointAt(p, obj.position);
      route.getTangentAt(p, tangent);
      obj.quaternion.setFromUnitVectors(up, tangent);
    };
    add(beads, step, (item, t) => {
      for (let i = 0; i < count; i++) {
        const p = (t * speed + i / count) % 1;
        const r = radius * Math.min(1, p * 14, (1 - p) * 14);
        position(pose, p);
        pose.scale.set(r, r * 1.3, r);
        pose.updateMatrix();
        item.setMatrixAt(i, pose.matrix);
      }
      item.instanceMatrix.needsUpdate = true;
    });
    if (track) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.65, radius * 3.6, 12), paint(0xfff8e3));
      tip.renderOrder = 6;
      add(tip, step, (obj, t) => position(obj, .14 + .74 * ((speed * t) % 1)));
    }
  }
  // Resolve the nearest fold before blending the translucent surface. This
  // keeps deeper folds from drawing over the cortex and the lobes of the lung.
  const depth = new THREE.Mesh(body.geometry, new THREE.MeshBasicMaterial({
    transparent: true, colorWrite: false, depthWrite: true,
  }));
  depth.renderOrder = -2;
  body.add(depth);
  const original = body.material;
  body.material = original.clone();
  body.material.transparent = true;
  body.material.depthWrite = false;
  body.material.side = THREE.FrontSide;
  body.material.opacity = id === "lungs" ? .68 : .80;
  body.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float edge = pow(1. - abs(normal.z), 1.7);
      diffuseColor.a += .36 * edge;
      outgoingLight += .22 * edge * diffuseColor.rgb;
      #include <opaque_fragment>
    `);
  };
  originals.push(() => {
    depth.removeFromParent();
    depth.material.dispose();
    body.material.dispose();
    body.material = original;
  });
  // Render the measured bronchial tree through the translucent lung tissue.
  // Leave the flow paths in front so the direction remains readable in 3D.
  if (id === "lungs") {
    const branches = meshes.get("lungs_bronchi");
    const material = branches.material;
    const order = branches.renderOrder;
    branches.material = material.clone();
    branches.material.transparent = true;
    branches.material.depthWrite = false;
    branches.material.depthTest = false;
    branches.material.side = THREE.FrontSide;
    branches.material.color.setHex(0xc5d5cd);
    branches.material.opacity = .65;
    branches.renderOrder = 1;
    originals.push(() => {
      branches.material.dispose();
      branches.material = material;
      branches.renderOrder = order;
    });
  }
  function deform(transform, mesh = body) {
    const pos = mesh.geometry.attributes.position;
    const base = pos.array.slice();
    const out = new THREE.Vector3();
    updates.push((s, t) => {
      const apply = transform(s, t);
      for (let i = 0; i < base.length; i += 3) {
        out.fromArray(base, i).multiplyScalar(1000);
        apply(out);
        out.multiplyScalar(.001).toArray(pos.array, i);
      }
      pos.needsUpdate = true;
    });
    originals.push(() => { pos.array.set(base); pos.needsUpdate = true; });
  }
  function contract(pivot, amount) {
    const anchor = vec(pivot);
    deform((s, t) => {
      const scale = vec(amount(s,t));
      return v => v.sub(anchor).multiply(scale).add(anchor);
    });
  }
  return { flow, cell, add, pulse, tube, deform, contract, paint, updates, originals, shape };
}

function breathing(id, fx) {
  const { flow, cell, add, tube, deform, paint, pulse } = fx;
  if (id === "trachea") {
    flow(0,windpipe,air,2.2,10);
    flow(1,[[0,200,-7],[0,164,-13],[6,131,-16]],warm,1.55,4);
    const mucus = [[7,130,-16],[7,149,-11],[7,169,-10],[8,194,-7]];
    tube(mucus,mint,1.5,.42);
    cell(1,warm,2.3,mucus[0], (m,t) => m.scale.setScalar(1.8 + t));
    flow(2,mucus,mint,1.9,7);
    for (let i=0; i<20; i++) {
      const y = 130 + 3 * i;
      const cilium = new THREE.Mesh(new THREE.CylinderGeometry(.24,.45,3.8,6),paint(mint));
      cilium.position.set(8, y, .16 * (y-130) - 16);
      cilium.renderOrder = 4;
      add(cilium,2,(m,t) => { m.rotation.z = 1.55 + .79 * Math.sin(t * 6 * tau - i * .8); });
    }
    return;
  }
  let depth = 1;
  const volume = (s, t) => depth * (s === 0 ? ease(t) : s === 1 ? 1 : 1 - ease(t));
  deform((s, t) => {
    const k = volume(s,t);
    return v => {
      const expansion = k * THREE.MathUtils.smoothstep(175 - v.y,0,250);
      v.x *= 1 + expansion * .075;
      v.y -= expansion * 21;
      v.z *= 1 + expansion * .10;
    };
  });
  tube(windpipe,0x96bbca,9,.54);
  flow(0,windpipe,air,3.3,5);
  flow(2,windpipe.toReversed(),warm,3.3,5);
  for (const side of [-1,1]) {
    const airway = [[0,102,-28],[side*35,72,-32],[side*58,60,-23],[side*80,30,-4]];
    flow(0,airway,air,3,6);
    flow(2,airway.toReversed(),warm,3,6);
    flow(1,[[side*80,30,-4],[side*98,22,0],[side*108,13,3]],air,2.8,4,1.7);
    flow(1,[[side*107,46,6],[side*92,42,4],[side*80,35,0]],warm,2.8,4,1.7);
    pulse(1,air,[side*80,30,-4],19);
    for (let i=0;i<7;i++) {
      const angle = i*tau/7;
      cell(1,0xffc3ac,6,[side*80 + Math.cos(angle)*10,30+Math.sin(angle)*10,0],
        m => { m.material.opacity = .52; });
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1,42,18,0,tau,0,Math.PI/2),paint(0xcd6e63,.56));
    dome.material.side = THREE.DoubleSide;
    dome.renderOrder = -1;
    add(dome,null,(m,t,s) => {
      const k = volume(s,t);
      m.position.set(side*60,-84-6*k,-24);
      m.scale.set(73, (side<0?69:60) - k*20, 90);
    });
  }
  return volumeMl => { depth = volumeMl / 500; };
}

function signals(id, fx) {
  const { flow, pulse, cell } = fx;
  if (id === "brain") {
    for (const side of [-1,1]) {
      flow(0,[[side*30,335,86],[side*14,337,25],[side*10,340,4],[side*33,356,-53],[side*32,350,-100]],warm,2.4);
      pulse(0,warm,[side*32,350,-100],24);
      flow(1,[[side*40,412,-26],[side*24,376,-21],[side*8,342,-23],[side*4,303,-52],[-side*3,264,-50]],warm,2.6);
      pulse(1,warm,[side*40,412,-26],22);
      flow(2,[[side*4,268,-50],[side*16,304,-55],[side*28,316,-74],[side*13,342,-47],[side*31,389,-27]],mint,2.55);
      pulse(2,mint,[side*28,316,-74],21);
    }
  } else {
    for (const side of [-1,1]) {
      const stimulus = [[side*18,229,-1],[side*23,214,-8],[side*16,201,-6]];
      flow(0,stimulus,air,1,5);
      flow(2,stimulus,air,.78,2,.42);
      flow(1,[[side*17,196,-6],[side*20,187,-5],[side*30,182,-2],[side*38,169,-6]],warm,1.1);
      pulse(1,warm,[side*16,194,-5],8);
      flow(2,[[side*13,196,-7],[side*6,217,1],[side*7,228,1]],warm,.95,5);
      cell(2,air,2.5,stimulus[0],(m,t)=> m.scale.setScalar(2.6 - 2*t));
    }
  }
}

function digestion(id, fx) {
  const { flow, cell, deform, pulse, add, paint } = fx;
  if (id === "esophagus") {
    const path = curve([[0,215,-15],[0,178,-18],[0,142,-27],[0,102,-37],[1,43,-40],[1,2,-30],[6,-37,-13],[18,-69,8],[29,-81,15]]);
    const position = (s,t) => [0,.14,.86][s] + [.14,.72,.14][s] * ease(t);
    cell(null,warm,8,[0,0,0],(m,t,s) => {
      path.getPointAt(position(s,t),m.position);
      m.scale.set(8,13,8);
    });
    for (const [phase,p] of [[0,.072],[2,.944]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(9,1.7,10,40),paint(mint));
      path.getPointAt(p,ring.position);
      ring.rotation.x = Math.PI / 2;
      ring.renderOrder = 5;
      add(ring,phase,(m,t) => m.scale.setScalar(.44 + .71 * Math.sin(Math.PI*t)));
    }
    deform((s,t) => {
      const center = path.getPointAt(position(s,t));
      return v => {
        const dy = v.y - center.y;
        const k = 1 + .45*Math.exp(-dy*dy/170) - .53*Math.exp(-((dy-19)**2)/110);
        v.x = center.x + (v.x-center.x)*k;
        v.z = center.z + (v.z-center.z)*k;
      };
    });
  } else if (id === "stomach") {
    flow(0,[[12,-48,-2],[25,-70,13],[60,-83,16],[70,-106,34]],warm,3.8,6);
    deform((s,t) => {
      const volume = s===0 ? ease(t) : s===1 ? 1 : 1-ease(t);
      const front = 80 - ((t*2)%1)*115;
      return v => {
        const turn = s===1 ? Math.exp(-((v.x-front)**2)/260) : 0;
        v.z = 28 + (v.z-28)*(1+volume*.09-turn*.23);
        v.y = -90 + (v.y+90)*(1+volume*.13-turn*.17);
      };
    });
    for(let i=0;i<24;i++) {
      cell(1,i%3 ? warm : mint,3,[0,0,0],(m,t) => {
        const a = i*2.4 + t*tau*(1.8+i%3*.25);
        m.position.set(43+Math.cos(a)*(15+i*.55),-106+Math.sin(a)*15+Math.cos(a)*11,39+Math.sin(a*.7)*14);
        m.scale.setScalar(3.5 - 1.65*t);
      });
    }
    flow(2,[[67,-98,31],[42,-121,50],[8,-130,53],[-20,-128,41],[-34,-111,26]],warm,3,8);
    pulse(2,mint,[-20,-128,42],10);
  } else if (id === "small-intestine") {
    flow(0,duodenum,warm,4,10);
    flow(0,[[-46,-145,-3],[-53,-157,15],[-30,-175,30],[1,-166,37]],mint,3.5);
    for (let i=0;i<6;i++) {
      const x=7 + 12*i, y=-211-8*Math.sin(i);
      flow(1,[[x,y,34],[x+2,y+9,52],[x-1,y+17,74]],air,2.6,4,1.3,false);
      pulse(1,mint,[x,y+6,50],9);
    }
    const ileum = [[23,-342,28],[-8,-333,32],[-28,-350,26],[-44,-325,34],[-43,-297,31],[-70,-287,19],[-84,-279,17]];
    flow(2,ileum,warm,4,8);
    deform((s,t) => {
      const k = s===1 ? 0 : 3.8;
      return v => { v.z += k * Math.sin((v.y - v.x) * .055 - t*tau*2); };
    });
  } else {
    const colon = [[-85,-274,19],[-82,-227,2],[-80,-200,-1],[-77,-145,13],[-43,-145,55],[9,-146,66],
      [40,-143,62],[86,-123,17],[81,-155,-10],[74,-178,-19],[79,-226,-13],[80,-251,-1]];
    const rectum = [[80,-251,-1],[71,-273,12],[38,-312,15],[23,-326,1],[0,-323,-38],[0,-350,-70],[2,-389,-59]];
    flow(0,[[-53,-285,22],[-85,-274,19],[-82,-227,2]],warm,4.5,5);
    flow(1,colon,warm,4,15);
    for(const x of [-46,-16,14,44]) flow(1,[[x,-144,52],[x,-126,67],[x,-111,76]],air,3,4,1.2,false);
    flow(2,rectum,warm,6,5);
    const routes = [curve(colon.slice(0,3)),curve(colon),curve(rectum)];
    deform((s,t) => {
      const point = routes[s].getPointAt(ease(t));
      return v => v.lerp(point, .24 * Math.exp(-v.distanceToSquared(point)/900));
    });
  }
}

function glands(id, fx) {
  const {flow, cell, pulse, contract, tube} = fx;
  if (id === "liver") {
    flow(0,[[-12,-137,16],[-16,-95,28],[-34,-84,33],[-65,-69,25]],warm,3.5);
    flow(0,[[-16,-95,28],[4,-84,42],[37,-71,51]],warm,2.6);
    for (const [x,y,z] of [[-70,-71,25],[-40,-46,10],[18,-75,48]]) {
      for (let i=0;i<12;i++) {
        const a = 2.4*i, d = Math.sqrt(i);
        const pos=[x+3.9*d*Math.cos(a),y+3.9*d*Math.sin(a),z+i*.8];
        cell(1,mint,3,pos,(m,t) => m.scale.setScalar(3.8*ease(t*3-i/6)));
        cell(2,mint,3,pos,(m,t) => m.scale.setScalar(3.8*(1-ease(t*3-i/6))));
      }
      flow(2,[[x,y,z],[-32,-56,-10],[-18,-38,-26]],warm,3.1);
    }
  } else if (id === "pancreas") {
    const duct=[[51,-129,-5],[40,-131,1],[24,-133,13],[9,-140,25],[-12,-145,27],[-29,-157,23],[-39,-166,13]];
    for(const p of duct.slice(0,-1)) {
      const bud = [p[0]+5,p[1]+8,p[2]+4];
      pulse(0,mint,bud,5);
      flow(0,[bud,p],mint,1.5,3,1.5,false);
    }
    flow(1,duct,mint,2.15,9);
    tube(duodenum.slice(1,5),0xcf786a,13,.45,2);
    flow(2,[duct.at(-2),duct.at(-1),[-51,-166,17],[-29,-175,35]],mint,2.2);
    for(let i=0;i<8;i++) {
      cell(2,warm,2,[-51,-166,17],(m,t)=>{
        m.position.set(-51+22*t+i%3*3,-165-t*10+Math.sin(i*2.4)*t*9,18+11*t+Math.cos(i)*t*6);
        m.scale.setScalar(4-2.4*t);
      });
    }
  } else if (id === "gallbladder") {
    const neck = [[-22,-105,23],[-29,-100,27],[-43,-109,33],[-54,-128,51]];
    flow(0,[[-24,-87,33],...neck],mint,1.65);
    for (const k of [-1,1]) flow(1,[[-48,-119,41],[-48+k*10,-120,43],[-48+k*18,-118,44]],air,1.6,4);
    flow(2,[...neck.slice(1).reverse(),...bileDuct],mint,1.8,9);
    contract(neck[1],(s,t) => {
      const v = s===0 ? .8 + .2*ease(t) : s===1 ? 1-.09*t : .91-.29*ease(t);
      return [v,v,v];
    });
  } else {
    const artery=[[4,-117,24],[33,-116,9],[52,-112,-1],[82,-104,-8],[94,-99,-18]];
    flow(0,artery,blood,2.65);
    for (const k of [-1,1]) {
      flow(0,[artery.at(-1),[87,-94+k*15,-25],[83,-92+k*22,-35]],blood,1.9,4);
      const center=[88,-108+11*k,-12+8*k];
      cell(1,violet,6,center,(m,t)=>m.scale.setScalar(5+1.5*Math.sin(t*tau)));
      cell(1,blood,3.3,center,(m,t)=>{
        m.position.x=88-17*(1-ease(t));
        m.scale.setScalar(3.5*(1-ease((t-.48)*2.6)));
      });
    }
    pulse(2,violet,[85,-94,-21],20);
    for(let j=0;j<7;j++) {
      const a=j*tau/7;
      cell(2,violet,3,[85+Math.cos(a)*10,-94+Math.sin(a)*10,-21],(m,t)=>m.scale.setScalar(2+2*ease(t)));
    }
  }
}

function urinary(id, fx) {
  const {flow, pulse, contract, cell, tube} = fx;
  if (id === "kidneys") {
    ureters.forEach((path,i) => {
      const sign = i ? 1 : -1;
      const y = i ? -148 : -168;
      const x = 64*sign;
      flow(0,[[3,y+9,-7],[36*sign,y,-14],[x,y,-19]],blood,3.1,5);
      const coil = Array.from({length:18},(_,j) => [x+Math.cos(j)*10,y+Math.sin(j)*9,-15+j*.72]);
      tube(coil,blood,2,.88,0);
      pulse(0,warm,[x,y,-15],15);
      const tubule=[[x,y,-12],[x-10*sign,y-12,-12],[x,y-21,-7],[x-4*sign,y-37,-6],[x-10*sign,y-21,-4],path[0]];
      flow(1,tubule,warm,2.55,6);
      flow(1,[tubule[2],[sign*48,y-19,-6],[sign*13,y-14,-3]],air,2.7,5);
      flow(2,path,warm,2.65,8);
    });
  } else {
    const outlet = [[0,-396,-29],[0,-410,-31],[0,-422,-29]];
    for(const p of ureters) {
      tube(p.slice(-3),0xe7af81,1.75,.75);
      flow(0,[...p.slice(-3),[0,-384,-24]],warm,1.65,5);
    }
    tube(outlet,0xd68c78,2.8,.64);
    flow(2,outlet,warm,1.55,4,1.8);
    const size = (s,t) => s===0 ? .81+.37*ease(t) : s===1 ? 1.18 : 1.18-.4*ease(t);
    contract(outlet[0],(s,t)=>[size(s,t),size(s,t),size(s,t)]);
    cell(null,warm,1,[0,-385,-24],(m,t,s)=>{
      const k = size(s,t);
      m.scale.set(23*k,13*k,23*k);
      m.position.y = -396 + 15*k;
      m.material.opacity=.52;
    });
    for(const k of [-1,1]) {
      flow(1,[[k*32,-378,-14],[k*40,-372,-15],[k*43,-356,-21]],mint,1.35,4);
      pulse(1,mint,[k*32,-378,-14],6);
    }
  }
}

const processes = {
  brain: signals, thyroid: signals, trachea: breathing, lungs: breathing,
  esophagus: digestion, stomach: digestion, "small-intestine": digestion, "large-intestine": digestion,
  liver: glands, gallbladder: glands, spleen: glands, pancreas: glands,
  kidneys: urinary, bladder: urinary,
};

export function createOrganMotion(id, meshes, draw) {
  if (id === "heart") return createHeartMotion({ meshes, draw });
  const group = new THREE.Group();
  group.scale.setScalar(.001);
  const fx = toolsFor(meshes,id,group);
  const setDepth = processes[id](id,fx);
  return {
    group,
    sample(s,t) {
      if (id === "lungs") setDepth(500);
      for (const update of fx.updates) update(s,t);
    },
    sampleCycle(state) {
      setDepth(state.volume);
      for (const update of fx.updates) update(state.pin,state.t,state);
    },
    dispose() {
      group.removeFromParent();
      fx.originals.forEach(restore => restore());
      group.traverse(obj => {
        if (!obj.isMesh) return;
        if (obj.geometry !== fx.shape) obj.geometry.dispose();
        obj.material.dispose();
        if (obj.isInstancedMesh) obj.dispose();
      });
      fx.shape.dispose();
    },
  };
}
