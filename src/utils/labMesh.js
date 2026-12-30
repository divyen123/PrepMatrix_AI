import { linkId, routingFrames } from "./routingLab.js";

// Both the diagram and the 3D scene use these positions. Joining neighboring
// columns as triangles keeps each cost label on a single, unambiguous edge.
export function buildMesh(count, random, outages = 0) {
  const nodes = Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i));
  const groups = [[nodes[0]]];
  const middle = count - 2;
  const columns = Math.ceil(middle / (count > 17 ? 4 : 3));
  for (let i = 0; i < columns; i++) {
    groups.push(nodes.slice(1 + Math.round(i * middle / columns), 1 + Math.round((i + 1) * middle / columns)));
  }
  groups.push([nodes.at(-1)]);
  const layout = {}, links = {}, redundant = [];
  function join(a, b, optional) {
    const id = linkId(a, b);
    links[id] = { up: true, cost: 1 + random(9) };
    if (optional) redundant.push(id);
  }
  groups.forEach((column, x) => {
    column.forEach((node, y) => {
      layout[node] = [x, y - (column.length - 1) / 2];
      if (y) join(column[y - 1], node, false);
    });
    if (!x) return;
    const prev = groups[x - 1];
    let a = 0, b = 0;
    join(prev[a], column[b], false);
    while (a < prev.length - 1 || b < column.length - 1) {
      const left = (a + 1) * column.length, right = (b + 1) * prev.length;
      if (left < right || (left === right && random(2))) a++;
      else b++;
      join(prev[a], column[b], true);
    }
  });
  // Vertical edges and one crossing per column form a protected spanning tree.
  for (let i = 0; i < outages && redundant.length; i++) {
    const [id] = redundant.splice(random(redundant.length), 1);
    links[id].up = false;
  }
  return { nodes, layout, links, groups };
}

// Once a checkpoint has been scanned it is legal to retrace a cable. Within
// each leg, discard previously visited routers and reserve the destination
// until all scans are done. Recompute from the actual prefix to allow ties.
export function routeFrom(state, stops, phases) {
  const { nodes, links, path, leg, legStart } = state;
  const route = [path.at(-1)];
  let cost = 0;
  for (let i = leg; i < stops.length; i++) {
    const blocked = new Set(i === leg ? path.slice(legStart, -1) : []);
    if (i < stops.length - 1) blocked.add(stops.at(-1));
    const allowed = nodes.filter(id => !blocked.has(id));
    if (!allowed.includes(stops[i])) return null;
    const trip = routingFrames(phases?.[i] ?? links, allowed, route.at(-1), stops[i]).at(-1);
    if (!trip.path.length) return null;
    route.push(...trip.path.slice(1));
    cost += trip.cost;
  }
  return { route, cost };
}
