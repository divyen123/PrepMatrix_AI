import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Background, getBezierPath, Handle, Position, ReactFlow, useInternalNode } from "@xyflow/react";
import { animate, useReducedMotion } from "motion/react";
import {
  BrainCircuit,
  Check,
  ChevronRight,
  Circle,
  CircleCheck,
  KeyRound,
  LocateFixed,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import "@xyflow/react/dist/style.css";
import "./PlannerScheduleTree.css";
import { acquireDocumentScrollLock } from "../utils/documentScrollLock.js";
import {
  buildPlannerTree,
  getPlannerTreeBranchesFor,
  getPlannerTreePath,
  getPlannerTreeViewport,
  layoutPlannerTree,
  PLANNER_TREE_STATES,
  plannerTreeNodeMatches,
  revealPlannerTreeNodes,
  shouldUseCompactPlannerTree,
} from "../utils/plannerScheduleTree.js";

const STATE_META = {
  done: { icon: Check, label: "Done" },
  today: { icon: MapPin, label: "Today" },
  missed: { icon: TriangleAlert, label: "Missed" },
  todo: { icon: Circle, label: "To do" },
  locked: { icon: Lock, label: "Locked" },
  rest: { icon: RefreshCw, label: "Revision" },
};
const HINT = "Select a day to open it, or a task to tick it off.";
const FIXED_VIEW = { x: 0, y: 0, zoom: 1 };
const NO_FILTER = "";
const COMPACT_TRUNK_X = 11;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.6;
const ZOOM_STEPS = [
  { factor: 0.8, icon: <Minus aria-hidden="true" size={16} />, label: "Zoom out" },
  { factor: 1.25, icon: <Plus aria-hidden="true" size={16} />, label: "Zoom in" },
];
const nodeElementId = (id) => `planner-tree-${id}`;

function ProgressRing({ children, done, size, stroke, total }) {
  const radius = (size - stroke) / 2;
  const percent = total ? (done / total) * 100 : 0;
  const circle = { cx: size / 2, cy: size / 2, r: radius, strokeWidth: stroke };
  return (
    <span className="planner-tree-ring" style={{ height: size, width: size }}>
      <svg aria-hidden="true" height={size} width={size}>
        <circle {...circle} />
        <circle {...circle} className="is-progress" pathLength="100" strokeDasharray={`${percent} 100`} />
      </svg>
      {children}
    </span>
  );
}

function BranchNode({ actions, node, open }) {
  const Icon = node.quizReady ? KeyRound : STATE_META[node.state].icon;
  const content = (
    <>
      <ProgressRing done={node.done} size={34} stroke={3.5} total={node.total}>
        <Icon aria-hidden="true" size={15} strokeWidth={2.4} />
      </ProgressRing>
      <span className="planner-tree-copy">
        <strong>
          {node.title}
          {node.kind === "week" && node.total > 0 && <span>{node.done}/{node.total}</span>}
        </strong>
        <small>{node.subtitle}</small>
      </span>
    </>
  );
  if (!node.children.length) return <div className="planner-tree-main">{content}</div>;
  return (
    <>
      <button
        aria-expanded={open}
        aria-label={`${node.title}, ${node.subtitle}, ${node.done} of ${node.total} tasks done, ${STATE_META[node.state].label}`}
        className="planner-tree-main"
        id={nodeElementId(node.id)}
        onClick={() => actions.toggle(node)}
        type="button"
      >
        {content}
        {!node.quizReady && <ChevronRight aria-hidden="true" className="planner-tree-chevron" size={16} />}
      </button>
      {node.quizReady && (
        <button
          aria-haspopup="dialog"
          aria-label={`Take unlock quiz for Day ${node.number}`}
          className="planner-tree-quiz"
          onClick={() => actions.unlock(node)}
          type="button"
        >
          Quiz
        </button>
      )}
    </>
  );
}

const TASK_ICONS = {
  done: CircleCheck,
  locked: Lock,
  missed: TriangleAlert,
  recall: BrainCircuit,
  redo: RotateCcw,
  today: Circle,
  todo: Circle,
};

function taskIconName(node) {
  if (node.state === "done" || node.state === "locked") return node.state;
  if (node.isMemoryReview) return "recall";
  return node.isRedo ? "redo" : node.state;
}

function taskActionLabel(node) {
  if (node.isLocked) return `${node.title}, locked`;
  if (node.isMemoryReview) return `Open memory recall session for ${node.title}`;
  if (node.state === "done") return `${node.title}, done. Do it again`;
  return `Mark ${node.title} complete${node.state === "missed" ? ", missed" : ""}`;
}

function TaskNode({ actions, node }) {
  const Icon = TASK_ICONS[taskIconName(node)];
  const note = [node.session, node.isRedo && "Do again", node.state === "missed" && "Missed"]
    .filter(Boolean).join(" · ");
  return (
    <button
      aria-disabled={node.isLocked || undefined}
      aria-label={taskActionLabel(node)}
      className="planner-tree-main planner-tree-task"
      data-planner-can-complete={!node.isLocked && !node.isMemoryReview && node.state !== "done"}
      data-planner-day-index={node.dayIndex}
      data-planner-task-index={node.taskIndex}
      id={nodeElementId(node.id)}
      onClick={() => actions.activate(node)}
      title={node.title}
      type="button"
    >
      <Icon aria-hidden="true" className="planner-tree-task-icon" size={18} strokeWidth={2.2} />
      <span className="planner-tree-copy">
        <strong>{node.title}</strong>
        {note && <small>{note}</small>}
      </span>
    </button>
  );
}

/** React Flow only draws a line between nodes that own a handle, so these stay invisible. */
function LineAnchors({ compact, node }) {
  return (
    <>
      {node.kind !== "root" && <Handle isConnectable={false} position={Position.Left} type="target" />}
      {node.kind !== "task" && (
        <Handle
          isConnectable={false}
          position={compact ? Position.Bottom : Position.Right}
          type="source"
        />
      )}
    </>
  );
}

function PlannerNode({ data }) {
  const { actions, compact, dimmed, node, open } = data;
  const className = [
    "planner-tree-node",
    `is-${node.kind}`,
    `is-${node.state}`,
    compact && "is-compact",
    dimmed && "is-dimmed",
    open && "is-open",
  ].filter(Boolean).join(" ");

  if (node.kind === "root") {
    const percent = node.total ? Math.round((node.done / node.total) * 100) : 0;
    return (
      <div className={className}>
        <LineAnchors compact={compact} node={node} />
        <ProgressRing done={node.done} size={68} stroke={6} total={node.total}>
          <b>{percent}%</b>
        </ProgressRing>
        <span className="planner-tree-copy">
          <strong>{node.title}</strong>
          <small>{node.subtitle}</small>
        </span>
      </div>
    );
  }
  return (
    <div className={className} onFocus={(event) => actions.reveal(event, node)}>
      <LineAnchors compact={compact} node={node} />
      {node.kind === "task"
        ? <TaskNode actions={actions} node={node} />
        : <BranchNode actions={actions} node={node} open={open} />}
    </div>
  );
}

/** Lines use the layout's own box sizes, because measured handles drift when the zoom changes. */
function PlannerEdge({ data, source, target }) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from || !to) return null;
  const start = from.internals.positionAbsolute;
  const end = to.internals.positionAbsolute;
  const sourceX = start.x + (data.compact ? COMPACT_TRUNK_X : from.measured.width);
  const sourceY = start.y + (data.compact ? from.measured.height : from.measured.height / 2);
  const targetX = end.x;
  const targetY = end.y + to.measured.height / 2;
  let path;
  if (data.compact) {
    const bend = Math.min(8, targetX - sourceX);
    path = `M ${sourceX} ${sourceY} V ${targetY - bend} Q ${sourceX} ${targetY} ${sourceX + bend} ${targetY} H ${targetX}`;
  } else {
    [path] = getBezierPath({
      sourcePosition: Position.Right, sourceX, sourceY, targetPosition: Position.Left, targetX, targetY,
    });
  }
  const className = [
    "planner-tree-edge",
    `is-${data.state}`,
    data.compact && "is-compact",
    data.dimmed && "is-dimmed",
  ].filter(Boolean).join(" ");
  return <path className={className} d={path} />;
}

