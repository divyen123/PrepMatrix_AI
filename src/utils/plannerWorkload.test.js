import assert from "node:assert/strict";
import { test } from "node:test";
import { PLANNER_BACKLOG_RESULTS } from "./plannerBacklogRecovery.js";
import { completePlannerUnlockQuiz, getPlannerDayProgression } from "./plannerScheduleProgress.js";
import {
  buildWorkloadBoard,
  countMissableDays,
  formatStudyTime,
  getPlannerTaskMinutes,
  hasMovableTask,
  planWorkloadMove,
  previewMissedDays,
  WORKLOAD_HOLDS,
} from "./plannerWorkload.js";
import { generateSchedule } from "./scheduleGenerator.js";

const onDay = (number) => new Date(2026, 9, number, 12);
const names = (day) => day.tasks.map(({ task }) => task);
const counts = (schedule) => schedule.map(({ tasks }) => tasks.length);

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** One October day per list of task names, without locks unless they are asked for. */
function plan(days, { locked = false } = {}) {
  return deepFreeze(days.map((tasks, index) => ({
    day: index + 1,
    date: `2026-10-${String(index + 1).padStart(2, "0")}`,
    ...(index === 0 && { lockNextDayTasks: locked, momentumToken: "plan" }),
    tasks: tasks.map((task) => ({ durationMinutes: 45, task, time: "Morning · 45 min" })),
  })));
}

const boardOf = (schedule, { completed = [], today = onDay(2) } = {}) => (
  buildWorkloadBoard({ completed, schedule, scheduleStartDate: "2026-10-01", today })
);
const find = (board, name) => board.days.flatMap(({ tasks }) => tasks).find(({ title }) => title === name);
const move = (board, name, dayIndex) => planWorkloadMove(board, find(board, name), dayIndex);

test("reads a task's length from its minutes, its time label, or the 30 minute default", () => {
  assert.equal(getPlannerTaskMinutes({ durationMinutes: 60, time: "Morning · 45 min" }), 60);
  assert.equal(getPlannerTaskMinutes({ time: "Evening · 25 min" }), 25);
  assert.equal(getPlannerTaskMinutes({ time: "Morning" }), 30);
  assert.equal(getPlannerTaskMinutes({ durationMinutes: -5 }), 30);
  assert.equal(getPlannerTaskMinutes(null), 30);
  assert.deepEqual([0, 45, 60, 135].map((minutes) => formatStudyTime(minutes)), ["0m", "45m", "1h", "2h 15m"]);
  assert.deepEqual([61, 120].map((minutes) => formatStudyTime(minutes, { long: true })), ["1 hour 1 minute", "2 hours"]);
});

test("adds up each day's study time and what is left of it", () => {
  const board = boardOf(plan([["a", "b"], ["c", "d", "e"], [], ["f"]]), { completed: ["a", "c"] });

  assert.deepEqual(board.days.map(({ minutes }) => minutes), [90, 135, 0, 45]);
  assert.deepEqual(board.days.map(({ minutesLeft }) => minutesLeft), [45, 90, 0, 45]);
  assert.deepEqual(board.days.map(({ state }) => state), ["missed", "today", "rest", "todo"]);
  assert.deepEqual(board.days.map(({ name }) => name), ["Thu 1 Oct", "Today", "Sat 3 Oct", "Sun 4 Oct"]);
  assert.equal(board.focusDayIndex, 1);
});

test("names a subject task by its topic and keeps every other title whole", () => {
  const schedule = [{ day: 1, date: "2026-10-01", tasks: [
    { source: "subject", subjectName: "Physics", task: "Physics - Optics · Practice", topic: "Optics" },
    { source: "note", subjectName: "Physics", task: "Resolve doubt: lenses", topic: "lenses" },
  ] }];
  const [subjectTask, noteTask] = boardOf(schedule).days[0].tasks;

  assert.deepEqual([subjectTask.label, subjectTask.subject], ["Optics", "Physics"]);
  assert.deepEqual([noteTask.label, noteTask.subject], ["Resolve doubt: lenses", ""]);
});

test("moves one task to the end of another day and leaves the rest alone", () => {
  const schedule = plan([["a"], ["b", "c"], ["d"], []]);
  const board = boardOf(schedule);
  const { hold, schedule: next } = move(board, "b", 2);

  assert.equal(hold, "");
  assert.deepEqual(next.map(names), [["a"], ["c"], ["d", "b"], []]);
  assert.equal(next[2].tasks[1], schedule[1].tasks[0]);
  assert.equal(next[0], schedule[0]);
  assert.equal(next[3], schedule[3]);
  // The moved task keeps its key, so the board can animate it to its new day.
  assert.equal(find(boardOf(next), "b").key, find(board, "b").key);
  // A missed task can be caught up today, and a revision day can take work.
  assert.deepEqual(move(board, "a", 1).schedule.map(names), [[], ["b", "c", "a"], ["d"], []]);
  assert.deepEqual(move(board, "d", 3).schedule.map(names), [["a"], ["b", "c"], [], ["d"]]);
  // Plan settings live on the first day and stay there.
  assert.equal(move(board, "a", 1).schedule[0].momentumToken, "plan");
});

