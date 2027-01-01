import assert from "node:assert/strict";
import test from "node:test";
import { layoutDiagram } from "./diagramLayout.js";

const diagram = (pairs, labels = {}) => {
  const ids = [...new Set(pairs.flatMap(([from, to]) => [from, to]))];
  return {
    nodes: ids.map((id) => ({ id, label: id, detail: "" })),
    edges: pairs.map(([from, to]) => ({ from, to, label: labels[`${from}${to}`] || "" })),
  };
};
const at = (layout, id) => layout.nodes.find((node) => node.id === id);

function assertTidy(layout) {
  for (const [index, node] of layout.nodes.entries()) {
    assert.ok(node.x >= 0 && node.y >= 0 && node.x + node.width <= layout.width && node.y + node.height <= layout.height, node.id);
    for (const other of layout.nodes.slice(index + 1)) {
      assert.ok(
        node.x + node.width <= other.x || other.x + other.width <= node.x
          || node.y + node.height <= other.y || other.y + other.height <= node.y,
        `${node.id} overlaps ${other.id}`,
      );
    }
  }
  for (const edge of layout.edges) assert.match(edge.path, /^M[\d. -]+(?:C[\d. -]+)+$/u);
}

test("arrows point down through rows that never overlap", () => {
  const layout = layoutDiagram(diagram([["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]]));
  assertTidy(layout);
  assert.ok(at(layout, "a").y < at(layout, "b").y && at(layout, "b").y < at(layout, "d").y);
  assert.equal(at(layout, "b").y, at(layout, "c").y);
  assert.ok(layout.edges.every((edge) => !edge.returns));
});

const pointsOn = (path) => {
  const numbers = path.match(/-?[\d.]+/gu).map(Number);
  const spots = [];
  for (let start = 0; start + 7 < numbers.length; start += 6) {
    for (let step = 0; step <= 20; step += 1) {
      const t = step / 20;
      const mix = (axis) => [0, 2, 4, 6].reduce((sum, point, index) => (
        sum + numbers[start + point + axis] * [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3][index]
      ), 0);
      spots.push([mix(0), mix(1)]);
    }
  }
  return spots;
};

test("a loop keeps its order and sends one arrow back up, clear of every box", () => {
  const layout = layoutDiagram(diagram([["a", "b"], ["b", "c"], ["c", "a"]]));
  assertTidy(layout);
  assert.deepEqual(layout.edges.map((edge) => edge.returns), [false, false, true]);
  const back = pointsOn(layout.edges[2].path);
  assert.deepEqual([back[0][1], back.at(-1)[1]], [at(layout, "c").y, at(layout, "a").y + at(layout, "a").height]);
  const box = at(layout, "b");
  assert.ok(back.every(([x, y]) => x <= box.x || x >= box.x + box.width || y <= box.y || y >= box.y + box.height));
});

test("two boxes that point at each other both get an arrow", () => {
  const layout = layoutDiagram(diagram([["a", "b"], ["b", "a"]]));
  assertTidy(layout);
  assert.deepEqual(layout.edges.map((edge) => edge.returns), [false, true]);
});

test("a long arrow gets its own lane instead of crossing a box", () => {
  const layout = layoutDiagram(diagram([["a", "b"], ["b", "c"], ["a", "c"]]));
  assertTidy(layout);
  const middle = at(layout, "b");
  const lane = Number(layout.edges[2].path.match(/ (-?[\d.]+) [\d.]+C/u)[1]);
  assert.ok(lane < middle.x || lane > middle.x + middle.width, `lane ${lane} runs through b`);
});

test("boxes narrow to fit a phone, but never cut a word", () => {
  const pairs = [["Browser", "DNS"], ["Browser", "Web server"], ["Web server", "Cache"], ["Cache", "Web server"]];
  const named = diagram(pairs, { BrowserDNS: "looks up the address", "BrowserWeb server": "asks for the whole page" });
  const wide = layoutDiagram(named);
  const phone = layoutDiagram(named, 260);
  assertTidy(phone);
  assert.ok(wide.width > 260 && phone.width <= 260, `${wide.width} became ${phone.width}`);
  for (const edge of phone.edges.filter((item) => item.label)) {
    const half = Math.min(150, edge.label.length * 6.4 + 14) / 2;
    assert.ok(edge.labelX - half >= 0 && edge.labelX + half <= 260, edge.label);
  }
  assert.deepEqual(layoutDiagram(named, 900), wide);

  const long = layoutDiagram(diagram([["Start", "Authentication"], ["Start", "Authorisation"], ["Start", "Accounting"]]), 260);
  assert.ok(at(long, "Start").width >= "Authentication".length * 7.5, "a long word keeps its room and the diagram scrolls instead");
  assertTidy(long);
});

test("boxes grow taller for long labels", () => {
  const name = "Checks that the request is allowed before it reaches the page";
  const layout = layoutDiagram(diagram([["Start", name]]));
  assertTidy(layout);
  assert.ok(at(layout, name).height > 58);
  assert.equal(layoutDiagram(diagram([["Start", "End"]])).nodes[0].height, 58);
});

test("moves labels apart when they would share a spot", () => {
  const pairs = [["a", "b"], ["a", "c"], ["a", "d"]];
  const layout = layoutDiagram(diagram(pairs, { ab: "first long label", ac: "second long label", ad: "third long label" }));
  assertTidy(layout);
  const spots = layout.edges.map((edge) => `${Math.round(edge.labelX)},${Math.round(edge.labelY)}`);
  assert.equal(new Set(spots).size, 3);
});

test("lays out the largest allowed diagram and separate groups", () => {
  const ids = Array.from({ length: 12 }, (_, index) => `n${index}`);
  const pairs = ids.slice(1).map((id, index) => [ids[Math.floor(index / 3)], id]);
  assertTidy(layoutDiagram(diagram(pairs)));
  const apart = diagram([["a", "b"], ["c", "d"]]);
  apart.nodes.push({ id: "alone", label: "alone", detail: "" });
  assertTidy(layoutDiagram(apart));
});
