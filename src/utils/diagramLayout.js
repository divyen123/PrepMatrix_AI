// Places a small diagram in rows, so arrows read downwards and do not run
// through boxes. An arrow that closes a loop runs back up in a lane of its own.

const BOX = { narrowest: 84, width: 148, height: 58, padding: 22, letter: 7.5, line: 15.5 };
const GAP = { x: 24, y: 70 };
const LANE = 20;
const LABEL = { height: 19, widest: 150 };

function countLines(label, width) {
  let lines = 1;
  let used = 0;
  for (const word of label.split(/\s+/u)) {
    const needed = word.length * BOX.letter;
    if (used && used + BOX.letter + needed > width - BOX.padding) {
      lines += 1;
      used = needed;
    } else used += (used ? BOX.letter : 0) + needed;
  }
  return lines;
}

/** One size for every box: narrow enough to fit the page where possible, never so narrow that a word is cut. */
function sizeBoxes(nodes, rows, room) {
  const fits = rows.map((row) => {
    const boxes = row.filter((slot) => slot.isBox).length;
    return (room - (row.length - boxes) * LANE - (row.length - 1) * GAP.x) / boxes;
  });
  const longestWord = Math.max(...nodes.flatMap((node) => node.label.split(/\s+/u).map((word) => word.length)));
  const narrowest = Math.min(BOX.width, Math.max(BOX.narrowest, longestWord * BOX.letter + BOX.padding));
  const width = Math.floor(Math.max(narrowest, Math.min(BOX.width, ...fits)));
  const lines = Math.max(...nodes.map((node) => countLines(node.label, width)));
  return { width, height: Math.max(BOX.height, Math.ceil(lines * BOX.line + 14)) };
}

function findReturnEdges(nodes, edges) {
  const returning = new Set();
  const state = new Map();
  const visit = (id) => {
    state.set(id, "open");
    edges.forEach((edge, index) => {
      if (edge.from !== id) return;
      if (state.get(edge.to) === "open") returning.add(index);
      else if (!state.has(edge.to)) visit(edge.to);
    });
    state.set(id, "done");
  };
  const targets = new Set(edges.map((edge) => edge.to));
  [...nodes.filter((node) => !targets.has(node.id)), ...nodes].forEach((node) => {
    if (!state.has(node.id)) visit(node.id);
  });
  return returning;
}

function assignRows(nodes, edges, returning) {
  const rows = new Map(nodes.map((node) => [node.id, 0]));
  for (let pass = 0; pass < nodes.length; pass += 1) {
    edges.forEach((edge, index) => {
      if (!returning.has(index)) rows.set(edge.to, Math.max(rows.get(edge.to), rows.get(edge.from) + 1));
    });
  }
  return rows;
}

