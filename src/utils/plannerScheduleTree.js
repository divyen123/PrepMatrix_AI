import { getScheduleDateKey, toLocalDateKey } from "./scheduleDates.js";
import {
  getPlannerDayProgression,
  getPlannerNextUnlockCandidateIndex,
  getPlannerSessionLabel,
  isPlannerMemoryReviewTask,
  isPlannerTaskCompleted,
  isPlannerTaskPending,
} from "./plannerScheduleProgress.js";

export const PLANNER_TREE_STATES = Object.freeze(["done", "today", "missed", "todo", "locked"]);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS_PER_WEEK = 7;

const WIDE_SIZES = {
  root: { width: 142, height: 152 },
  week: { width: 184, height: 62 },
  day: { width: 230, height: 62 },
  task: { width: 252, height: 56 },
};
const WIDE_COLUMN_GAP = 46;
const COMPACT_HEIGHTS = { root: 92, week: 62, day: 62, task: 56 };
const COMPACT_INDENT = 22;
const ROW_GAP = 12;
// Below this scale the node text becomes hard to read, so the vertical path takes over.
const MIN_READABLE_ZOOM = 0.85;
const VIEW_PADDING = 24;

function shortDate(dateKey) {
  const [, month, day] = String(dateKey || "").split("-").map(Number);
  return month && day ? `${day} ${MONTHS[month - 1]}` : "";
}

function dateRange(fromKey, toKey) {
  const from = shortDate(fromKey);
  const to = shortDate(toKey);
  if (!from || !to || from === to) return from;
  return fromKey.slice(0, 7) === toKey.slice(0, 7) ? `${Number(fromKey.slice(8))}–${to}` : `${from} – ${to}`;
}

function dayNumberFromKey(dateKey) {
  return Date.parse(dateKey + "T00:00:00Z") / 86_400_000;
}

function countStates(tasks) {
  const counts = Object.fromEntries(PLANNER_TREE_STATES.map((state) => [state, 0]));
  tasks.forEach((task) => { counts[task.state] += 1; });
  return counts;
}

/** Trouble stays visible on a closed branch, and green means every task is finished. */
function branchState(counts, total) {
  if (!total) return "rest";
  if (counts.done === total) return "done";
  if (counts.missed) return "missed";
  if (counts.today) return "today";
  return counts.todo ? "todo" : "locked";
}

function describeDay({ counts, quizReady, state, total }) {
  if (state === "rest") return "Revision day";
  if (state === "done") return total === 1 ? "Task done" : `All ${total} done`;
  if (state === "missed") return `${counts.missed} missed, ${counts.done} done`;
  if (quizReady) return "Quiz opens it early";
  if (state === "locked") return `Locked, ${total} task${total === 1 ? "" : "s"}`;
  return `${counts.done} of ${total} done`;
}

function buildTask(task, { completed, dateKey, dayIndex, isLocked, taskIndex, todayKey }) {
  const isDone = !isPlannerTaskPending(task, completed);
  // A reopened task was finished once, so an old date does not make it "missed".
  const isRedo = !isDone && isPlannerTaskCompleted(task, completed);
  let state = "todo";
  if (isDone) state = "done";
  else if (isLocked) state = "locked";
  else if (dateKey && dateKey === todayKey) state = "today";
  else if (dateKey && dateKey < todayKey && !isRedo) state = "missed";

  return {
    children: [],
    dayIndex,
    id: `task-${dayIndex}-${taskIndex}`,
    isLocked,
    isMemoryReview: isPlannerMemoryReviewTask(task),
    isRedo,
    kind: "task",
    session: getPlannerSessionLabel(task.time),
    state,
    taskIndex,
    title: task.task.trim(),
  };
}

function groupIntoWeeks(days) {
  if (days.length <= DAYS_PER_WEEK) return null;
  const allDated = days.every((day) => day.dateKey);
  const firstDay = allDated ? dayNumberFromKey(days[0].dateKey) : 0;
  const weeks = new Map();
  days.forEach((day, index) => {
    const offset = allDated ? dayNumberFromKey(day.dateKey) - firstDay : index;
    const weekIndex = Math.max(0, Math.floor(offset / DAYS_PER_WEEK));
    if (!weeks.has(weekIndex)) weeks.set(weekIndex, []);
    weeks.get(weekIndex).push(day);
  });
  return [...weeks].map(([weekIndex, weekDays]) => {
    const tasks = weekDays.flatMap((day) => day.children);
    const counts = countStates(tasks);
    return {
      children: weekDays,
      counts,
      done: counts.done,
      id: `week-${weekIndex}`,
      isCurrent: weekDays.some((day) => day.isCurrent),
      kind: "week",
      state: branchState(counts, tasks.length),
      subtitle: dateRange(weekDays[0].dateKey, weekDays.at(-1).dateKey),
      title: `Week ${weekIndex + 1}`,
      total: tasks.length,
    };
  });
}

