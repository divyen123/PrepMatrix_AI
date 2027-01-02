import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const baseProps = {
  canManageSchedule: true,
  completed: [],
  schedule: [],
  scheduleStartDate: null,
  setCompleted: () => {},
  setSchedule: () => {},
  setScheduleStartDate: () => {},
};

function findGenerateButton(markup) {
  return markup.match(
    /<button class="action-btn"[^>]*>[\s\S]*?Generate schedule[\s\S]*?<\/button>/u,
  )?.[0] || "";
}

test("requires a subject before enabling schedule generation", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: Timetable } = await vite.ssrLoadModule(
      "/src/components/Timetable.jsx",
    );
    const emptyMarkup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps,
      subjects: [],
      // Deliberately omit onOpenSubjects to cover optional consumers.
    }));
    const configuredMarkup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps,
      subjects: [{ name: "Maths", chapters: 4, difficulty: "easy" }],
    }));

    assert.match(emptyMarkup, /Add a subject first/u);
    assert.match(emptyMarkup, />Add subject</u);
    assert.equal(findGenerateButton(emptyMarkup), "");
    assert.doesNotMatch(emptyMarkup, /Exam date|Exam strategy|No timetable generated yet|Study schedule|schedule-card/u);

    assert.doesNotMatch(configuredMarkup, /Add a subject first|>Add subject/u);
    assert.match(configuredMarkup, /Exam date|Exam strategy/u);
    assert.match(configuredMarkup, /Subjects to include/u);
    assert.match(configuredMarkup, /aria-checked="false"[^>]*role="switch"/u);
    assert.match(configuredMarkup, /Exam strategy[\s\S]*Lock next day’s tasks[\s\S]*Generate schedule/u);
    assert.match(configuredMarkup, /aria-label="How the task lock works"/u);
    assert.doesNotMatch(configuredMarkup, /Are you sure\?/u);
    assert.match(configuredMarkup, /type="checkbox" checked=""\/><span>Maths<\/span>/u);
    assert.match(configuredMarkup, /1 of 1 selected/u);
    assert.match(configuredMarkup, /No timetable generated yet/u);
    assert.doesNotMatch(findGenerateButton(configuredMarkup), /disabled=/u);
    const importedMarkup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps, subjects: [],
      schedule: [{ day: 1, date: "2026-12-01", tasks: [{ task: "Shared review", time: "Morning" }] }],
    }));
    assert.match(importedMarkup, /Shared review/u);
    assert.doesNotMatch(importedMarkup, /Add a subject first|role="switch"/u);
    const restrictedMarkup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps, canManageSchedule: false, subjects: [{ name: "Maths", chapters: 4 }],
    }));
    assert.doesNotMatch(restrictedMarkup, /role="switch"|Lock next day’s tasks/u);
  } finally {
    await vite.close();
  }
});

test("asks before locking and disables the confirmed switch for this plan", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });
  try {
    const { PlannerDayLock } = await vite.ssrLoadModule("/src/components/Timetable.jsx");
    const render = choice => renderToStaticMarkup(React.createElement(PlannerDayLock, {
      choice, disabled: false, onChange: () => {},
    }));
    const pending = render("confirming");
    assert.match(pending, /aria-checked="false"/u);
    assert.match(pending, /role="alertdialog"[\s\S]*Are you sure\?/u);
    assert.match(pending, />Cancel<\/button>[\s\S]*>Lock tasks<\/button>/u);
    const confirmed = render("on");
    assert.match(confirmed, /aria-checked="true"[^>]*disabled=""[^>]*role="switch"/u);
    assert.doesNotMatch(confirmed, /role="alertdialog"/u);
  } finally {
    await vite.close();
  }
});