/** `room` is the width of the page the diagram is drawn on. */
export function layoutDiagram({ nodes, edges }, room = Infinity) {
  const returning = findReturnEdges(nodes, edges);
  const rowOf = assignRows(nodes, edges, returning);
  const rows = Array.from({ length: Math.max(...rowOf.values()) + 1 }, () => []);
  nodes.forEach((node) => rows[rowOf.get(node.id)].push({ key: node.id, isBox: true }));

  // A long arrow keeps a narrow lane free in every row it passes. Routes are listed from the top down.
  const links = [];
  const routes = edges.map((edge, index) => {
    const [top, bottom] = returning.has(index) ? [edge.to, edge.from] : [edge.from, edge.to];
    const route = [top];
    for (let row = rowOf.get(top) + 1; row < rowOf.get(bottom); row += 1) {
      const key = JSON.stringify([index, row]);
      rows[row].push({ key, width: LANE });
      route.push(key);
    }
    route.push(bottom);
    route.slice(1).forEach((key, step) => links.push([route[step], key]));
    return route;
  });

  // Order each row by the average place of what it connects to, to untangle crossings.
  const place = new Map();
  const remember = (row) => row.forEach((slot, index) => place.set(slot.key, (index + 0.5) / row.length));
  rows.forEach(remember);
  for (let sweep = 0; sweep < 6; sweep += 1) {
    const down = sweep % 2 === 0;
    const order = down ? rows.slice(1) : rows.slice(0, -1).reverse();
    for (const row of order) {
      const pull = new Map(row.map((slot) => {
        const near = links.flatMap(([from, to]) => {
          if (down) return to === slot.key ? [place.get(from)] : [];
          return from === slot.key ? [place.get(to)] : [];
        });
        return [slot.key, near.length ? near.reduce((sum, value) => sum + value, 0) / near.length : place.get(slot.key)];
      }));
      row.sort((a, b) => pull.get(a.key) - pull.get(b.key));
      remember(row);
    }
  }

  const box = sizeBoxes(nodes, rows, room);
  rows.flat().filter((slot) => slot.isBox).forEach((slot) => { slot.width = box.width; });
  const rowWidth = (row) => row.reduce((sum, slot) => sum + slot.width, 0) + GAP.x * (row.length - 1);
  const inner = Math.max(...rows.map(rowWidth));
  const centre = new Map();
  rows.forEach((row, index) => {
    let x = (inner - rowWidth(row)) / 2;
    row.forEach((slot) => {
      centre.set(slot.key, { x: x + slot.width / 2, top: index * (box.height + GAP.y) });
      x += slot.width + GAP.x;
    });
  });

  const placedLabels = [];
  const placeLabel = (text, x, y) => {
    const width = Math.min(LABEL.widest, text.length * 6.4 + 14);
    const right = Math.max(inner, Math.min(room, x + width / 2));
    const spot = { x: Math.max(width / 2, Math.min(x, right - width / 2)), y, width };
    const clashes = () => placedLabels.some((other) => (
      Math.abs(other.x - spot.x) < (other.width + width) / 2 && Math.abs(other.y - spot.y) < LABEL.height
    ));
    for (let attempt = 1; text && clashes() && attempt < 5; attempt += 1) {
      spot.y = y + LABEL.height * Math.ceil(attempt / 2) * (attempt % 2 ? -1 : 1);
    }
    if (text) placedLabels.push(spot);
    return spot;
  };

  // Arrows going back up leave and arrive right of centre, clear of the ones coming down.
  const returnOffset = box.width * 0.31;
  const drawn = edges.map((edge, index) => {
    const returns = returning.has(index);
    const last = routes[index].length - 1;
    const points = routes[index].map((key, step) => {
      const { x, top } = centre.get(key);
      const atBox = step === 0 || step === last;
      return {
        x: x + (returns && atBox ? returnOffset : 0),
        y: step === 0 ? top + box.height : step === last ? top : top + box.height / 2,
      };
    });
    if (returns) points.reverse();
    const path = points.slice(1).reduce((line, point, step) => {
      const middle = (points[step].y + point.y) / 2;
      return `${line}C${points[step].x} ${middle} ${point.x} ${middle} ${point.x} ${point.y}`;
    }, `M${points[0].x} ${points[0].y}`);
    // A little past half way, where arrows that share a start have spread apart.
    const [start, next] = points;
    const label = placeLabel(edge.label, start.x + (next.x - start.x) * 0.65, start.y + (next.y - start.y) * 0.56);
    return { ...edge, returns, path, labelX: label.x, labelY: label.y };
  });

  const reach = [
    ...placedLabels.map((label) => label.x + label.width / 2),
    ...rows.flat().map((slot) => centre.get(slot.key).x + slot.width / 2),
  ];
  return {
    width: Math.ceil(Math.max(...reach)),
    height: rows.length * box.height + (rows.length - 1) * GAP.y,
    nodes: nodes.map((node) => ({
      ...node, ...box, x: centre.get(node.id).x - box.width / 2, y: centre.get(node.id).top,
    })),
    edges: drawn,
  };
}
