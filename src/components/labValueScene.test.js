import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Matrix4, OrthographicCamera, Vector3 } from "three";
import { fitValueCamera } from "./labValueScene.js";

test("adding the ninth value shrinks the view and popping restores it without resetting the camera", () => {
  for (const stack of [true, false]) {
    const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 100);
    const target = new Vector3();
    camera.position.set(10, 13, 40);
    camera.lookAt(target);
    camera.zoom = 1.2;
    const fit = count => fitValueCamera(camera, target, 600, 360, count, stack);
    const start = fit(8);
    assert.ok(fit(9).spacing < start.spacing);
    assert.deepEqual(fit(8), start);
    assert.equal(camera.zoom, 1.2);
    assert.ok(camera.position.clone().sub(target).distanceTo(new Vector3(10, 13, 40)) < 1e-8);
  }
});

test("the complete rack or rail fits after resizing and orbiting even at the trace and output limits", () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 100);
  const target = new Vector3();
  const viewport = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  for (const [width, height] of [[320, 180], [744, 364], [1400, 320]]) {
    for (const stack of [true, false]) {
      for (const count of [9, 24, 64]) {
        for (const yaw of [-.8, 0, .8]) {
          camera.position.setFromSphericalCoords(43, .9, yaw).add(target);
          camera.lookAt(target);
          const { railWidth, rackHeight } = fitValueCamera(camera, target, width, height, count, stack);
          const bounds = new Box3(new Vector3(-railWidth / 2, -.51, -1.06),
            new Vector3(railWidth / 2, stack ? rackHeight : 3.94, 1.06));
          bounds.applyMatrix4(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
          assert.ok(viewport.containsBox(bounds), JSON.stringify({ width, height, stack, count, yaw }));
        }
      }
    }
  }
});
