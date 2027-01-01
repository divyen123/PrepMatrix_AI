// Client coordinates include the app's desktop CSS zoom. The map transform
// and its node positions use unscaled coordinates inside the canvas border.
export function canvasPoint(canvas, pointer) {
  if (!pointer) return { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (pointer.clientX - bounds.left) * canvas.offsetWidth / bounds.width - canvas.clientLeft,
    y: (pointer.clientY - bounds.top) * canvas.offsetHeight / bounds.height - canvas.clientTop,
  };
}

export function zoomAt(view, delta, point) {
  // A large map can already be fitted smaller than the usual limit.
  const zoom = Math.max(Math.min(0.4, view.zoom), Math.min(2, view.zoom + delta));
  if (zoom === view.zoom) return view;
  const ratio = zoom / view.zoom;
  return {
    zoom,
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
  };
}

// The nearest free slot is directly below the parent or beside a node
// already on this row, including nodes from other branches.
export function childPosition(canvas, parent) {
  const nodes = [...canvas.querySelectorAll(".worktree-node")];
  const source = nodes.find(node => node.dataset.nodeId === String(parent.id));
  const width = source?.offsetWidth || 180;
  const gap = 24;
  const y = (source?.offsetTop ?? parent.y) + Math.max(120, (source?.offsetHeight ?? 0) + gap);
  const center = source?.offsetLeft ?? parent.x;
  const row = nodes.filter(node =>
    node.offsetTop + node.offsetHeight + gap > y && node.offsetTop < y + 100);
  const slots = [center, ...row.flatMap(node => [
    node.offsetLeft + node.offsetWidth + gap, node.offsetLeft - width - gap,
  ])];
  slots.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
  const x = slots.find(left => row.every(node =>
    left >= node.offsetLeft + node.offsetWidth + gap || left + width + gap <= node.offsetLeft));
  return { x: x ?? center, y };
}

export function revealNode(view, canvas, node) {
  const { zoom } = view;
  const x = node.offsetLeft * zoom;
  const y = node.offsetTop * zoom;
  const right = x + node.offsetWidth * zoom;
  const bottom = y + node.offsetHeight * zoom;
  // Leave space for the zoom controls along the bottom of the map.
  return {
    zoom,
    x: Math.max(12 - x, Math.min(view.x, canvas.clientWidth - 12 - right)),
    y: Math.max(12 - y, Math.min(view.y, canvas.clientHeight - 54 - bottom)),
  };
}

// Measure the laid-out nodes, including labels that wrap. Offsets are in
// map coordinates, so the current pan and zoom do not affect the result.
export function fitWorktree(canvas) {
  const nodes = [...canvas.querySelectorAll(".worktree-node")];
  if (!nodes.length) return { zoom: 1, x: 0, y: 0 };
  const left = Math.min(...nodes.map(node => node.offsetLeft));
  const top = Math.min(...nodes.map(node => node.offsetTop));
  const right = Math.max(...nodes.map(node => node.offsetLeft + node.offsetWidth));
  const bottom = Math.max(...nodes.map(node => node.offsetTop + node.offsetHeight));
  const zoom = Math.max(0.15, Math.min(1.5,
    (canvas.clientWidth - 48) / (right - left),
    (canvas.clientHeight - 84) / (bottom - top),
  ));
  return {
    zoom,
    x: (canvas.clientWidth - (left + right) * zoom) / 2,
    y: (canvas.clientHeight - (top + bottom) * zoom) / 2 - 16,
  };
}

export function listenForWorktreeZoom(worktree, canvas, onZoom) {
  function handleWheel(event) {
    const overCanvas = canvas.contains(event.target);
    // Leave normal scrolling available for the form, node list and history.
    if (!overCanvas && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.deltaY || !onZoom) return;
    onZoom(-Math.sign(event.deltaY) * 0.05, canvasPoint(canvas, overCanvas ? event : null));
  }

  // React's delegated wheel listener is passive. Claim browser zoom even at
  // the map's zoom limits or while the viewport is locked.
  worktree.addEventListener("wheel", handleWheel, { passive: false });
  return () => worktree.removeEventListener("wheel", handleWheel);
}
