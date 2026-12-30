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

// Dijkstra with positive weights makes the cheapest unsettled
// distance final. On equal costs we keep the first route discovered.
export function routingFrames(links, routers = ROUTERS, source = routers[0], destination = routers.at(-1)) {
  const distances = Object.fromEntries(routers.map(id => [id, id === source ? 0 : Infinity]));
  const previous = {};
  const settled = [];
  const frames = [];
  const add = (title, description, active, from = null, to = null) => frames.push({
    title, description, active, from, to, distances: { ...distances }, settled: [...settled],
  });
  add("Find a route from " + source + " to " + destination,
    "Dijkstra’s algorithm minimizes the sum of link costs. Start with zero at " + source + " and infinity elsewhere. Try changing a cost or disconnecting a link.", source);

  while (!settled.includes(destination)) {
    let current;
    for (const node of routers) {
      if (!settled.includes(node) && distances[node] < (distances[current] ?? Infinity)) current = node;
    }
    if (!current) {
      add(destination + " is unreachable", "Every reachable router has been checked. No packet can reach " + destination + " until you restore a link between the two sides.", destination);
      return frames.map(frame => ({ ...frame, links, path: [], cost: Infinity }));
    }

    settled.push(current);
    const distance = distances[current];
    if (current === destination) break;
    const changes = [];
    for (const neighbor of routers) {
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

  const path = [destination];
  while (path[0] !== source) path.unshift(previous[path[0]]);
  const terms = path.slice(1).map((node, index) => links[linkId(path[index], node)].cost);
  add("Confirm the shortest route",
    destination + "’s cost is final. The chosen links add up to " + terms.join(" + ") + " = " + distances[destination] +
    ". This simulation keeps the first path found when costs tie.", destination);
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const cost = terms[i - 1];
    add("Forward from " + from + " to " + to,
      "Router " + from + " forwards the packet to " + to + ". This link adds " + cost +
      " to the route cost, bringing the total to " + distances[to] + ".", from, from, to);
  }
  add("Packet delivered", "The packet reached " + destination + " in " + terms.length + " hops at cost " +
    distances[destination] + ". Change a link to see whether the route changes.", destination, destination, destination);
  return frames.map(frame => ({ ...frame, links, path, cost: distances[destination] }));
}
