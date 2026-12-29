import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { registerDeploymentHealth } from "./deploymentHealth.js";

test("health reports the Render commit without caching", async (t) => {
  const app = express();
  registerDeploymentHealth(app, { RENDER_GIT_COMMIT: "abc123" });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { status: "ok", commit: "abc123" });
});
