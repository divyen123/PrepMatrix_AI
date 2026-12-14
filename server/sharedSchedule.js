import { createHash } from "node:crypto";
import { separatePlannerRecall } from "../src/utils/plannerLifecycle.js";
import { hasSharedSchedule, mergeSharedSchedule, shiftedSchedule } from "../src/utils/sharedSchedule.js";
import { syncWorkspaceMomentum } from "./momentumService.js";

// A stable task ID prefix allows a repeat visit to reopen the active plan
// without storing a bearer link in the recipient's workspace.
export function sharedScheduleKey(id) {
  return "shared-schedule-" + createHash("sha256").update(id).digest("hex").slice(0, 24);
}

// The caller holds the recipient's profile write fence. Only the active,
// authorized snapshot supplies task content, never a client-provided schedule.
export async function saveSharedSchedule(db, owner, share, options) {
  const collection = db.collection("workspaces");
  const workspace = await collection.findOne(owner) || {};
  const current = separatePlannerRecall(workspace);
  const key = sharedScheduleKey(share._id);
  if (hasSharedSchedule(current.schedule, key)) return {
    status: 200, body: { ...current, scheduleStartDate: workspace.scheduleStartDate },
  };
  const shifted = shiftedSchedule(share.sections, options, key);
  if (!shifted.length) return { status: 400, body: { error: "Choose a valid starting date and study pace." } };
  const schedule = mergeSharedSchedule(current.schedule, workspace.scheduleStartDate, shifted, current.completed);
  if (!schedule.length) return { status: 409, body: {
    error: "Some existing Planner days have missing or duplicate dates. Resolve those dates before importing.",
  } };
  const planner = { ...current, schedule, scheduleStartDate: schedule[0].date };
  const updatedAt = new Date();
  const momentumSchedule = await syncWorkspaceMomentum(db, owner, workspace, { ...workspace, ...planner }, updatedAt);
  await collection.updateOne(owner, {
    $set: { ...planner, momentumSchedule, updatedAt }, $setOnInsert: owner,
  }, { upsert: true });
  return { status: 201, body: planner };
}
