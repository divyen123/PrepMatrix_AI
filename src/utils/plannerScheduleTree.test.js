import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPlannerTree,
  flattenPlannerTree,
  getPlannerTreeBranchesFor,
  getPlannerTreePath,
  getPlannerTreeViewport,
  layoutPlannerTree,
  revealPlannerTreeNodes,
  shouldUseCompactPlannerTree,
} from "./plannerScheduleTree.js";
import { getScheduleCompletion } from "./plannerLifecycle.js";
import { completePlannerTask, reopenPlannerTask } from "./plannerScheduleProgress.js";
import { generateSchedule } from "./scheduleGenerator.js";

const TODAY = new Date(2026, 11, 25, 12);
const task = (name) => ({ subjectName: name.split(" - ")[0], task: name, time: "Morning · 30 min" });

function samplePlan(lockNextDayTasks = true) {
  return [
    { day: 1, date: "2026-12-23", lockNextDayTasks, tasks: [task("Maths - Chapter 1"), task("Physics - Chapter 1")] },
    { day: 2, date: "2026-12-24", tasks: [task("Maths - Chapter 2"), task("Physics - Chapter 2")] },
    { day: 3, date: "2026-12-25", tasks: [task("Maths - Chapter 3"), task("Physics - Chapter 3")] },
    { day: 4, date: "2026-12-26", tasks: [task("Maths - Chapter 4")] },
    { day: 5, date: "2026-12-27", tasks: [] },
  ];
}
const DONE = ["Maths - Chapter 1", "Physics - Chapter 1", "Maths - Chapter 2", "Maths - Chapter 3"];

function build(schedule, completed = DONE) {
  const tree = buildPlannerTree({ completed, schedule, today: TODAY });
  const byId = new Map(flattenPlannerTree(tree.root).map((node) => [node.id, node]));
  return { byId, tree };
}

test("colours each task and lets a closed day show the most urgent state", () => {
  const { byId, tree } = build(samplePlan());
  assert.equal(byId.get("day-0").state, "done");
  assert.equal(byId.get("day-1").state, "missed");
  assert.equal(byId.get("day-1").subtitle, "1 missed, 1 done");
  assert.equal(byId.get("task-1-1").state, "missed");
  assert.equal(byId.get("day-2").state, "today");
  assert.equal(byId.get("day-2").title, "Day 3 · Today");
  assert.equal(byId.get("day-3").state, "locked");
  assert.equal(byId.get("day-4").state, "rest");
  assert.equal(byId.get("day-4").subtitle, "Revision day");
  assert.deepEqual(tree.counts, { done: 4, today: 1, missed: 1, todo: 0, locked: 1 });
  assert.equal(tree.root.subtitle, "4 of 7 done");
});

test("future tasks are open work when the day lock is off", () => {
  const { byId } = build(samplePlan(false));
  assert.equal(byId.get("day-3").state, "todo");
  assert.equal(byId.get("task-3-0").isLocked, false);
});

test("offers the unlock quiz on the next day only after today is finished", () => {
  assert.equal(build(samplePlan()).byId.get("day-3").quizReady, false);
  const { byId } = build(samplePlan(), [...DONE, "Physics - Chapter 3"]);
  assert.equal(byId.get("day-3").quizReady, true);
  assert.equal(byId.get("day-3").subtitle, "Quiz opens it early");
});

test("a reopened task is unfinished but never counted as missed", () => {
  const reopened = reopenPlannerTask(samplePlan(), DONE, 0, 0);
  const { byId } = build(reopened);
  assert.equal(byId.get("task-0-0").state, "todo");
  assert.equal(byId.get("task-0-0").isRedo, true);
  assert.equal(byId.get("day-0").state, "todo");
  const redone = completePlannerTask(reopened, DONE, 0, 0);
  assert.equal(build(redone.schedule, redone.completed).byId.get("day-0").state, "done");
});

test("agrees with the list about when the whole schedule is complete", () => {
  const schedule = samplePlan();
  const names = schedule.flatMap((day) => day.tasks.map((item) => item.task));
  assert.equal(build(schedule, names).tree.root.state, "done");
  assert.equal(getScheduleCompletion(schedule, names).complete, true);
});