test("renders completed, reopened, and date-locked planner task states", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const {
      PlannerScheduleDay,
      default: Timetable,
    } = await vite.ssrLoadModule("/src/components/Timetable.jsx");
    const schedule = [
      {
        day: 1,
        date: "2999-01-01",
        tasks: [
          { task: "Completed lesson", time: "Morning" },
          { task: "Review lesson", time: "Evening", recheckPending: true },
        ],
      },
      {
        day: 2,
        date: "2999-01-02",
        tasks: [{ task: "Future lesson", time: "Morning" }],
      },
    ];
    const markup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps,
      completed: ["Completed lesson", "Review lesson"],
      schedule,
      scheduleStartDate: "2999-01-01",
      subjects: [{ name: "Maths", chapters: 4, difficulty: "easy" }],
    }));
    const completedCheckbox = markup.match(
      /<input[^>]*aria-label="Mark Completed lesson complete"[^>]*>/u,
    )?.[0] || "";
    const rescheduleButton = markup.match(
      /<button[^>]*aria-label="Reschedule Completed lesson"[^>]*>/u,
    )?.[0] || "";
    const reopenedCheckbox = markup.match(
      /<input[^>]*aria-label="Complete Review lesson again"[^>]*>/u,
    )?.[0] || "";
    const futureCheckbox = markup.match(
      /<input[^>]*aria-label="Mark Future lesson complete"[^>]*>/u,
    )?.[0] || "";

    assert.match(markup, /Day 1 - 01\/01\/2999/u);
    assert.match(markup, /Day 2 - 02\/01\/2999/u);
    assert.equal(completedCheckbox, "");
    assert.match(rescheduleButton, /class="planner-reschedule-btn"/u);
    assert.doesNotMatch(rescheduleButton, /disabled=/u);

    assert.doesNotMatch(reopenedCheckbox, /checked=|disabled=/u);
    assert.match(markup, /class="planner-already-completed-badge"/u);
    assert.match(markup, />Already completed</u);

    assert.match(markup, /class="day-card planner-day-card is-locked"/u);
    assert.doesNotMatch(markup, /aria-disabled="true"/u);
    assert.match(markup, /class="planner-day-locked-badge"/u);
    assert.match(markup, /Locked until 02\/01\/2999/u);
    assert.match(futureCheckbox, /disabled=""/u);
    assert.match(
      markup,
      /aria-label="Take unlock quiz for Day 2"[^>]*class="planner-day-unlock-btn"/u,
    );
    assert.match(markup, />Clear schedule</u);

    const completedMarkup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      {
        completed: ["Completed lesson"],
        dayIndex: 0,
        item: {
          day: 1,
          date: "2999-01-01",
          tasks: [{ task: "Completed lesson", time: "Morning · 45 min" }],
        },
        onComplete: () => {},
        onReschedule: () => {},
        onUnlock: () => {},
        schedule: [{
          day: 1,
          date: "2999-01-01",
          tasks: [{ task: "Completed lesson", time: "Morning · 45 min" }],
        }],
        scheduleStartDate: "2999-01-01",
        today: new Date(2026, 7, 23),
      },
    ));

    assert.match(completedMarkup, /planner-task-row is-completed/u);
    assert.match(completedMarkup, /aria-label="Reschedule Completed lesson"/u);
    assert.doesNotMatch(completedMarkup, /<input|time-slot|Morning · 45 min/u);
  } finally {
    await vite.close();
  }
});

test("revision blocks bypass the quiz icon and later study days skip them as quiz sources", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { PlannerScheduleDay } = await vite.ssrLoadModule(
      "/src/components/Timetable.jsx",
    );
    const schedule = [
      {
        day: 1,
        date: "2999-01-01",
        tasks: [{
          subjectName: "Biology",
          task: "Biology - Cells",
          topic: "Cells",
        }],
      },
      { day: 2, date: "2999-01-02", tasks: [] },
      {
        day: 3,
        date: "2999-01-03",
        tasks: [{ task: "Biology - Genetics", time: "Morning · 45 min" }],
      },
    ];
    const sharedProps = {
      completed: ["Biology - Cells"],
      onComplete: () => {},
      onReschedule: () => {},
      onUnlock: () => {},
      schedule,
      scheduleStartDate: "2999-01-01",
      today: new Date(2026, 7, 23),
    };
    const revisionMarkup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      { ...sharedProps, dayIndex: 1, item: schedule[1] },
    ));
    const nextStudyMarkup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      { ...sharedProps, dayIndex: 2, item: schedule[2] },
    ));

    assert.match(revisionMarkup, />Revision block</u);
    assert.doesNotMatch(revisionMarkup, /is-locked|planner-day-unlock-btn/u);
    assert.match(nextStudyMarkup, /planner-day-card is-locked/u);
    assert.match(nextStudyMarkup, /aria-label="Take unlock quiz for Day 3"/u);
  } finally {
    await vite.close();
  }
});