const nodeTypes = {
  // Position is applied by the wrapper, so moving a node never re-renders its content.
  planner: memo(PlannerNode, (previous, next) => previous.data === next.data),
};
const edgeTypes = { planner: memo(PlannerEdge) };

const mix = (from, to, amount) => from + (to - from) * amount;

function PlannerScheduleTree({
  completed,
  onComplete,
  onOpenMemoryReview,
  onReschedule,
  onUnlock,
  ref,
  schedule,
  scheduleStartDate,
  today,
}) {
  const reduceMotion = useReducedMotion();
  const tree = useMemo(
    () => buildPlannerTree({ completed, schedule, scheduleStartDate, today }),
    [completed, schedule, scheduleStartDate, today],
  );
  const [openIds, setOpenIds] = useState(() => new Set(getPlannerTreePath(tree, tree.focusDayId)));
  const [chosenFilter, setChosenFilter] = useState(NO_FILTER);
  const [message, setMessage] = useState(HINT);
  const [fullscreen, setFullscreen] = useState(false);
  const [canvas, setCanvas] = useState(null);
  // Null means "use the default view", which follows the canvas size.
  const [movedView, setMovedView] = useState(null);
  const [motion, setMotion] = useState(null);
  const sectionRef = useRef(null);
  const animationRef = useRef(null);

  // Ticking the last matching task would otherwise leave the whole tree dimmed.
  const filter = tree.counts[chosenFilter] ? chosenFilter : NO_FILTER;
  const compact = canvas ? shouldUseCompactPlannerTree(tree, canvas.width) : false;
  const layoutOptions = useMemo(() => ({ compact, width: canvas?.width || 0 }), [canvas?.width, compact]);
  const layout = useMemo(() => layoutPlannerTree(tree, openIds, layoutOptions), [layoutOptions, openIds, tree]);
  const defaultView = useMemo(
    () => (canvas && !compact ? getPlannerTreeViewport(layout, canvas, [tree.focusDayId]) : FIXED_VIEW),
    [canvas, compact, layout, tree.focusDayId],
  );
  const view = compact ? FIXED_VIEW : movedView || defaultView;

  const measureCanvas = useCallback((element) => {
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      if (!width || !height) return;
      setCanvas((current) => (
        current?.width === width && current?.height === height ? current : { height, width }
      ));
      setMovedView(null);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const openDialog = useCallback((dialog) => {
    if (!dialog) return undefined;
    const unlock = acquireDocumentScrollLock();
    dialog.showModal();
    return () => {
      dialog.close();
      unlock();
    };
  }, []);

  useEffect(() => () => animationRef.current?.stop(), []);

  const positionOf = (item) => {
    const from = motion?.from.get(item.id) || motion?.from.get(item.parentId);
    return from
      ? { x: mix(from.x, item.x, motion.amount), y: mix(from.y, item.y, motion.amount) }
      : { x: item.x, y: item.y };
  };

  /** Moves the nodes and the camera together, so the clicked node never jumps away. */
  const transitionTo = (nextOpenIds, chooseView) => {
    const nextLayout = layoutPlannerTree(tree, nextOpenIds, layoutOptions);
    const nextView = compact || !canvas ? FIXED_VIEW : chooseView(nextLayout);
    animationRef.current?.stop();
    setOpenIds(nextOpenIds);
    if (reduceMotion) {
      setMotion(null);
      setMovedView(nextView);
      return;
    }
    const from = new Map(layout.nodes.map((item) => [item.id, positionOf(item)]));
    const startView = view;
    const step = (amount) => {
      setMotion(amount < 1 ? { amount, from } : null);
      setMovedView({
        x: mix(startView.x, nextView.x, amount),
        y: mix(startView.y, nextView.y, amount),
        zoom: mix(startView.zoom, nextView.zoom, amount),
      });
    };
    step(0);
    animationRef.current = animate(0, 1, { duration: 0.3, ease: "easeOut", onUpdate: step });
  };

  const focusToday = () => {
    const path = getPlannerTreePath(tree, tree.focusDayId);
    setChosenFilter(NO_FILTER);
    setMessage(HINT);
    transitionTo(new Set([...openIds, ...path]), (nextLayout) => (
      getPlannerTreeViewport(nextLayout, canvas, [tree.focusDayId])
    ));
    window.requestAnimationFrame(() => {
      const day = document.getElementById(nodeElementId(tree.focusDayId));
      day?.focus({ preventScroll: true });
      (compact ? day : sectionRef.current)?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: compact ? "center" : "nearest",
      });
    });
  };
  useImperativeHandle(ref, () => ({ focusToday }));

  const chooseFilter = (state) => {
    const next = filter === state ? NO_FILTER : state;
    const branches = next
      ? getPlannerTreeBranchesFor(tree, next)
      : getPlannerTreePath(tree, tree.focusDayId);
    setChosenFilter(next);
    setMessage(next
      ? `Showing ${STATE_META[next].label.toLowerCase()} tasks. Select ${STATE_META[next].label} again to clear.`
      : HINT);
    transitionTo(new Set(branches), (nextLayout) => (
      getPlannerTreeViewport(nextLayout, canvas, next ? branches.slice(0, 1) : [tree.focusDayId])
    ));
  };

  const zoomBy = (factor) => {
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
    const scale = zoom / view.zoom;
    // Keep whatever is in the middle of the canvas in the middle.
    setMovedView({
      x: canvas.width / 2 - (canvas.width / 2 - view.x) * scale,
      y: canvas.height / 2 - (canvas.height / 2 - view.y) * scale,
      zoom,
    });
  };

  const leaveFullscreen = () => {
    setFullscreen(false);
    window.requestAnimationFrame(() => {
      document.querySelector("[data-planner-tree-fullscreen]")?.focus({ preventScroll: true });
    });
  };

  const toggleBranch = (node) => {
    const nextOpenIds = new Set(openIds);
    if (!nextOpenIds.delete(node.id)) nextOpenIds.add(node.id);
    const before = layout.nodes.find((item) => item.id === node.id);
    transitionTo(nextOpenIds, (nextLayout) => {
      const after = nextLayout.nodes.find((item) => item.id === node.id);
      const anchored = { ...view, y: view.y + (before.y - after.y) * view.zoom };
      const family = nextOpenIds.has(node.id) ? node.children.map((child) => child.id) : [];
      return revealPlannerTreeNodes(anchored, nextLayout, canvas, [node.id, ...family]);
    });
  };

  const activateTask = (node) => {
    const day = layout.nodes.find((item) => item.id === `day-${node.dayIndex}`)?.node;
    if (node.isLocked) {
      setMessage(day?.quizReady
        ? `Pass the Day ${day.number} quiz to open it early.`
        : `Day ${day?.number} is locked${day?.date ? ` until ${day.date}` : ""}.`);
      return;
    }
    if (node.isMemoryReview) {
      setFullscreen(false);
      onOpenMemoryReview(node.dayIndex, node.taskIndex);
      return;
    }
    if (node.state === "done") {
      onReschedule(node.dayIndex, node.taskIndex);
      setMessage(`${node.title} is open again.`);
      return;
    }
    onComplete(node.dayIndex, node.taskIndex);
    setMessage(day && day.done + 1 === day.total
      ? `${node.title} done. Day ${day.number} is complete.`
      : `${node.title} done.`);
  };

  const revealFocusedNode = (event, node) => {
    if (compact || motion || !canvas || !event.target.matches(":focus-visible")) return;
    setMovedView(revealPlannerTreeNodes(view, layout, canvas, [node.id]));
  };

  const handlers = {
    activate: activateTask,
    reveal: revealFocusedNode,
    toggle: toggleBranch,
    unlock: (node) => {
      // The quiz opens on the page, which the full-screen dialog would cover.
      setFullscreen(false);
      onUnlock(node.dayIndex);
    },
  };
  const handlersRef = useRef(handlers);
  useEffect(() => { handlersRef.current = handlers; });
  // Nodes keep one stable object, so only changed nodes re-render.
  const [actions] = useState(() => ({
    activate: (...args) => handlersRef.current.activate(...args),
    reveal: (...args) => handlersRef.current.reveal(...args),
    toggle: (...args) => handlersRef.current.toggle(...args),
    unlock: (...args) => handlersRef.current.unlock(...args),
  }));

  const nodeData = useMemo(() => new Map(layout.nodes.map(({ id, node }) => [id, {
    actions,
    compact,
    dimmed: node.kind !== "root" && !plannerTreeNodeMatches(node, filter),
    node,
    open: openIds.has(id),
  }])), [actions, compact, filter, layout.nodes, openIds]);
  const edges = useMemo(() => layout.nodes.filter((item) => item.parentId).map(({ id, node, parentId }) => ({
    data: { compact, dimmed: !plannerTreeNodeMatches(node, filter), state: node.state },
    id: `${parentId}>${id}`,
    source: parentId,
    target: id,
    type: "planner",
    // Coloured lines stay on top where they share a path with grey ones.
    zIndex: ["done", "today", "missed"].includes(node.state) ? 1 : 0,
  })), [compact, filter, layout.nodes]);
  const nodes = layout.nodes.map((item) => ({
    data: nodeData.get(item.id),
    height: item.height,
    id: item.id,
    measured: { height: item.height, width: item.width },
    position: positionOf(item),
    type: "planner",
    width: item.width,
    zIndex: 2,
  }));

  const content = (
    <section
      aria-label="Visual study schedule"
      className={`planner-tree${fullscreen ? " is-fullscreen" : ""}${compact ? " is-compact" : ""}`}
      ref={sectionRef}
    >
      <div className="planner-tree-toolbar">
        <div aria-label="Highlight tasks by status" className="planner-tree-legend" role="group">
          {PLANNER_TREE_STATES
            .filter((state) => tree.counts[state] || (state !== "todo" && state !== "locked"))
            .map((state) => {
              const { icon: Icon, label } = STATE_META[state];
              return (
                <button
                  aria-pressed={filter === state}
                  className={`planner-tree-chip is-${state}`}
                  disabled={!tree.counts[state]}
                  key={state}
                  onClick={() => chooseFilter(state)}
                  type="button"
                >
                  <Icon aria-hidden="true" size={14} strokeWidth={2.4} />
                  {label} <b>{tree.counts[state]}</b>
                </button>
              );
            })}
        </div>
        <div className="planner-tree-tools">
          <button className="planner-tree-tool" onClick={focusToday} type="button">
            <LocateFixed aria-hidden="true" size={15} />
            {tree.focusIsToday ? "Go to today" : "Go to next task"}
          </button>
          {!compact && ZOOM_STEPS.map(({ factor, icon, label }) => (
            <button
              aria-label={label}
              className="planner-tree-tool is-icon"
              disabled={!canvas}
              key={label}
              onClick={() => zoomBy(factor)}
              title={label}
              type="button"
            >
              {icon}
            </button>
          ))}
          {(!compact || fullscreen) && (
            <button
              aria-label={fullscreen ? "Exit full screen" : "Open full screen"}
              className="planner-tree-tool is-icon"
              data-planner-tree-fullscreen="true"
              onClick={fullscreen ? leaveFullscreen : () => setFullscreen(true)}
              title={fullscreen ? "Exit full screen" : "Full screen"}
              type="button"
            >
              {fullscreen ? <Minimize2 aria-hidden="true" size={16} /> : <Maximize2 aria-hidden="true" size={16} />}
            </button>
          )}
        </div>
      </div>
      <div className="planner-tree-canvas" ref={measureCanvas} style={compact ? { height: layout.height } : undefined}>
        {canvas && (
          <ReactFlow
            deleteKeyCode={null}
            disableKeyboardA11y
            edges={edges}
            edgesFocusable={false}
            edgeTypes={edgeTypes}
            elementsSelectable={false}
            maxZoom={MAX_ZOOM}
            minZoom={MIN_ZOOM}
            nodes={nodes}
            nodesConnectable={false}
            nodesDraggable={false}
            nodesFocusable={false}
            nodeTypes={nodeTypes}
            onViewportChange={compact ? undefined : setMovedView}
            panActivationKeyCode={null}
            panOnDrag={!compact}
            preventScrolling={fullscreen && !compact}
            proOptions={{ hideAttribution: true }}
            selectionKeyCode={null}
            viewport={view}
            zoomOnDoubleClick={false}
            zoomOnPinch={!compact}
            zoomOnScroll={fullscreen && !compact}
          >
            {!compact && <Background color="var(--planner-tree-dots)" gap={22} size={1.1} />}
          </ReactFlow>
        )}
      </div>
      <p aria-atomic="true" aria-live="polite" className="planner-tree-message">{message}</p>
    </section>
  );

  if (!fullscreen) return content;
  return createPortal(
    <dialog
      aria-label="Visual study schedule, full screen"
      className="planner-tree-dialog"
      onCancel={(event) => {
        event.preventDefault();
        leaveFullscreen();
      }}
      ref={openDialog}
    >
      {content}
    </dialog>,
    document.body,
  );
}

export default PlannerScheduleTree;
