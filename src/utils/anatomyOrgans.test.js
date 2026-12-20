import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ANATOMY_ORGANS } from "./anatomyOrgans.js";
import { motionGuide } from "./anatomyGuide.js";

function readModel(name) {
  const glb = readFileSync(new URL(`../assets/anatomy/${name}.glb`, import.meta.url));
  assert.equal(glb.toString("ascii", 0, 4), "glTF");
  assert.equal(glb.readUInt32LE(8), glb.length);
  const document = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  assert.match(document.asset.copyright, /BodyParts3D/u);
  return document;
}

test("the Blender export and lessons have exactly the same set of selectable organs", () => {
  const document = readModel("human");
  const primary = new Set();
  const groups = new Set();
  for (const node of document.nodes) {
    const { organ, part } = node.extras;
    const mesh = document.meshes[node.mesh];
    assert.ok(mesh.primitives.every(p => document.accessors[p.attributes.POSITION].count > 0), part);
    if (part === "skin" || part === "bones") continue;
    groups.add(organ);
    if (organ === part) primary.add(organ);
  }
  const ids = new Set(ANATOMY_ORGANS.map(o => o.id));
  assert.deepEqual(groups, ids);
  assert.deepEqual(primary, ids);
});

test("each organ is individually addressable by a unique model ID and name", () => {
  const ids = ANATOMY_ORGANS.map(organ => organ.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ANATOMY_ORGANS.map(organ => organ.name)).size, ids.length);
  for (const id of [
    "brain", "thyroid", "trachea", "lungs", "heart", "esophagus", "stomach", "liver",
    "gallbladder", "pancreas", "spleen", "small-intestine", "large-intestine", "kidneys", "bladder",
  ]) {
    assert.ok(ids.includes(id), `Missing lesson for ${id}`);
  }
});

test("each lesson has a distinct description and landmark per animated phase", () => {
  for (const { id, name, system, description, steps, phases, source } of ANATOMY_ORGANS) {
    assert.equal(steps.length, id === "heart" ? 4 : 3, id);
    assert.equal(new Set(steps).size, steps.length, id);
    assert.equal(phases.length, steps.length, id);
    assert.equal(motionGuide[id].pins.length, steps.length, id);
    for (const [label, x, y, z] of motionGuide[id].pins) {
      assert.ok(label && [x,y,z].every(Number.isFinite), id);
    }
    for (const text of [name, system, description, ...steps, ...phases, source.label]) {
      assert.ok(text.trim(), id);
    }
    const link = new URL(source.url);
    assert.equal(link.protocol, "https:", id);
    assert.notEqual(link.pathname, "/", id);
  }
});

test("the skeleton, heart chambers and large vessels share the atlas coordinate frame", () => {
  const skeleton = readModel("skeleton");
  const chambers = readModel("chambers");
  function bounds(model, name) {
    const node = model.nodes.find(n => n.name === name);
    const index = model.meshes[node.mesh].primitives[0].attributes.POSITION;
    return model.accessors[index];
  }
  for (const part of ["skull","teeth","jaw","ribs","spine","arms","hands","pelvis","legs","feet"]) {
    assert.ok(bounds(skeleton,part).count > 1000);
  }
  assert.ok(bounds(skeleton,"skull").max[1] > .42);
  assert.ok(bounds(skeleton,"feet").min[1] < -1.2);
  for (const part of ["rightAtrium","rightVentricle","leftAtrium","leftVentricle","pulmonaryArteries","pulmonaryVeins"]) {
    const { min, max } = bounds(chambers,part);
    assert.ok(min[1] > -.04 && max[1] < .14, part);
  }
});