test("shows an unlock icon only for the immediate eligible next study day", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: Timetable } = await vite.ssrLoadModule(
      "/src/components/Timetable.jsx",
    );
    const schedule = [
      {
        day: 1,
        date: "2999-01-01",
        tasks: [{ task: "Day 1 topic", time: "Morning · 45 min" }],
      },
      {
        day: 2,
        date: "2999-01-02",
        tasks: [{ task: "Day 2 topic", time: "Morning · 45 min" }],
      },
      {
        day: 3,
        date: "2999-01-03",
        tasks: [{ task: "Day 3 topic", time: "Morning · 45 min" }],
      },
    ];
    const renderPlanner = (completed, overrides = {}) => renderToStaticMarkup(
      React.createElement(Timetable, {
        ...baseProps,
        completed,
        schedule,
        scheduleStartDate: "2999-01-01",
        subjects: [{ name: "Study subject", chapters: 3, difficulty: "medium" }],
        ...overrides,
      }),
    );
    const beforeCompletion = renderPlanner([]);
    const afterDayOne = renderPlanner(["Day 1 topic"]);
    const unlockDayLabels = [...afterDayOne.matchAll(
      /aria-label="Take unlock quiz for Day (\d+)"/gu,
    )].map((match) => Number(match[1]));

    assert.doesNotMatch(beforeCompletion, /Take unlock quiz for Day/u);
    assert.deepEqual(unlockDayLabels, [2]);
    assert.doesNotMatch(afterDayOne, /Take unlock quiz for Day 3/u);
    const unlocked = renderPlanner(["Day 1 topic"], {
      schedule: [{ ...schedule[0], lockNextDayTasks: false }, ...schedule.slice(1)],
    });
    const finished = renderPlanner(["Day 1 topic", "Day 2 topic", "Day 3 topic"]);
    assert.match(beforeCompletion, /Future tasks unlock on schedule/u);
    assert.match(unlocked, /You can check off tasks for any day/u);
    assert.match(finished, /Schedule complete/u);
    assert.doesNotMatch(finished, /Future tasks unlock on schedule/u);
    for (const markup of [beforeCompletion, afterDayOne, unlocked, finished]) {
      assert.doesNotMatch(markup, /role="switch"|Lock next day’s tasks|How the task lock works/u);
    }
    assert.doesNotMatch(unlocked, /Take unlock quiz|Locked until|is-locked/u);
    const futureTasks = unlocked.match(/<input[^>]*aria-label="Mark Day [23] topic complete"[^>]*>/gu);
    assert.equal(futureTasks.length, 2);
    futureTasks.forEach(task => assert.doesNotMatch(task, /disabled=/u));
    assert.doesNotMatch(renderPlanner([], { canManageSchedule: false }), /role="switch"/u);
  } finally {
    await vite.close();
  }
});

test("renders active planner time badges without duration text", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { PlannerScheduleDay } = await vite.ssrLoadModule(
      "/src/components/Timetable.jsx",
    );
    const schedule = [{
      day: 1,
      date: "2999-01-01",
      tasks: [
        { task: "Morning lesson", time: "Morning · 45 min" },
        { task: "Midday lesson", time: "Midday · 30 min" },
        { task: "Evening lesson", time: "Evening" },
      ],
    }];
    const markup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      {
        completed: [],
        dayIndex: 0,
        item: schedule[0],
        onComplete: () => {},
        onReschedule: () => {},
        onUnlock: () => {},
        schedule,
        scheduleStartDate: "2999-01-01",
        today: new Date(2026, 7, 23),
      },
    ));

    assert.match(markup, /class="time-slot">Morning<\/span>/u);
    assert.match(markup, /class="time-slot">Midday<\/span>/u);
    assert.match(markup, /class="time-slot">Evening<\/span>/u);
    assert.doesNotMatch(markup, /45 min|30 min/u);
  } finally {
    await vite.close();
  }
});