/**
 * Turns the saved schedule into plan > week > day > task nodes. It uses the same
 * completion and lock helpers as the list, so both views always agree.
 */
export function buildPlannerTree({
  schedule = [],
  completed = [],
  scheduleStartDate = "",
  today = new Date(),
} = {}) {
  const safeSchedule = Array.isArray(schedule) ? schedule : [];
  const todayKey = toLocalDateKey(today);
  const quizDayIndex = getPlannerNextUnlockCandidateIndex(
    safeSchedule, completed, scheduleStartDate, today,
  );

  const days = safeSchedule.map((day, dayIndex) => {
    const dateKey = getScheduleDateKey(day, dayIndex, scheduleStartDate);
    const { isLocked } = getPlannerDayProgression(
      safeSchedule, completed, dayIndex, scheduleStartDate, today,
    );
    const children = (Array.isArray(day?.tasks) ? day.tasks : []).flatMap((task, taskIndex) => (
      typeof task?.task === "string" && task.task.trim()
        ? [buildTask(task, { completed, dateKey, dayIndex, isLocked, taskIndex, todayKey })]
        : []
    ));
    const counts = countStates(children);
    const total = children.length;
    const state = branchState(counts, total);
    const isCurrent = Boolean(dateKey) && dateKey === todayKey;
    const quizReady = dayIndex === quizDayIndex;
    const number = Number.parseInt(day?.day, 10) || dayIndex + 1;
    const date = shortDate(dateKey);
    return {
      children,
      counts,
      date,
      dateKey,
      dayIndex,
      done: counts.done,
      id: `day-${dayIndex}`,
      isCurrent,
      isLocked,
      kind: "day",
      number,
      quizReady,
      state,
      subtitle: describeDay({ counts, quizReady, state, total }),
      title: `Day ${number}${isCurrent ? " · Today" : date ? ` · ${date}` : ""}`,
      total,
    };
  });

  const focusDay = days.find((day) => day.isCurrent)
    || days.find((day) => day.total > day.done)
    || days.at(-1)
    || null;
  const weeks = groupIntoWeeks(days);
  const counts = countStates(days.flatMap((day) => day.children));
  const total = days.reduce((sum, day) => sum + day.total, 0);
  const root = {
    children: weeks || days,
    counts,
    done: counts.done,
    id: "root",
    kind: "root",
    state: branchState(counts, total),
    subtitle: `${counts.done} of ${total} done`,
    title: "My study plan",
    total,
  };

  return {
    counts,
    depth: weeks ? 4 : 3,
    focusDayId: focusDay?.id || "",
    focusIsToday: Boolean(focusDay?.isCurrent),
    root,
  };
}

/** Lists every node, parents before children. */
export function flattenPlannerTree(node) {
  return [node, ...node.children.flatMap(flattenPlannerTree)];
}

/** The branches to open so that a day's tasks are on screen. */
export function getPlannerTreePath(tree, dayId) {
  const parent = tree.root.children.find((node) => (
    node.kind === "week" && node.children.some((day) => day.id === dayId)
  ));
  return [parent?.id, dayId].filter(Boolean);
}

export function plannerTreeNodeMatches(node, state) {
  if (!state) return true;
  return node.kind === "task" ? node.state === state : node.counts[state] > 0;
}

/** Opens only the weeks and days that contain a task in the chosen state. */
export function getPlannerTreeBranchesFor(tree, state) {
  return flattenPlannerTree(tree.root)
    .filter((node) => (node.kind === "week" || node.kind === "day") && plannerTreeNodeMatches(node, state))
    .map((node) => node.id);
}

/** Long names get a second line, because the chapter number usually comes last. */
function nodeHeight(node, height, width) {
  if (node.kind !== "task") return height;
  const charactersPerLine = Math.floor((width - 58) / 6.8);
  return node.title.length > charactersPerLine ? height + 17 : height;
}

function wideColumns(tree) {
  const kinds = tree.depth === 4 ? ["root", "week", "day", "task"] : ["root", "day", "task"];
  const columns = {};
  let x = 0;
  kinds.forEach((kind) => {
    columns[kind] = x;
    x += WIDE_SIZES[kind].width + WIDE_COLUMN_GAP;
  });
  return { columns, width: x - WIDE_COLUMN_GAP };
}

