import assert from "node:assert/strict";
import test from "node:test";
import { isPlannerDayLockEnabled, isPlannerTaskCompleted } from "../src/utils/plannerScheduleProgress.js";
import { reconcileSubjectSchedule } from "../src/utils/scheduleReconciliation.js";
import { hasSharedSchedule, mergeSharedSchedule, shiftedSchedule } from "../src/utils/sharedSchedule.js";
import { scheduleItem } from "../src/utils/studyContent.js";
import { saveSharedSchedule, sharedScheduleKey } from "./sharedSchedule.js";
import { studySections } from "./studyShareRoutes.js";

const source = [
  { day: 1, tasks: [
    { task: "Graphs", time: "Morning · 45 min", id: "private", sourceNoteId: "private" },
    { task: "Queues", time: "Evening", durationMinutes: 60, completed: true },
    { task: "private", secureExamId: "private" },
  ] },
  { day: 2, tasks: [] },
  { day: 3, tasks: [{ task: "Review", time: "Afternoon" }] },
];
const sections = studySections(scheduleItem(source, "2026-12-30").sections, "schedule");
const share = { _id: "secret-link", type: "schedule", sections };
const owner = { userId: "student", academicProfileId: "student-profile" };
const options = { start: "2028-02-29" };

test("generated schedules shift onto the chosen date, keeping breaks, time slots and durations", () => {
  assert.doesNotMatch(JSON.stringify(sections), /private|completed/);
  assert.equal(sections[2].group, "Day 3 · 2027-01-01");
  const days = shiftedSchedule(sections, options);
  assert.deepEqual(days.map(d => d.date), ["2028-02-29", "2028-03-02"]);
  assert.deepEqual(days[0].tasks.map(t => t.time), ["Morning · 45 min", "Evening · 60 min"]);
  assert.deepEqual(days[0].tasks.map(t => t.durationMinutes), [45, 60]);
  assert.equal(days[1].tasks[0].time, "Afternoon");
  assert.equal(shiftedSchedule(sections.slice(2), options)[0].date, options.start);
});

test("dates override renumbered days, while older shares keep gaps based on day numbers", () => {
  const tasks = groups => groups.map(group => ({ title: "Night", text: "Study", group }));
  for (const groups of [["Day 1 · 2026-03-07", "Day 2 · 2026-03-10"], ["Day 7", "Day 10"]]) {
    const days = shiftedSchedule(tasks(groups), { start: "2027-12-30" });
    assert.deepEqual(days.map(d => d.date), ["2027-12-30", "2028-01-02"]);
  }
  assert.deepEqual(shiftedSchedule(tasks(["One", "One", "Two"]), options).map(d => d.tasks.length), [2, 1]);
});

test("adjusting pace redistributes all tasks and invalid dates or settings cannot produce a partial plan", () => {
  const pace = { ...options, keep: false, hours: 1, minutes: 30 };
  const days = shiftedSchedule(sections, pace);
  assert.deepEqual(days.map(d => [d.date, d.tasks.length]), [["2028-02-29", 2], ["2028-03-01", 1]]);
  assert.ok(days.every(d => d.tasks.every(t => t.durationMinutes === 30)));
  for (const start of ["", "not a date", "2027-02-29", "9999-12-31", null]) {
    assert.deepEqual(shiftedSchedule(sections, { start }), []);
  }
  for (const invalid of [{ hours: 0 }, { hours: 1.5 }, { minutes: 28 }, { keep: "false" }]) {
    assert.deepEqual(shiftedSchedule(sections, { ...pace, ...invalid }), []);
  }
});

test("overlaps preserve existing records and never inherit completion from a matching task label", () => {
  const prior = [{ day: 1, tasks: [{ task: "Graphs", sourceNoteId: "my-note" }], momentumToken: "mine" }];
  const completed = ["Graphs", { task: "Queues" }];
  const merged = mergeSharedSchedule(prior, options.start, shiftedSchedule(sections, options), completed);
  assert.equal(merged[0].momentumToken, "mine");
  assert.equal(merged[0].tasks[0].sourceNoteId, "my-note");
  assert.deepEqual(merged[0].tasks.map(t => t.task), ["Graphs", "Graphs (2)", "Queues (2)"]);
  assert.deepEqual(merged[0].tasks.map(t => isPlannerTaskCompleted(t, completed)), [true, false, false]);
  assert.equal(prior[0].tasks.length, 1);
  assert.deepEqual(mergeSharedSchedule([...prior, ...prior], options.start, shiftedSchedule(sections, options)), []);
});

test("importing an earlier day keeps the recipient's day lock setting", () => {
  const shifted = shiftedSchedule(sections, options);
  for (const lockNextDayTasks of [false, true]) {
    const prior = [{ day: 1, date: "2028-03-01", lockNextDayTasks, tasks: [{ task: "Existing" }] }];
    const merged = mergeSharedSchedule(prior, "", shifted);
    assert.equal(merged[0].date, options.start);
    assert.equal(isPlannerDayLockEnabled(merged), lockNextDayTasks);
  }
});

test("changing a subject does not replace imported tasks with similar labels", () => {
  const sections = [{ title: "Morning", text: "Networks - Chapter 1", group: "Day 1" }];
  const days = shiftedSchedule(sections, options);
  const previous = { name: "Networks", chapters: 1 };
  const next = reconcileSubjectSchedule(days, [], previous, { ...previous, name: "Renamed" });
  assert.equal(next.schedule[0].tasks[0].task, "Networks - Chapter 1");
});

test("saving reads the current profile workspace, keeps the bearer link private and reopens without duplication", async () => {
  const workspace = { schedule: [{ day: 1, date: "2028-03-01", tasks: [{ task: "Existing" }] }], completed: [] };
  let writes = 0;
  const db = { collection(name) {
    assert.equal(name, "workspaces");
    return {
      async findOne(filter) { assert.deepEqual(filter, owner); return workspace; },
      async updateOne(filter, update) {
        assert.deepEqual(filter, owner);
        writes++;
        Object.assign(workspace, update.$set);
      },
    };
  } };
  assert.equal((await saveSharedSchedule(db, owner, share, { start: "" })).status, 400);
  const saved = await saveSharedSchedule(db, owner, share, { ...options, schedule: [], completed: ["Graphs"] });
  assert.equal(saved.status, 201);
  assert.equal(workspace.scheduleStartDate, options.start);
  assert.equal(workspace.schedule[1].tasks[0].task, "Existing");
  assert.deepEqual(workspace.completed, []);
  assert.equal(hasSharedSchedule(workspace.schedule, sharedScheduleKey(share._id)), true);
  assert.doesNotMatch(JSON.stringify(workspace), /secret-link|private/);
  workspace.completed.push("Graphs");
  const reopened = await saveSharedSchedule(db, owner, share, { start: "2028-04-01" });
  assert.equal(reopened.status, 200);
  assert.deepEqual(reopened.body.completed, ["Graphs"]);
  assert.deepEqual(reopened.body.schedule, saved.body.schedule);
  assert.equal(writes, 1);
});
