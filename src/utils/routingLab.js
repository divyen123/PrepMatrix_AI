// The link ID names its endpoints. Both directions have the same metric.
export const ROUTERS = ["A", "B", "C", "D"];
export const INITIAL_LINKS = {
  AB: { cost: 2, up: true },
  AC: { cost: 6, up: true },
  BC: { cost: 1, up: true },
  BD: { cost: 5, up: true },
  CD: { cost: 2, up: true },
};

export const linkId = (a, b) => a < b ? a + b : b + a;

// Dijkstra from A to D. Positive weights make the cheapest unsettled
// distance final. On equal costs we keep the first route discovered.
export function routingFrames(links) {
  const distances = { A: 0, B: Infinity, C: Infinity, D: Infinity };
  const previous = {};
  const settled = [];
  const frames = [];
  const add = (title, description, active, from = null, to = null) => frames.push({
    title, description, active, from, to, distances: { ...distances }, settled: [...settled],
  });
  add("Find a route from A to D",
    "Dijkstra’s algorithm minimizes the sum of link costs. Start with zero at A and infinity elsewhere. Try changing a cost or disconnecting a link.", "A");

  while (!settled.includes("D")) {
    let current;
    for (const node of ROUTERS) {
      if (!settled.includes(node) && distances[node] < (distances[current] ?? Infinity)) current = node;
    }
    if (!current) {
      add("D is unreachable", "Every reachable router has been checked. No packet can reach D until you restore a link between the two sides.", "D");
      return frames.map(frame => ({ ...frame, links, path: [], cost: Infinity }));
    }

    settled.push(current);
    const distance = distances[current];
    if (current === "D") break;
    const changes = [];
    for (const neighbor of ROUTERS) {
      if (settled.includes(neighbor)) continue;
      const edge = links[linkId(current, neighbor)];
      if (!edge?.up) continue;
      const candidate = distance + edge.cost;
      if (candidate >= distances[neighbor]) continue;
      changes.push(neighbor + " costs " + distance + " + " + edge.cost + " = " + candidate + ".");
      distances[neighbor] = candidate;
      previous[neighbor] = current;
    }
    add("Check router " + current,
      current + " has the lowest unsettled cost (" + distance + "). Its cost is now final. " +
        (changes.length ? changes.join(" ") : "No remaining route improves through this router."), current);
  }

  const path = ["D"];
  while (path[0] !== "A") path.unshift(previous[path[0]]);
  const terms = path.slice(1).map((node, index) => links[linkId(path[index], node)].cost);
  add("Confirm the shortest route",
    "D’s cost is final. The chosen links add up to " + terms.join(" + ") + " = " + distances.D +
    ". This simulation keeps the first path found when costs tie.", "D");
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const cost = terms[i - 1];
    add("Forward from " + from + " to " + to,
      "Router " + from + " forwards the packet to " + to + ". This link adds " + cost +
      " to the route cost, bringing the total to " + distances[to] + ".", from, from, to);
  }
  add("Packet delivered", "The packet reached D in " + terms.length + " hops at cost " +
    distances.D + ". Change a link to see whether the route changes.", "D", "D", "D");
  return frames.map(frame => ({ ...frame, links, path, cost: distances.D }));
}