test("offers a protected reorder action for an active schedule", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: Timetable } = await vite.ssrLoadModule(
      "/src/components/Timetable.jsx",
    );
    const markup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps,
      schedule: [{
        day: 1,
        tasks: [{
          source: "subject",
          subjectName: "Maths",
          task: "Maths - Numbers",
          topic: "Numbers",
          unitKey: "chapter:1",
          unitType: "chapter",
        }],
      }],
      subjects: [{ name: "Maths", chapters: 1, difficulty: "medium" }],
    }));

    assert.match(
      markup,
      /aria-controls="planner-reorder-dialog"[^>]*aria-haspopup="dialog"[^>]*>[\s\S]*?Reorder/u,
    );
    assert.match(markup, /id="planner-reorder-dialog"/u);
    assert.match(markup, /Order-wise[\s\S]*?Priority-wise/u);
  } finally {
    await vite.close();
  }
});

test("clears a schedule only after a hold, from a button that matches its neighbours", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: Timetable } = await vite.ssrLoadModule("/src/components/Timetable.jsx");
    const markup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps,
      schedule: [{ day: 1, date: "2026-09-03", tasks: [{ task: "Maths - Chapter 1" }] }],
      subjects: [{ name: "Maths", chapters: 4, difficulty: "easy" }],
    }));
    const headerButtons = markup.match(/<button[^>]*planner-header-btn[^>]*>/gu) || [];

    assert.equal(headerButtons.length, 4);
    headerButtons.forEach((button) => {
      assert.match(button, /secondary-btn action-btn planner-header-btn/u);
    });
    assert.match(headerButtons[3], /class="hold-button /u);
    assert.match(markup, /Clear schedule[\s\S]*?Press and hold for 2 seconds to confirm/u);
    assert.doesNotMatch(markup, /alertdialog|Clear this schedule\?/u);
  } finally {
    await vite.close();
  }

  const componentSource = await readFile(new URL("./Timetable.jsx", import.meta.url), "utf8");
  assert.match(componentSource, /onHold=\{handleClearSchedule\}/u);
  // A quick tap must never clear anything. It only explains how to.
  assert.match(componentSource, /onTap=\{explainClearSchedule\}/u);
  assert.equal(componentSource.match(/handleClearSchedule/gu).length, 2);
});

