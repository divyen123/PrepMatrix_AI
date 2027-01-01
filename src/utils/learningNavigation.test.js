import assert from "node:assert/strict";
import test from "node:test";
import { learningBackDelta, learningItemPath, learningLocationPath, learningRouteParents, learningTopicPath, learningWorkspacePath } from "./learningNavigation.js";
import { workspaceParent } from "../hooks/useWorkspaceHistory.js";

test("learning workspaces and saved items have stable parent routes", () => {
  for (const [workspace, view] of [["notebook", "notebook"], ["placement", "career"], ["medical", "medical"]]) {
    const library = learningWorkspacePath(workspace);
    const item = new URL(learningItemPath(workspace, "book 1", "history 1"), "https://local.test");
    assert.equal(item.searchParams.get("view"), view);
    assert.equal(item.searchParams.get("resume"), "book 1");
    assert.deepEqual(learningRouteParents(item), ["/learn", library]);
    assert.deepEqual(learningRouteParents(new URL(library, "https://local.test")), ["/learn"]);
    assert.equal(learningLocationPath(item), item.pathname + item.search);
    assert.equal(learningBackDelta(["/learn", library], "/learn"), 2);
    assert.equal(learningBackDelta(["/learn", library], library), 1);
  }
  assert.equal(learningBackDelta([], "/learn"), 0);
  assert.deepEqual(learningRouteParents({ pathname: "/learn", hash: "#subject-mastery" }), []);
});

test("a topic opens inside its notebook, and no notebook opens the notebook list", () => {
  const topic = new URL(learningTopicPath("book 1", "chapter-1 & 2"), "https://local.test");
  assert.equal(topic.searchParams.get("resume"), "book 1");
  assert.equal(topic.searchParams.get("topic"), "chapter-1 & 2");
  assert.deepEqual(learningRouteParents(topic), ["/learn", learningWorkspacePath("notebook")]);
  assert.equal(learningTopicPath("book 1"), learningItemPath("notebook", "book 1"));
  assert.equal(learningTopicPath(), learningItemPath("notebook"));
});

test("nested workspace pages resolve their own parent", () => {
  for (const path of ["/planner/schedule", "/planner/worktree", "/planner/recall"]) assert.equal(workspaceParent(path), "/planner");
  for (const path of ["/nearby/spots", "/nearby/circles"]) assert.equal(workspaceParent(path), "/nearby");
  for (const path of ["/settings/profile", "/settings/profiles"]) assert.equal(workspaceParent(path), "/settings");
  assert.equal(workspaceParent("/exam/about"), "/exam");
  assert.equal(workspaceParent("/learn/code-matrix"), "/learn");
  assert.equal(workspaceParent("/learn/code-matrix", "?panel=insights"), "/learn/code-matrix");
  assert.equal(workspaceParent("/learn/code-matrix", "", { placementCodeMatrix: {} }), "");
  assert.equal(workspaceParent("/exam", "?section=paper"), "/exam");
  assert.equal(workspaceParent("/quiz", "?tab=battles"), "/quiz?tab=hub");
  assert.equal(workspaceParent("/quiz", "?tab=hub"), "");
  assert.equal(workspaceParent("/dashboard"), "");
});