test("keeps finished, redone and recall tasks on their day, and never fills a past day", () => {
  const [first, second, ...rest] = plan([["a"], ["b", "c", "d"], ["e"]]);
  const schedule = [first, { ...second, tasks: [
    second.tasks[0],
    { ...second.tasks[1], recheckPending: true },
    { ...second.tasks[2], source: "memory_review" },
  ] }, ...rest];
  const board = boardOf(schedule, { completed: ["b", "c"] });
  const holdFor = (name, dayIndex) => {
    const result = move(board, name, dayIndex);
    assert.equal(result.schedule, schedule);
    return result.hold;
  };

  assert.equal(holdFor("b", 2), WORKLOAD_HOLDS.DONE);
  assert.equal(holdFor("c", 2), WORKLOAD_HOLDS.REDO);
  assert.equal(holdFor("d", 2), WORKLOAD_HOLDS.RECALL);
  assert.equal(holdFor("e", 0), WORKLOAD_HOLDS.PAST);
  assert.equal(holdFor("e", 2), WORKLOAD_HOLDS.SAME_DAY);
  assert.equal(holdFor("e", 9), WORKLOAD_HOLDS.SAME_DAY);
});

test("locked days take nothing and give nothing", () => {
  const board = boardOf(plan([["a"], ["b"], ["c"], ["d"]], { locked: true }));

  assert.deepEqual(board.days.map(({ isLocked }) => isLocked), [false, false, true, true]);
  assert.equal(move(board, "b", 2).hold, WORKLOAD_HOLDS.LOCKED);
  assert.equal(move(board, "c", 1).hold, WORKLOAD_HOLDS.LOCKED);
  assert.equal(move(board, "c", 3).hold, WORKLOAD_HOLDS.LOCKED);
  // Missed work can still be caught up today.
  assert.deepEqual(move(board, "a", 1).schedule.map(names), [[], ["b", "a"], ["c"], ["d"]]);
});

test("refuses a move that would lock a day the student opened with a quiz", () => {
  const today = onDay(2);
  const unlocked = completePlannerUnlockQuiz(
    plan([["a"], ["b"], ["c"], ["d"]], { locked: true }), ["b"], 2, { score: 9, total: 10 }, { now: today, today },
  );
  assert.equal(unlocked.unlocked, true);
  const board = boardOf(deepFreeze(unlocked.schedule), { completed: ["b"] });

  assert.deepEqual(board.days.map(({ isLocked }) => isLocked), [false, false, false, true]);
  assert.equal(move(board, "a", 1).hold, WORKLOAD_HOLDS.LOCK_CHANGE);
  assert.equal(move(board, "c", 1).hold, WORKLOAD_HOLDS.LOCK_CHANGE);
  // The opened day itself can take the missed task and stays open.
  assert.deepEqual(move(board, "a", 2).schedule.map(names), [[], ["b"], ["c", "a"], ["d"]]);
});

test("knows when nothing can be moved at all", () => {
  const days = [["a"], ["b"], ["c"]];

  assert.equal(hasMovableTask(boardOf(plan(days))), true);
  assert.equal(hasMovableTask(boardOf(plan(days), { completed: ["a", "b", "c"] })), false);
  assert.equal(hasMovableTask(boardOf(plan(days), { today: onDay(9) })), false);
  // With locks, today is the only open day, so only missed work has somewhere to go.
  assert.equal(hasMovableTask(boardOf(plan(days, { locked: true }), { today: onDay(1) })), false);
  assert.equal(hasMovableTask(boardOf(plan(days, { locked: true }))), true);
});

test("no possible move ever changes a lock, loses a task or edits the plan in place", () => {
  const today = onDay(5);
  let allowed = 0;
  let refused = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    let state = seed * 7919;
    const random = (limit) => { state = (state * 48271) % 2147483647; return state % limit; };
    const days = Array.from({ length: 5 + random(5) }, (_, day) => (
      Array.from({ length: random(4) }, (__, task) => `${day}-${task}`)
    ));
    let schedule = plan(days, { locked: seed % 4 !== 0 });
    const completed = days.slice(0, 5).flat().filter(() => random(3) > 0);
    for (let target = 5; target < days.length; target += 1) {
      const attempt = completePlannerUnlockQuiz(
        schedule, completed, target, { score: 10, total: 10 }, { now: today, today },
      );
      if (attempt.unlocked && random(2)) schedule = deepFreeze(attempt.schedule);
    }
    const locks = (value) => value.map((_, index) => (
      getPlannerDayProgression(value, completed, index, "2026-10-01", today).isLocked
    ));
    const board = boardOf(schedule, { completed, today });
    const before = JSON.stringify(schedule);
    for (const task of board.days.flatMap(({ tasks }) => tasks)) {
      for (const day of board.days) {
        const { hold, schedule: next } = planWorkloadMove(board, task, day.dayIndex);
        if (hold) { refused += 1; assert.equal(next, schedule); continue; }
        allowed += 1;
        assert.deepEqual(locks(next), locks(schedule));
        assert.ok(!day.isLocked && !day.isPast && !board.days[task.dayIndex].isLocked);
        assert.ok(!completed.includes(task.title));
        assert.deepEqual(next.flatMap(names).sort(), schedule.flatMap(names).sort());
      }
    }
    assert.equal(JSON.stringify(schedule), before);
  }
  assert.ok(allowed > 100 && refused > 1000, `${allowed} allowed, ${refused} refused`);
});