test("adds weeks only for plans longer than seven days and opens today's branch", () => {
  assert.equal(build(samplePlan()).tree.depth, 3);
  const schedule = generateSchedule(
    [{ name: "Maths", chapters: 20, difficulty: "hard" }, { name: "Physics", chapters: 16, difficulty: "easy" }],
    30, [], { planMode: "balanced", startDate: "2026-12-14" },
  );
  const { byId, tree } = build(schedule, []);
  assert.equal(tree.depth, 4);
  assert.deepEqual(tree.root.children.map((week) => week.title), ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5"]);
  assert.equal(byId.get("week-0").subtitle, "14–20 Dec");
  assert.equal(byId.get("week-2").subtitle, "28 Dec – 3 Jan");
  assert.equal(tree.focusDayId, "day-11");
  assert.equal(tree.focusIsToday, true);
  assert.deepEqual(getPlannerTreePath(tree, tree.focusDayId), ["week-1", "day-11"]);
});

test("falls back to the next unfinished day when today is outside the plan", () => {
  const undated = samplePlan().map((day) => ({ day: day.day, tasks: day.tasks }));
  const { tree } = build(undated, ["Maths - Chapter 1", "Physics - Chapter 1"]);
  assert.equal(tree.focusDayId, "day-1");
  assert.equal(tree.focusIsToday, false);
  assert.equal(tree.counts.missed, 0);
  assert.doesNotThrow(() => layoutPlannerTree(buildPlannerTree(), new Set()));
});

test("filtering opens just the branches that contain that state", () => {
  const { tree } = build(samplePlan());
  assert.deepEqual(getPlannerTreeBranchesFor(tree, "missed"), ["day-1"]);
  assert.deepEqual(getPlannerTreeBranchesFor(tree, "done"), ["day-0", "day-1", "day-2"]);
});

test("nodes never overlap in either layout and compact nodes fit the screen", () => {
  const { tree } = build(samplePlan());
  const open = new Set(["day-0", "day-1", "day-2", "day-3"]);
  for (const options of [{}, { compact: true, width: 300 }]) {
    const { height, nodes } = layoutPlannerTree(tree, open, options);
    assert.equal(nodes.length, 13);
    nodes.forEach((a, index) => nodes.slice(index + 1).forEach((b) => {
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      assert.ok(apart, `${a.id} overlaps ${b.id}`);
    }));
    nodes.forEach((node) => assert.ok(node.y >= 0 && node.y + node.height <= height));
    if (options.compact) nodes.forEach((node) => assert.ok(node.x + node.width <= 300));
  }
  assert.equal(shouldUseCompactPlannerTree(tree, 320), true);
  assert.equal(shouldUseCompactPlannerTree(tree, 930), false);
});

test("long task names get room for a second line so the chapter stays readable", () => {
  const long = "Database Management Systems - Chapter 12";
  const { tree } = build([{ day: 1, date: "2026-12-25", tasks: [task(long), task("Maths - Chapter 1")] }], []);
  const { nodes } = layoutPlannerTree(tree, new Set(["day-0"]));
  const [first, second] = nodes.filter((node) => node.node.kind === "task");
  assert.ok(first.height > second.height);
  assert.ok(first.y + first.height <= second.y);
});

test("opens centred on today and moves only when a node is out of view", () => {
  const { tree } = build(samplePlan());
  const canvas = { height: 300, width: 930 };
  const layout = layoutPlannerTree(tree, new Set(["day-0", "day-1", "day-2", "day-3"]));
  const view = getPlannerTreeViewport(layout, canvas, ["day-2"]);
  const day = layout.nodes.find((node) => node.id === "day-2");
  const top = view.y + day.y * view.zoom;
  assert.ok(top >= 0 && top + day.height * view.zoom <= canvas.height);
  assert.deepEqual(revealPlannerTreeNodes(view, layout, canvas, ["day-2"]), view);
  const moved = revealPlannerTreeNodes(view, layout, canvas, ["day-4"]);
  assert.ok(moved.y < view.y);
});
