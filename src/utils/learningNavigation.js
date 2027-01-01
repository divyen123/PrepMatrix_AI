const WORKSPACE_HASHES = {
  notebook: "#notebook-preparation",
  placement: "#placement-prep",
  medical: "#medical-training",
};

export function learningWorkspacePath(workspace) {
  return WORKSPACE_HASHES[workspace] ? `/learn${WORKSPACE_HASHES[workspace]}` : "/learn";
}

export function learningItemPath(workspace, notebookId, historyId = "", recall = false) {
  const view = { notebook: "notebook", placement: "career", medical: "medical" }[workspace];
  if (!view || !notebookId) return learningWorkspacePath(workspace);
  const params = new URLSearchParams({ resume: notebookId, view });
  if (historyId) params.set("history", historyId);
  if (recall && workspace === "notebook") params.set("recall", "1");
  return `/learn?${params}`;
}

/** Opens a notebook at one of its topics. Without a notebook, opens the notebook list. */
export function learningTopicPath(notebookId, topicId) {
  const path = learningItemPath("notebook", notebookId);
  return notebookId && topicId ? `${path}&${new URLSearchParams({ topic: topicId })}` : path;
}

export function learningLocationPath(location) {
  return `${location.pathname || "/learn"}${location.search || ""}${location.hash || ""}`;
}

export function learningRouteParents(location) {
  if (location.pathname !== "/learn") return [];
  const params = new URLSearchParams(location.search || "");
  if (params.get("resume")) {
    const workspace = params.get("view") === "career" ? "placement" : params.get("view") === "medical" ? "medical" : "notebook";
    return ["/learn", learningWorkspacePath(workspace)];
  }
  const workspace = Object.keys(WORKSPACE_HASHES).find((key) => WORKSPACE_HASHES[key] === String(location.hash || "").toLowerCase());
  return workspace ? ["/learn"] : [];
}

export function learningBackDelta(trail, destination) {
  if (!Array.isArray(trail)) return 0;
  const index = trail.lastIndexOf(destination);
  return index < 0 ? 0 : trail.length - index;
}