test("uses recall navigation actions instead of planner completion checkboxes for memory checks", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { PlannerScheduleDay } = await vite.ssrLoadModule(
      "/src/components/Timetable.jsx",
    );
    const { preparePlannerMemoryReviewNavigation } = await vite.ssrLoadModule(
      "/src/utils/plannerScheduleProgress.js",
    );
    const pendingTask = {
      id: "memory-decay-notebook-a-node-a-2026-09-03",
      source: "memory-decay",
      task: "3-minute memory check: Data analytics - The 4 V’s of Data Analytics",
      unitKey: "memory-review:notebook-a:node-a:2026-09-03",
    };
    const completedTask = {
      id: "memory-review-notebook-a-node-b-2026-09-03",
      source: "memory_review",
      task: "3-minute memory check: Data analytics - Big Data Overview",
      unitKey: "memory-review:notebook-a:node-b:2026-09-03",
    };
    const schedule = [{
      day: 1,
      date: "2026-09-03",
      tasks: [pendingTask, completedTask],
    }];
    const completed = [completedTask.task];
    const markup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      {
        completed,
        dayIndex: 0,
        item: schedule[0],
        onComplete: () => {},
        onOpenMemoryReview: () => {},
        onReschedule: () => {},
        onUnlock: () => {},
        schedule,
        scheduleStartDate: "2026-09-03",
        today: new Date(2026, 8, 3),
      },
    ));

    assert.match(
      markup,
      /aria-label="Open memory recall session for 3-minute memory check: Data analytics - The 4 V’s of Data Analytics"[^>]*class="planner-memory-review-btn is-open"/u,
    );
    assert.match(
      markup,
      /aria-label="Redo memory recall session for 3-minute memory check: Data analytics - Big Data Overview"[^>]*class="planner-memory-review-btn is-redo"/u,
    );
    assert.doesNotMatch(markup, /type="checkbox"|Mark 3-minute memory check/u);

    const pendingNavigation = preparePlannerMemoryReviewNavigation(
      schedule,
      completed,
      0,
      0,
    );
    assert.equal(pendingNavigation.schedule, schedule);
    assert.equal(pendingNavigation.task, pendingTask);

    const redoNavigation = preparePlannerMemoryReviewNavigation(
      schedule,
      completed,
      0,
      1,
    );
    assert.notEqual(redoNavigation.schedule, schedule);
    assert.equal(redoNavigation.task.recheckPending, true);
    assert.equal(redoNavigation.task.memoryReviewRecheckRevision, 1);
    assert.equal(redoNavigation.task.id, completedTask.id);
    assert.equal(redoNavigation.task.unitKey, completedTask.unitKey);

    const reopenedSchedule = [{
      ...schedule[0],
      tasks: [pendingTask, redoNavigation.task],
    }];
    const reopenedMarkup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      {
        completed,
        dayIndex: 0,
        item: reopenedSchedule[0],
        onComplete: () => {},
        onOpenMemoryReview: () => {},
        onReschedule: () => {},
        onUnlock: () => {},
        schedule: reopenedSchedule,
        scheduleStartDate: "2026-09-03",
        today: new Date(2026, 8, 3),
      },
    ));
    assert.match(
      reopenedMarkup,
      /aria-label="Continue memory recall session for 3-minute memory check: Data analytics - Big Data Overview"[^>]*class="planner-memory-review-btn is-open"/u,
    );
    assert.doesNotMatch(reopenedMarkup, /Redo memory recall session/u);

    const ordinarySchedule = [{ tasks: [{ task: "Read the next chapter" }] }];
    const ordinaryNavigation = preparePlannerMemoryReviewNavigation(
      ordinarySchedule,
      [],
      0,
      0,
    );
    assert.equal(ordinaryNavigation.schedule, ordinarySchedule);
    assert.equal(ordinaryNavigation.task, null);

    const lockedSchedule = [
      {
        day: 1,
        date: "2026-09-03",
        tasks: [{ task: "Required first lesson" }],
      },
      {
        day: 2,
        date: "2026-09-04",
        tasks: [pendingTask],
      },
    ];
    const lockedMarkup = renderToStaticMarkup(React.createElement(
      PlannerScheduleDay,
      {
        completed: [],
        dayIndex: 1,
        item: lockedSchedule[1],
        onComplete: () => {},
        onOpenMemoryReview: () => {},
        onReschedule: () => {},
        onUnlock: () => {},
        schedule: lockedSchedule,
        scheduleStartDate: "2026-09-03",
        today: new Date(2026, 8, 3),
      },
    ));
    assert.match(
      lockedMarkup,
      /aria-label="Open memory recall session[^>]*"[^>]*disabled=""/u,
    );
  } finally {
    await vite.close();
  }
});

test("lets long schedules grow with complete intrinsic day-card rows", async () => {
  const componentSource = await readFile(new URL("./Timetable.jsx", import.meta.url), "utf8");
  const plannerStyles = await readFile(new URL("../pages/PlannerPage.css", import.meta.url), "utf8");

  assert.doesNotMatch(componentSource, /schedule\.length > 8[\s\S]*?maxHeight:\s*"830px"/u);
  assert.match(componentSource, /<div className="timetable" id="timetable">/u);
  assert.match(
    plannerStyles,
    /\.planner-subpage-content\.is-schedule \.timetable\s*\{[^}]*grid-auto-rows:\s*max-content;[^}]*max-height:\s*none;[^}]*overflow:\s*visible;/su,
  );
});

