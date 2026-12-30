export const advancedArrayNames = {
  linked: ["Single track", "Switchyard", "Two breaks"],
  sorting: ["Single lift", "Moving pallet", "Folded conveyor"],
  search: ["Audit window", "Nearest departures", "Rush hour"],
};

const ascending = (a, b) => a - b;

export function advancedArray(m, values, shuffle, random) {
  if (m.id === "linked") return railway(m, values, shuffle);
  if (m.id === "sorting") return conveyor(m, values, shuffle, random);
  return timetable(m, values.length, random);
}

function railway(m, values, shuffle) {
  const n = values.length;
  const circular = m.variant !== 3;
  const goal = values.slice().sort(ascending);
  // Express service skips alternate stations. The switchyard starts with a
  // few correct links. On the final shift every local loop runs backwards.
  const tracks = goal.map((_, i) => (i + 2) % n);
  if (m.variant === 4) {
    const route = goal.map((_, i) => n - 1 - i);
    for (let i = 0; i + 3 < n; i += 4) [route[i], route[i + 1]] = [route[i + 1], route[i]];
    route.forEach((i, k) => { tracks[i] = route[(k + 1) % n]; });
  } else if (m.variant === 5) {
    // Groups of three to five keep every loop distinct and avoid self-links.
    for (let start = 0; start < n;) {
      const end = n - start >= 6 ? start + 3 : n;
      tracks[start] = end - 1;
      for (let i = start + 1; i < end; i++) tracks[i] = i - 1;
      start = end;
    }
  }
  const memory = [0, ...shuffle(goal.slice(1).map((_, i) => i + 1))];
  const initial = {
    values: memory.map(i => goal[i]),
    next: memory.map(i => memory.indexOf(tracks[i])),
  };
  return {
    initial, goal, circular,
    topic: ["Exclusive arrivals", "Disconnect before linking", "Two open links maximum"][m.variant - 3],
    task: [
      "Replace express service with one ascending line ending at null. Each station accepts only one incoming link. Free occupied destinations before linking to them.",
      "Rebuild the shuttle as an ascending ring. Each station accepts only one incoming link. Set an old link to null before connecting its replacement. Return to the head.",
      "Join the local loops into one ascending ring. Free both ends before reconnecting. Only two stations can point to null at once. Close the ring at the head.",
    ][m.variant - 3],
    gesture: "Select the source, then its next stop or Set null. Each destination takes one link.",
    hint: m.variant === 3
      ? "Set the last station to null. Find the destination this released and link its intended predecessor to it."
      : "Disconnect a wrong link. If the next station is occupied, disconnect the link into it. Then attach the first station.",
    lesson: "Changing one next pointer releases its old destination. Tracking those free destinations lets you rewire a route without assigning two predecessors to a station.",
  };
}

function nextConnection(m, s) {
  const { values, next } = s;
  const wanted = values.map(v => {
    const successor = m.goal[m.goal.indexOf(v) + 1];
    return successor == null ? (m.circular ? 0 : null) : values.indexOf(successor);
  });
  const connect = (i, j) => ["connect", values[i], values[j] ?? null];
  const direct = next.findIndex((j, i) => j !== wanted[i] && (m.variant === 3 || j == null) &&
    (wanted[i] == null || !next.includes(wanted[i])));
  if (direct >= 0) return connect(direct, wanted[direct]);
  const open = next.indexOf(null);
  if (open < 0 || m.variant === 3) return connect(next.findIndex((j, i) => j !== wanted[i]), null);
  if (m.variant === 5 && next.lastIndexOf(null) !== open) {
    // An off-route pair of cuts may free neither required destination.
    // Temporarily reconnect one end to release a repair slot.
    return connect(open, values.findIndex((_, j) => j !== open && !next.includes(j)));
  }
  return connect(next.indexOf(wanted[open]), null);
}

// The conveyor runs up even indices and back down odd indices. Its only
// crossover is at the far end. Each swap fixes at most one track inversion.
function foldedTrack(n) {
  const slots = Array.from({ length: n }, (_, i) => i);
  return slots.filter(i => i % 2 === 0).concat(slots.filter(i => i % 2).reverse());
}