test("shows where the work goes when the next days are missed", () => {
  const schedule = plan([["a"], ["b", "c"], ["d"], ["e"], [], ["f"]]);
  const board = boardOf(schedule, { completed: ["a", "b"] });
  const preview = previewMissedDays(board, 2);

  assert.equal(preview.result, PLANNER_BACKLOG_RESULTS.RECOVERED);
  assert.deepEqual(counts(preview.schedule), [1, 1, 0, 2, 0, 2]);
  assert.deepEqual(preview.board.days.map(({ isMissed }) => isMissed), [false, true, true, false, false, false]);
  assert.deepEqual(preview.board.days.map(({ ghosts }) => ghosts.map(({ title }) => title)), [[], ["c"], ["d"], [], [], []]);
  assert.deepEqual(preview.board.days[3].tasks.map(({ isMoved, title }) => [title, isMoved]), [["e", false], ["c", true]]);
  // The day after the break becomes "today" in the picture, while the real plan is untouched.
  assert.equal(preview.board.days[3].isToday, true);
  assert.equal(preview.board.days[3].name, "Sun 4 Oct");
  assert.deepEqual([preview.heaviestBefore.minutesLeft, preview.heaviestAfter.minutesLeft], [45, 90]);
  assert.deepEqual(board.source.schedule, schedule);
  // Work missed before today is caught up along with it, and told apart.
  const behind = previewMissedDays(boardOf(schedule, { completed: ["b"] }), 2);
  assert.deepEqual([behind.movedTaskCount, behind.alreadyMissedCount], [3, 1]);
  assert.equal(preview.alreadyMissedCount, 0);
});

test("counts missed days from the plan's next day, and stops at its last one", () => {
  const schedule = plan([["a"], ["b"], ["c"]]);
  // The plan starts tomorrow, so its first day is the first one that can be missed.
  const early = boardOf(schedule, { today: new Date(2026, 8, 30, 20) });
  assert.equal(countMissableDays(early), 3);
  assert.deepEqual(previewMissedDays(early, 1).board.days.map(({ isMissed }) => isMissed), [true, false, false]);

  const all = previewMissedDays(early, 9);
  assert.equal(all.dayCount, 3);
  assert.equal(all.result, PLANNER_BACKLOG_RESULTS.NO_DAYS_LEFT);
  assert.equal(all.missedTaskCount, 3);
  assert.equal(all.heaviestAfter, null);

  assert.equal(countMissableDays(boardOf(schedule, { today: onDay(9) })), 0);
  assert.equal(countMissableDays(boardOf(schedule, { completed: ["a", "b", "c"] })), 0);
  const undated = [{ day: 1, tasks: [{ task: "a" }] }];
  assert.equal(countMissableDays(buildWorkloadBoard({ completed: [], schedule: undated, today: onDay(1) })), 0);
});

test("a locked plan shows the same preview without opening any later day", () => {
  const board = boardOf(plan([["a"], ["b"], ["c"], ["d"], ["e"]], { locked: true }), { completed: ["a"] });
  const { board: after, schedule } = previewMissedDays(board, 1);

  assert.deepEqual(schedule.map(names), [["a"], [], ["c", "b"], ["d"], ["e"]]);
  assert.deepEqual(after.days.map(({ isLocked }) => isLocked), [false, false, false, true, true]);
});

test("handles a full 30 day plan quickly", () => {
  const studyPreferences = { preferredTime: "any", sessionMinutes: 45, sessionsPerWeek: 7, studyGoal: "coverage" };
  const subjects = Array.from({ length: 6 }, (_, index) => ({
    chapterNames: Array.from({ length: 20 }, (__, chapter) => `Chapter ${chapter + 1}`),
    chapters: 20, difficulty: "hard", name: `Subject ${index}`, studyPreferences,
  }));
  const schedule = generateSchedule(subjects, 30, [], { startDate: "2026-10-01" });
  const source = { completed: [], schedule, scheduleStartDate: "2026-10-01", today: onDay(15) };
  const started = performance.now();
  const board = buildWorkloadBoard(source);
  const { tasks: [task] } = board.days.find(({ isPast, tasks }) => !isPast && tasks.length);
  board.days.forEach(({ dayIndex }) => planWorkloadMove(board, task, dayIndex));
  previewMissedDays(board, 2);
  const elapsed = performance.now() - started;

  assert.equal(board.days.length, 30);
  assert.ok(elapsed < 1500, `${Math.round(elapsed)} ms`);
});
