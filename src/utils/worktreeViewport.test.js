import assert from "node:assert/strict";
import test from "node:test";
import { canvasPoint, childPosition, fitWorktree, listenForWorktreeZoom, revealNode, zoomAt } from "./worktreeViewport.js";

const canvas = {
  clientWidth: 998, clientHeight: 498,
  offsetWidth: 1000, offsetHeight: 500,
  clientLeft: 1, clientTop: 1,
  getBoundingClientRect: () => ({ left: 250, top: 50, width: 900, height: 450 }),
  contains: target => target === "node",
};

test("pointer zoom stays anchored through desktop density, existing pan and both zoom limits", () => {
  const point = canvasPoint(canvas, { clientX: 475, clientY: 140 });
  assert.deepEqual(point, { x: 249, y: 99 });
  const view = { zoom: 1.25, x: -30, y: 45 };
  const mapX = (point.x - view.x) / view.zoom;
  const mapY = (point.y - view.y) / view.zoom;
  for (const [delta, zoom] of [[0.05, 1.3], [-4, 0.4], [4, 2]]) {
    const next = zoomAt(view, delta, point);
    assert.equal(next.zoom, zoom);
    assert.ok(Math.abs(next.x + mapX * zoom - point.x) < 1e-6);
    assert.ok(Math.abs(next.y + mapY * zoom - point.y) < 1e-6);
  }
});

test("a large map fitted below the usual limit never zooms in when zooming out", () => {
  const fitted = { zoom: 0.3, x: 10, y: 10 };
  assert.equal(zoomAt(fitted, -0.1, { x: 0, y: 0 }), fitted);
  assert.equal(zoomAt(fitted, 0.1, { x: 0, y: 0 }).zoom, 0.4);
});

test("the map claims wheel and pinch zoom locally while other scrolling passes through", () => {
  const calls = [];
  let wheel;
  const worktree = {
    addEventListener(type, handler, options) {
      assert.equal(type, "wheel");
      assert.equal(options.passive, false);
      wheel = handler;
    },
    removeEventListener(type, handler) {
      assert.equal(type, "wheel");
      assert.equal(handler, wheel);
      wheel = null;
    },
  };
  function scroll(target, ctrlKey = false) {
    const event = {
      target, ctrlKey, deltaY: -100, clientX: 475, clientY: 140,
      preventDefault() { this.prevented = true; },
      stopPropagation() { this.stopped = true; },
    };
    wheel(event);
    assert.equal(event.prevented, event.stopped);
    return !!event.prevented;
  }
  const remove = listenForWorktreeZoom(worktree, canvas, (...args) => calls.push(args));
  assert.equal(scroll("node"), true);
  assert.equal(scroll("node", true), true);
  assert.equal(scroll("history"), false);
  assert.equal(scroll("header", true), true);
  assert.deepEqual(calls, [
    [0.05, { x: 249, y: 99 }],
    [0.05, { x: 249, y: 99 }],
    [0.05, { x: 499, y: 249 }],
  ]);
  remove();
  assert.equal(wheel, null);
  const unlock = listenForWorktreeZoom(worktree, canvas, null);
  assert.equal(scroll("node", true), true);
  assert.equal(calls.length, 3);
  unlock();
});

test("fullscreen fits the measured graph including negative coordinates and wrapped labels", () => {
  const nodes = [
    { offsetLeft: -80, offsetTop: 100, offsetWidth: 180, offsetHeight: 50 },
    { offsetLeft: 150, offsetTop: 450, offsetWidth: 180, offsetHeight: 110 },
  ];
  const view = fitWorktree({ ...canvas, querySelectorAll: () => nodes });
  assert.ok(Math.abs(view.zoom - 0.9) < 1e-6);
  assert.equal(view.x + 125 * view.zoom, canvas.clientWidth / 2);
  assert.ok(view.y + 100 * view.zoom >= 24);
  assert.ok(view.y + 560 * view.zoom <= canvas.clientHeight - 56);

  const wide = [0, 4_000].map(offsetLeft => ({ offsetLeft, offsetTop: 0, offsetWidth: 180, offsetHeight: 60 }));
  const small = fitWorktree({ ...canvas, querySelectorAll: () => wide });
  assert.ok(small.x >= 0 && small.x + 4_180 * small.zoom <= canvas.clientWidth, "a wide map is not cut off");
});

test("new children use the nearest free space below their parent without moving siblings", () => {
  const card = (nodeId, x, y, height = 40) => ({
    dataset: { nodeId }, offsetWidth: 180, offsetHeight: height, offsetLeft: x, offsetTop: y,
  });
  const parent = { id: "parent", x: 300, y: 20 };
  const nodes = [card(parent.id, parent.x, parent.y)];
  const map = { querySelectorAll: () => nodes };
  assert.deepEqual(childPosition(map, parent), { x: 300, y: 140 });
  nodes.push(card("first", 300, 140));
  assert.deepEqual(childPosition(map, parent), { x: 504, y: 140 });
  nodes.push(card("another-branch", 510, 100, 115));
  assert.deepEqual(childPosition(map, parent), { x: 96, y: 140 });
  assert.equal(nodes[1].offsetLeft, 300);
  nodes[0].offsetHeight = 155;
  assert.equal(childPosition(map, parent).y, 199);
});

test("revealing a child pans just enough to keep the label above the controls at the same zoom", () => {
  const view = { x: 30, y: 15, zoom: 1.5 };
  const node = { offsetTop: 80, offsetLeft: 100, offsetWidth: 180, offsetHeight: 44 };
  assert.deepEqual(revealNode(view, canvas, node), view);
  const child = { ...node, offsetTop: 400, offsetLeft: -240 };
  const next = revealNode(view, canvas, child);
  assert.equal(next.zoom, view.zoom);
  assert.equal(child.offsetLeft * next.zoom + next.x, 12);
  assert.equal((child.offsetTop + child.offsetHeight) * next.zoom + next.y, canvas.clientHeight - 54);
});