test("offers the visual schedule and the workload beside the list only when a plan exists", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: Timetable } = await vite.ssrLoadModule("/src/components/Timetable.jsx");
    const subjects = [{ name: "Maths", chapters: 4, difficulty: "easy" }];
    const emptyMarkup = renderToStaticMarkup(React.createElement(Timetable, { ...baseProps, subjects }));
    const plannedMarkup = renderToStaticMarkup(React.createElement(Timetable, {
      ...baseProps,
      schedule: [{ day: 1, date: "2026-09-03", tasks: [{ task: "Maths - Chapter 1" }] }],
      subjects,
    }));

    assert.doesNotMatch(emptyMarkup, /Visualize|Workload|planner-view-switch/u);
    assert.match(plannedMarkup, /aria-label="Schedule view"/u);
    assert.match(plannedMarkup, /<button aria-pressed="true" class="[^"]*planner-header-btn" type="button">[\s\S]*?List<\/button>/u);
    assert.match(plannedMarkup, /<button aria-pressed="false" class="[^"]*planner-header-btn" type="button">[\s\S]*?Visualize<\/button>/u);
    assert.match(plannedMarkup, /<button aria-pressed="false" class="[^"]*planner-header-btn" type="button">[\s\S]*?Workload<\/button>/u);
    // The list opens first, and it stays in the page so Export can always read it.
    assert.match(plannedMarkup, /<div class="planner-schedule-list"><div class="timetable" id="timetable">/u);
  } finally {
    await vite.close();
  }
});

test("loads the tree and the workload board on demand and keeps Export and shortcuts working in them", async () => {
  const componentSource = await readFile(new URL("./Timetable.jsx", import.meta.url), "utf8");

  assert.match(componentSource, /lazy\(\(\) => import\("\.\/PlannerScheduleTree"\)/u);
  assert.match(componentSource, /lazy\(\(\) => import\("\.\/PlannerWorkloadBoard"\)/u);
  assert.doesNotMatch(componentSource, /from "\.\/Planner(?:ScheduleTree|WorkloadBoard)/u);
  assert.match(componentSource, /onclone:[\s\S]*?\.planner-schedule-list[\s\S]*?removeAttribute\("hidden"\)/u);
  assert.match(componentSource, /scheduleTreeRef\.current\.focusToday\(\)/u);
  assert.match(componentSource, /\.planner-tree-task\[data-planner-can-complete="true"\]/u);
  assert.match(componentSource, /\.workload-task\[data-planner-can-complete="true"\]/u);
});

test("summarises the visual schedule with counted, labelled status filters", async () => {
  const vite = await createServer({
    appType: "custom",
    logLevel: "silent",
    server: { middlewareMode: true },
  });

  try {
    const { default: PlannerScheduleTree } = await vite.ssrLoadModule("/src/components/PlannerScheduleTree.jsx");
    const markup = renderToStaticMarkup(React.createElement(PlannerScheduleTree, {
      completed: ["Maths - Chapter 1"],
      onComplete: () => {},
      onOpenMemoryReview: () => {},
      onReschedule: () => {},
      onUnlock: () => {},
      schedule: [
        { day: 1, date: "2026-09-02", tasks: [{ task: "Maths - Chapter 1" }, { task: "Maths - Chapter 2" }] },
        { day: 2, date: "2026-09-03", tasks: [{ task: "Maths - Chapter 3" }] },
      ],
      scheduleStartDate: "2026-09-02",
      today: new Date(2026, 8, 3),
    }));

    assert.match(markup, /aria-label="Visual study schedule"/u);
    for (const label of ["Done", "Today", "Missed"]) {
      assert.match(markup, new RegExp(`aria-pressed="false"[^>]*>[\\s\\S]*?${label} <b>1</b>`, "u"));
    }
    assert.match(markup, /Go to today/u);
    assert.match(markup, /aria-live="polite"[^>]*>Select a day to open it/u);
  } finally {
    await vite.close();
  }
});
