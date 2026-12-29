// Render supplies RENDER_GIT_COMMIT for Git-backed services.
export function registerDeploymentHealth(app, env = process.env) {
  app.get("/api/health", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ status: "ok", commit: env.RENDER_GIT_COMMIT || null });
  });
}
