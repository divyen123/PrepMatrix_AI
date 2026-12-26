import assert from "node:assert/strict";
import test from "node:test";
import {
  PLANNER_BACKLOG_RESULTS,
  recoverPlannerBacklog,
} from "./plannerBacklogRecovery.js";
import {
  PLANNER_QUIZ_UNLOCK_FIELD,
  completePlannerUnlockQuiz,
  getPlannerDayProgression,
} from "./plannerScheduleProgress.js";
import { addDaysToDateKey } from "./scheduleDates.js";
import { generateSchedule } from "./scheduleGenerator.js";

const START = "2026-10-01";
const subjects = [
  { name: "Mathematics", chapters: 12, difficulty: "hard" },
  { name: "Biology", chapters: 12, difficulty: "medium" },
  { name: "History", chapters: 12, difficulty: "easy" },
];

const names = (day) => day.tasks.map((task) => task.task);
const counts = (schedule) => schedule.map((day) => day.tasks.length);
const allNames = (schedule) => schedule.flatMap(names).sort();

// Local noon on a plan day, so results never depend on the machine's timezone.
function onDay(dayNumber) {
  return new Date(2026, 9, dayNumber, 12);
}

function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** Builds a plan starting on 1 October 2026 from the task names of each day. */
function buildPlan(...dayTasks) {
  return deepFreeze(dayTasks.map((tasks, index) => ({
    day: index + 1,
    date: addDaysToDateKey(START, index),
    tasks: tasks.map((task) => ({ task, time: "Morning" })),
  })));
}

function buildGeneratedPlan() {
  const schedule = generateSchedule(subjects, 14, [], {
    planMode: "balanced",
    startDate: START,
  });
  assert.deepEqual(counts(schedule), [3, 3, 3, 3, 0, 3, 3, 3, 3, 0, 3, 3, 3, 3]);
  return deepFreeze(schedule);
}

test("moves only missed tasks and leaves the rest of a generated plan alone", () => {
  const schedule = buildGeneratedPlan();
  const completed = [...names(schedule[0]), names(schedule[1])[0]];

  const result = recoverPlannerBacklog(schedule, completed, { today: onDay(3) });

  assert.equal(result.result, PLANNER_BACKLOG_RESULTS.RECOVERED);
  assert.equal(result.changed, true);
  assert.equal(result.missedTaskCount, 2);
  assert.equal(result.movedTaskCount, 2);
  assert.equal(result.destinationDayCount, 2);
  assert.deepEqual(counts(result.schedule), [3, 1, 4, 4, 0, 3, 3, 3, 3, 0, 3, 3, 3, 3]);
  assert.deepEqual(names(result.schedule[1]), [completed[3]]);
  assert.deepEqual(allNames(result.schedule), allNames(schedule));
  schedule.forEach((day, index) => {
    if (index < 2) return;
    assert.deepEqual(names(result.schedule[index]).slice(0, day.tasks.length), names(day));
  });
  // Untouched days keep their identity, and moved tasks keep their metadata.
  [0, 4, 5, 13].forEach((index) => assert.equal(result.schedule[index], schedule[index]));
  assert.equal(result.schedule[2].tasks[3], schedule[1].tasks[1]);
  assert.equal(result.schedule[3].tasks[3], schedule[1].tasks[2]);
});

test("spreads a large backlog evenly across every remaining study day", () => {
  const schedule = buildGeneratedPlan();

  const result = recoverPlannerBacklog(schedule, [], { today: onDay(9) });

  assert.equal(result.movedTaskCount, 21);
  assert.deepEqual(counts(result.schedule), [0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 7, 7, 7, 7]);
  assert.deepEqual(allNames(result.schedule), allNames(schedule));
  // The oldest missed work is caught up first.
  assert.deepEqual(names(result.schedule[8]).slice(3, 6), names(schedule[0]));
});

test("tops up the lightest days first", () => {
  const schedule = buildPlan(["a", "b", "c"], ["d", "e", "f"], ["g"], ["h", "i"]);

  const result = recoverPlannerBacklog(schedule, [], { today: onDay(2) });

  assert.deepEqual(result.schedule.map(names), [
    [],
    ["d", "e", "f"],
    ["g", "a", "b"],
    ["h", "i", "c"],
  ]);
});

test("changes nothing when no task was missed", () => {
  const schedule = buildPlan(["a", "b"], ["c"], ["d"]);

  for (const [completed, today] of [
    [["a", "b"], onDay(2)],
    [[], onDay(1)],
    [[], new Date(2026, 8, 20, 12)],
  ]) {
    const result = recoverPlannerBacklog(schedule, completed, { today });
    assert.equal(result.result, PLANNER_BACKLOG_RESULTS.NOTHING_MISSED);
    assert.equal(result.changed, false);
    assert.equal(result.missedTaskCount, 0);
    assert.equal(result.schedule, schedule);
  }

  assert.equal(recoverPlannerBacklog([], []).result, PLANNER_BACKLOG_RESULTS.NOTHING_MISSED);
});

test("keeps revision days empty while a study day is left, today included", () => {
  const schedule = buildPlan(["a", "b"], ["c"], [], ["d"], []);

  const result = recoverPlannerBacklog(schedule, ["c"], { today: onDay(3) });

  assert.deepEqual(result.schedule.map(names), [[], ["c"], [], ["d", "a", "b"], []]);
});