export function shouldUseCompactPlannerTree(tree, canvasWidth) {
  return canvasWidth < wideColumns(tree).width * MIN_READABLE_ZOOM;
}

/**
 * Positions the visible nodes. Wide canvases grow from left to right with each
 * parent centred on its children. Compact ones stack into a single vertical path.
 */
export function layoutPlannerTree(tree, openIds, { compact = false, width = 0 } = {}) {
  const nodes = [];
  const childrenOf = (node) => (node.kind === "root" || openIds.has(node.id) ? node.children : []);

  if (compact) {
    let y = 0;
    const place = (node, depth, parentId) => {
      const x = depth * COMPACT_INDENT;
      const nodeWidth = Math.max(120, Math.floor(width) - x);
      const height = nodeHeight(node, COMPACT_HEIGHTS[node.kind], nodeWidth);
      nodes.push({ height, id: node.id, node, parentId, width: nodeWidth, x, y });
      y += height + ROW_GAP;
      childrenOf(node).forEach((child) => place(child, depth + 1, node.id));
    };
    place(tree.root, 0, "");
    return { height: y - ROW_GAP, nodes, width };
  }

  const { columns, width: totalWidth } = wideColumns(tree);
  const childBlockHeight = (node) => childrenOf(node)
    .reduce((sum, child) => sum + blockHeight(child) + ROW_GAP, -ROW_GAP);
  const sizeOf = (node) => {
    const { height, width: nodeWidth } = WIDE_SIZES[node.kind];
    return { height: nodeHeight(node, height, nodeWidth), width: nodeWidth };
  };
  const blockHeight = (node) => Math.max(sizeOf(node).height, childBlockHeight(node));
  const place = (node, top, parentId) => {
    const size = sizeOf(node);
    const block = blockHeight(node);
    nodes.push({
      ...size, id: node.id, node, parentId, x: columns[node.kind], y: Math.round(top + (block - size.height) / 2),
    });
    let childTop = top + (block - childBlockHeight(node)) / 2;
    childrenOf(node).forEach((child) => {
      place(child, childTop, node.id);
      childTop += blockHeight(child) + ROW_GAP;
    });
  };
  place(tree.root, 0, "");
  return { height: blockHeight(tree.root), nodes, width: totalWidth };
}

function boundsOf(nodes) {
  return {
    bottom: Math.max(...nodes.map((node) => node.y + node.height)),
    left: Math.min(...nodes.map((node) => node.x)),
    right: Math.max(...nodes.map((node) => node.x + node.width)),
    top: Math.min(...nodes.map((node) => node.y)),
  };
}

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

/** Fits the full width at a readable size, then centres vertically on the wanted nodes. */
export function getPlannerTreeViewport(layout, canvas, focusIds = []) {
  const zoom = clamp((canvas.width - VIEW_PADDING * 2) / layout.width, 0.5, 1.15);
  const treeHeight = layout.height * zoom;
  const x = (canvas.width - layout.width * zoom) / 2;
  if (treeHeight <= canvas.height - VIEW_PADDING * 2) {
    return { x, y: (canvas.height - treeHeight) / 2, zoom };
  }
  const wanted = layout.nodes.filter((node) => focusIds.includes(node.id));
  const { bottom, top } = boundsOf(wanted.length ? wanted : layout.nodes);
  const centred = canvas.height / 2 - ((top + bottom) / 2) * zoom;
  return { x, y: clamp(centred, canvas.height - VIEW_PADDING - treeHeight, VIEW_PADDING), zoom };
}

/** Moves the view only as far as needed to show the given nodes. */
export function revealPlannerTreeNodes(viewport, layout, canvas, ids) {
  const wanted = layout.nodes.filter((node) => ids.includes(node.id));
  if (!wanted.length) return viewport;
  const { bottom, left, right, top } = boundsOf(wanted);
  const shift = (offset, start, end, size) => {
    const from = offset + start * viewport.zoom;
    const to = offset + end * viewport.zoom;
    // The start wins when the nodes are larger than the canvas.
    if (from < VIEW_PADDING || to - from > size - VIEW_PADDING * 2) return offset + VIEW_PADDING - from;
    if (to > size - VIEW_PADDING) return offset + size - VIEW_PADDING - to;
    return offset;
  };
  return {
    x: shift(viewport.x, left, right, canvas.width),
    y: shift(viewport.y, top, bottom, canvas.height),
    zoom: viewport.zoom,
  };
}
