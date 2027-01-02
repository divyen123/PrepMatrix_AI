import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let vite;
let PlannerWorkloadBoard;

before(async () => {
  vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });
  ({ default: PlannerWorkloadBoard } = await vite.ssrLoadModule("/src/components/PlannerWorkloadBoard.jsx"));
});

after(() => vite.close());

const study = (task, durationMinutes) => ({ durationMinutes, task, time: `Morning · ${durationMinutes} min` });

/** Three September days, the first of them today: 1h 30m, 1h 30m and a revision day. */
function render({ completed = [], dated = true, locked = false } = {}) {
  const days = [[study("Arrays", 60), study("Trees", 30)], [study("Graphs", 90)], []];
  return renderToStaticMarkup(React.createElement(PlannerWorkloadBoard, {
    completed,
    onChange: () => {},
    onRequestAccess: () => {},
    schedule: days.map((tasks, index) => ({
      day: index + 1,
      ...(dated && { date: `2026-09-0${index + 3}` }),
      ...(index === 0 && { lockNextDayTasks: locked, momentumToken: "plan" }),
      tasks,
    })),
    scheduleStartDate: dated ? "2026-09-03" : "",
    today: new Date(2026, 8, 3, 12),
  }));
}

const attributes = (markup, name) => [...markup.matchAll(new RegExp(`${name}="([^"]*)"`, "gu"))].map(([, value]) => value);
const heightOf = (markup, task) => Number(
  markup.match(new RegExp(`aria-label="${task}, [^>]*style="height:(\\d+)px"`, "u"))?.[1],
);

test("stacks a column per day, each task as tall as its study time", () => {
  const markup = render();

  assert.deepEqual(attributes(markup, "data-workload-day"), ["0", "1", "2"]);
  assert.ok(heightOf(markup, "Trees") > 0);
  assert.equal(heightOf(markup, "Arrays"), heightOf(markup, "Trees") * 2);
  assert.equal(heightOf(markup, "Graphs"), heightOf(markup, "Trees") * 3);
  assert.deepEqual(
    [...markup.matchAll(/class="workload-total">([^<]*)</gu)].map(([, total]) => total),
    ["1h 30m", "1h 30m", ""],
  );
  assert.match(markup, /class="workload-rest">Revision</u);
  assert.match(markup, /aria-label="Arrays, 1 hour, Today"/u);
  assert.match(markup, /aria-label="Graphs, 1 hour 30 minutes, Fri 4 Sept?"/u);
});

test("counts only the study time that is left", () => {
  const totals = [...render({ completed: ["Arrays", "Graphs"] }).matchAll(/class="workload-total">([^<]*)</gu)]
    .map(([, total]) => total);
  assert.deepEqual(totals, ["30m left", "Done", ""]);
});

test("can be reached with one press of Tab, which lands on today", () => {
  const stops = [...render().matchAll(/<button aria-label="([^"]*)"[^>]*tabindex="(-?\d)"/gu)];
  assert.deepEqual(stops.map(([, label, tabIndex]) => [label.split(",")[0], tabIndex]), [
    ["Arrays", "0"], ["Trees", "-1"], ["Graphs", "-1"],
  ]);
});

test("lets the shortcut tick off open tasks only", () => {
  assert.deepEqual(attributes(render(), "data-planner-can-complete"), ["true", "true", "true"]);
  assert.deepEqual(
    attributes(render({ completed: ["Arrays"], locked: true }), "data-planner-can-complete"),
    ["false", "true", "false"],
  );
});

test("offers the missed-days preview only while dated work is still ahead", () => {
  assert.match(render(), /aria-pressed="false"[^>]*>[\s\S]*?What if I miss 2 days\?/u);
  assert.match(render({ locked: true }), /What if I miss 2 days\?/u);
  assert.doesNotMatch(render({ dated: false }), /What if/u);
  assert.doesNotMatch(render({ completed: ["Arrays", "Trees", "Graphs"] }), /What if/u);
});

test("says how to move a task, or why nothing can move", () => {
  const hint = (options) => render(options).match(/class="planner-tree-message">([^<]*)</u)[1];

  assert.match(hint(), /^Drag a task to another day/u);
  assert.match(hint({ locked: true }), /^Later days stay locked until their date/u);
  assert.equal(hint({ completed: ["Arrays", "Trees", "Graphs"] }), "");
});