test("uses revision days only when no study day is left", () => {
  const schedule = buildPlan(["a", "b", "c"], ["d"], [], []);

  const result = recoverPlannerBacklog(schedule, ["d"], { today: onDay(3) });

  assert.equal(result.result, PLANNER_BACKLOG_RESULTS.RECOVERED);
  assert.deepEqual(result.schedule.map(names), [[], ["d"], ["a", "b"], ["c"]]);
});

test("leaves a plan whose dates have all passed unchanged and reports what is unfinished", () => {
  const schedule = buildPlan(["a", "b"], [], ["c"]);

  const result = recoverPlannerBacklog(schedule, ["a"], { today: onDay(4) });

  assert.equal(result.result, PLANNER_BACKLOG_RESULTS.NO_DAYS_LEFT);
  assert.equal(result.changed, false);
  assert.equal(result.missedTaskCount, 2);
  assert.equal(result.movedTaskCount, 0);
  assert.equal(result.schedule, schedule);
});

test("moves a completed task only after it was reopened", () => {
  const schedule = deepFreeze([
    { day: 1, date: START, tasks: [{ task: "a", recheckPending: true }, { task: "b" }] },
    { day: 2, date: "2026-10-02", tasks: [{ task: "c" }] },
  ]);

  const result = recoverPlannerBacklog(schedule, ["a", "b"], { today: onDay(2) });

  assert.deepEqual(result.schedule.map(names), [["b"], ["c", "a"]]);
  assert.equal(result.schedule[1].tasks[1].recheckPending, true);
});

test("dates days from the plan start and refuses to guess without one", () => {
  const schedule = deepFreeze([
    { day: 1, tasks: [{ task: "a" }] },
    { day: 2, tasks: [{ task: "b" }] },
  ]);

  const dated = recoverPlannerBacklog(schedule, [], {
    scheduleStartDate: START,
    today: onDay(2),
  });
  const undated = recoverPlannerBacklog(schedule, [], { today: onDay(2) });

  assert.deepEqual(dated.schedule.map(names), [[], ["b", "a"]]);
  assert.equal(undated.result, PLANNER_BACKLOG_RESULTS.NO_DATES);
  assert.equal(undated.schedule, schedule);
});

test("keeps the day lock and other plan settings on an emptied first day", () => {
  const [first, ...rest] = buildPlan(["a"], ["b"]);
  const settings = {
    excludedSubjectNames: ["History"],
    lockNextDayTasks: false,
    momentumToken: "token",
  };
  const schedule = deepFreeze([{ ...first, ...settings }, ...rest]);

  const result = recoverPlannerBacklog(schedule, [], { today: onDay(2) });

  assert.deepEqual(result.schedule[0], { ...first, ...settings, tasks: [] });
});

test("keeps a quiz-unlocked day unlocked", () => {
  // Today (day 2) is done and its quiz unlocked day 4, across a revision day.
  const schedule = buildPlan(["a", "b"], ["c"], [], ["d", "e", "f"], ["g", "h", "i"]);
  const today = onDay(2);
  const unlocked = completePlannerUnlockQuiz(schedule, ["c"], 3, { score: 9, total: 10 }, {
    now: today,
    today,
  });
  assert.equal(unlocked.unlocked, true);

  const result = recoverPlannerBacklog(deepFreeze(unlocked.schedule), ["c"], { today });

  assert.deepEqual(result.schedule.map(names), [
    [], ["c"], [], ["d", "e", "f", "a"], ["g", "h", "i", "b"],
  ]);
  assert.deepEqual(
    result.schedule[3][PLANNER_QUIZ_UNLOCK_FIELD],
    unlocked.schedule[3][PLANNER_QUIZ_UNLOCK_FIELD],
  );
  assert.equal(getPlannerDayProgression(result.schedule, ["c"], 3, "", today).isLocked, false);

  // Once day 4 arrives by date, day 2 no longer needs protecting.
  const later = recoverPlannerBacklog(
    unlocked.schedule.map((day, index) => (
      index === 1 ? { ...day, tasks: [{ ...day.tasks[0], recheckPending: true }] } : day
    )),
    ["a", "b", "c"],
    { today: onDay(4) },
  );
  assert.deepEqual(names(later.schedule[1]), []);
  assert.equal(later.movedTaskCount, 1);
});

test("leaves a reopened task in place when moving it would lock an unlocked day", () => {
  const schedule = buildPlan(["a"], [], ["b"]);
  const unlocked = completePlannerUnlockQuiz(schedule, ["a"], 2, { score: 10, total: 10 }, {
    now: onDay(1),
    today: onDay(1),
  }).schedule;
  const [first, ...rest] = unlocked;
  const reopened = deepFreeze([
    { ...first, tasks: [{ ...first.tasks[0], recheckPending: true }] },
    ...rest,
  ]);

  const result = recoverPlannerBacklog(reopened, ["a"], { today: onDay(2) });

  assert.equal(result.result, PLANNER_BACKLOG_RESULTS.KEPT_FOR_UNLOCK);
  assert.equal(result.missedTaskCount, 1);
  assert.equal(result.schedule, reopened);
});