function conveyor(m, values, shuffle, random) {
  const n = values.length;
  const goal = values.slice().sort(ascending);
  const initial = goal.slice();
  const slots = shuffle(goal.slice(1).map((_, i) => i + 1));
  if (m.variant === 3) {
    // Start with one complete cycle containing the lift.
    const cycle = [0, ...slots];
    cycle.forEach((i, k) => { initial[i] = goal[cycle[(k + 1) % n]]; });
  } else if (m.variant === 4) {
    // Begin with the buffer in place and several disconnected cycles.
    for (let i = 0; i < slots.length; i += 2) {
      const a = slots[i], b = slots[i + 1] ?? slots[i - 1];
      [initial[a], initial[b]] = [initial[b], initial[a]];
    }
  } else {
    const track = foldedTrack(n);
    const cargo = track.map(i => goal[i]);
    for (let i = 1; i < n; i++) {
      const distance = Math.min(i, 2 + random(m.hard ? 4 : 2));
      cargo.splice(i - distance, 0, ...cargo.splice(i, 1));
    }
    track.forEach((slot, i) => { initial[slot] = cargo[i]; });
  }
  return {
    initial: { values: initial }, goal, adjacent: false,
    topic: ["Fixed lift", "Moving buffer", "Two lanes · one crossover"][m.variant - 3],
    task: [
      "Sort the shipment from lightest to heaviest. The only lift is at index 0. Every swap must include that position.",
      "Sort from lightest to heaviest. Only the lightest pallet, tag " + goal[0] + ", can trade places with another. The pallet moves with each swap and must finish back at index 0.",
      "Sort from lightest to heaviest. The folded belt joins even and odd lanes at the far end. Swap indices exactly two apart, or cross between the final two slots.",
    ][m.variant - 3],
    gesture: [
      "Select index 0 and another bar to swap.",
      "Swap the lightest pallet (" + goal[0] + ") with any other bar.",
      "Swap two slots apart, or cross at [" + (n - 2) + "] ↔ [" + (n - 1) + "].",
    ][m.variant - 3],
    hint: [
      "Find where the bar at index 0 belongs. Swap it directly into that slot.",
      "If the lightest pallet is home, trade with a misplaced bar. Otherwise move the correct bar into the pallet’s current slot.",
      "Read even indices upward, then odd indices downward. Follow that order in both rows. Swap adjacent tags whose order on this track is reversed.",
    ][m.variant - 3],
    lesson: m.variant === 5
      ? "A folded conveyor is still one path. Ordering the positions along it turns the puzzle into adjacent swaps, with one move for each inversion."
      : "A single buffer can resolve a permutation cycle one slot at a time. Entering a separate cycle costs an extra swap to bring the buffer in.",
  };
}

export function advancedMove(m, s) {
  if (m.id === "linked") return nextConnection(m, s);
  const { values } = s;
  const mismatch = values.findIndex((v, i) => v !== m.goal[i]);
  if (m.variant === 3) {
    const target = m.goal.indexOf(values[0]);
    return ["swap", 0, target || mismatch];
  }
  if (m.variant === 4) {
    const pallet = values.indexOf(m.goal[0]);
    return ["swap", pallet, pallet === 0 ? mismatch : values.indexOf(m.goal[pallet])];
  }
  const track = foldedTrack(values.length);
  const ranks = track.map(i => track.indexOf(m.goal.indexOf(values[i])));
  const k = ranks.findIndex((rank, i) => rank > ranks[i + 1]);
  return ["swap", track[k], track[k + 1]];
}

export function arrayMoveError(m, s, a, b) {
  const { values, next } = s;
  if (m.id === "linked") {
    if (b == null) {
      if (m.variant === 5 && next.filter(j => j == null).length >= 2) {
        return "Two links are already open. Reconnect one before cutting another.";
      }
    } else {
      const occupant = next.indexOf(values.indexOf(b));
      if (occupant >= 0) return b + " already has an incoming link from " + values[occupant] + ". Set that link to null first.";
      if (m.variant >= 4 && next[values.indexOf(a)] != null) return "Set the link from " + a + " to null before replacing it.";
    }
  } else if (m.variant === 3 && a !== 0 && b !== 0) {
    return "The lift can only swap a bar with index 0.";
  } else if (m.variant === 4 && values[a] !== m.goal[0] && values[b] !== m.goal[0]) {
    return "One of those bars must be the lightest pallet, " + m.goal[0] + ".";
  } else if (m.variant === 5 && Math.abs(a - b) !== 2 && Math.min(a, b) !== values.length - 2) {
    return "Choose indices two slots apart, or cross between the final two slots.";
  }
  return null;
}

function timetable(m, n, random) {
  let key = 10;
  const values = Array.from({ length: n }, (_, i) => {
    if (i % 3 === 0) key += 2 + random(3);
    return key;
  });
  const third = Math.floor(n / 3);
  const a = values[random(third)], b = values[third + random(third)], c = values[n - 1 - random(third)];
  const queries = [
    ["first =", "last =", "last =", "first ="],
    ["first ≥", "last ≤", "first ≥", "last ≤", "first ≥"],
    ["first >", "last <", "first ≥", "last ≤", "first >", "last <"],
  ][m.variant - 3];
  const goal = [
    [a, a, c, b + 1],
    [b, b, a + 1, c - 1, values.at(-1) + 1],
    [b, b, b, b, a + 1, values[0]],
  ][m.variant - 3];
  return {
    initial: { values, low: 0, high: n - 1, probe: null, candidate: null, results: [] },
    goal, queries, commands: { probe: ["index"], left: [], right: [] },
    topic: ["Mixed boundaries", "Floor and ceiling", "Strict and inclusive bounds"][m.variant - 3],
    task: [
      "Audit the boarding log. Each request needs the first or last exact timestamp. Some times may be missing.",
      "Find the first departure at or after each ≥ time, or the last departure at or before each ≤ time. Some requests have no route.",
      "Handle six requests. Strict > and < exclude the stated time. Inclusive ≥ and ≤ allow it. Check the sign before each decision.",
    ][m.variant - 3] + " Probe the lower midpoint. Matches save automatically as you continue left for first or right for last.",
    gesture: "Check the active request, probe the lower midpoint and choose a side.",
    hint: "Compare the midpoint to the requested time. If it qualifies, continue toward the requested boundary. Otherwise discard the side that cannot qualify.",
    lesson: "The earliest and latest qualifying records come from opposite boundaries. A strict comparison skips all copies of the exact time.",
  };
}

function comparison(m, s) {
  const i = s.results.length;
  const target = m.goal[i], value = s.values[s.probe];
  const [side, op] = m.queries[i].split(" ");
  const qualifies = { "=": value === target, "≥": value >= target, "≤": value <= target,
    ">": value > target, "<": value < target }[op];
  const left = op === "=" && !qualifies ? value > target : (side === "first") === qualifies;
  return { qualifies, command: left ? "left" : "right", label: m.queries[i] + " " + target };
}

export function queryDecision(m, s) {
  return comparison(m, s).command;
}

export function queryMove(m, s, command, index) {
  const label = i => m.queries[i] + " " + m.goal[i];
  if (s.probe == null) {
    if (command !== "probe" || index !== Math.floor((s.low + s.high) / 2)) {
      return { error: "Probe the lower midpoint between " + s.low + " and " + s.high + "." };
    }
    return { state: { ...s, probe: index, output: [...s.output, s.values[index]] },
      message: "Index " + index + " holds " + s.values[index] + ". Find " + label(s.results.length) + "." };
  }
  const result = comparison(m, s);
  if (command !== result.command) return { error: "Check the sign in “" + result.label + "”. Which side could still improve the answer?" };
  const state = { ...s, probe: null };
  if (result.qualifies) state.candidate = s.probe;
  if (command === "left") state.high = s.probe - 1;
  else state.low = s.probe + 1;
  if (state.low <= state.high) {
    return { state, message: (result.qualifies ? "Saved index " + s.probe + ". " : "") + "Search indices " + state.low + " to " + state.high + "." };
  }
  state.results = [...s.results, state.candidate];
  let message = result.label + (state.candidate == null ? " has no match." : " is at index " + state.candidate + ".");
  if (state.results.length < m.goal.length) {
    Object.assign(state, { low: 0, high: s.values.length - 1, candidate: null });
    message += " Next request → " + label(state.results.length) + ".";
  }
  return { state, message };
}

export function arrayReason(m, s, [command, a, b]) {
  if (command === "connect") {
    if (b == null) return "Cut this link to release station " + s.values[s.next[s.values.indexOf(a)]] + " for a new arrival.";
    return m.goal[(m.goal.indexOf(a) + 1) % m.goal.length] === b
      ? b + " is free and follows " + a + " on the target route."
      : "Reconnect these two free ends temporarily so there is room for the next cut.";
  }
  if (command === "swap") {
    if (m.variant === 5) return "These slots touch along the folded belt. Their tags are reversed in track order.";
    const slot = m.variant === 3 ? b : a;
    return s.values[slot === a ? b : a] === m.goal[slot]
      ? "Use the " + (m.variant === 3 ? "lift" : "moving pallet") + " to put " + m.goal[slot] + " into its final slot at index " + slot + "."
      : "The buffer is home. Trade with a misplaced bar to start a new cycle.";
  }
  const result = comparison(m, s);
  return result.qualifies ? "This value qualifies for “" + result.label + "”. Save it and search " + command + " for a better match."
    : "This value misses “" + result.label + "”. Only the " + command + " half could contain a match.";
}
