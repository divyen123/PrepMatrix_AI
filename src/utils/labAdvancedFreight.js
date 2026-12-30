export const advancedFreightNames = {
  stack: ["Tidal docks", "Tandem crane", "Storm convoy"],
  queue: ["Crosswinds", "Express belts", "Hub lockdown"],
};

const lanesOf = s => [s.values.slice(0, s.split), s.values.slice(s.split)];
const letter = lane => lane ? "B" : "A";
const switched = (m, delivered) => m.variant === 5 && Math.floor(delivered / 3) % 2 === 1;
const dock = (m, value, delivered) => switched(m, delivered) ? 1 - value % 2 : value % 2;
const canLift = (m, tower) => tower.length >= 2 && (m.variant !== 5 || tower.at(-1) < tower.at(-2));

function transfer(lanes, lane, count) {
  for (let i = 0; i < count; i++) lanes[1 - lane].push(lanes[lane].pop());
}

function rotate(belt, count) {
  belt.push(...belt.splice(0, count));
}

// Incoming cargo is deterministic, so the generator, hints and replay agree
// on which items a delivery exposes. In lockdown a wave always fills A then B.
function unload(m, lanes, arrivals, lane, delivered) {
  if (!arrivals.length) return "";
  if (m.id === "queue" && m.variant === 5) {
    if (delivered % 2) return "";
    const [a, b] = arrivals.splice(0, 2);
    lanes[0].push(a);
    lanes[1].push(b);
    return " Bag " + a + " joined A and " + b + " joined B.";
  }
  const value = arrivals.shift();
  lanes[1 - lane].push(value);
  return " " + value + " arrived on " + letter(1 - lane) + ".";
}

// The intervening crates and, sometimes, the target itself must move to
// expose a crate at the right dock. Transfers leave A + reverse(B) invariant.
function distance(m, tower, lane, value, delivered) {
  return tower.length - 1 - tower.indexOf(value) + Number(lane !== dock(m, value, delivered));
}

function manifest(m, initial, random) {
  const lanes = lanesOf(initial), arrivals = initial.arrivals.slice();
  const goal = [];
  const stack = m.id === "stack";
  const linked = !stack && m.variant === 5;
  let lane;
  while (lanes[0].length || lanes[1].length) {
    // Each lockdown wave serves both belts. This makes the position of the
    // second ticket matter when using double rotations on the first belt.
    const [a, b] = lanes;
    if (linked && goal.length % 2) lane = 1 - lane;
    else if (a.length === b.length || (linked && a.length && b.length)) lane = random(2);
    else lane = Number(b.length > a.length);
    const items = lanes[lane];
    const depth = Math.min(items.length, m.variant === 3 ? 4 : (linked ? 9 : 7) + Number(m.hard));
    // Every third linked wave starts with the second ticket already at the
    // front. Blindly pressing Rotate 2 then makes the second delivery harder.
    const spread = Math.ceil(depth * (linked ? .33 : m.variant === 3 ? .6 : .5));
    const offset = linked && goal.length % 6 === 1 ? 0 : depth - 1 - random(spread);
    if (stack) {
      const value = items.at(-1 - offset);
      transfer(lanes, lane, distance(m, items, lane, value, goal.length));
      lane = dock(m, value, goal.length);
      goal.push(lanes[lane].pop());
    } else {
      rotate(items, offset);
      goal.push(items.shift());
    }
    unload(m, lanes, arrivals, lane, goal.length);
  }
  return goal;
}

export function advancedFreight(m, values, random) {
  const stack = m.id === "stack", paired = m.variant >= 4;
  const reserve = !stack && m.variant === 5 ? 2 * Math.floor(values.length / 8) : Math.floor(values.length / 4);
  const initial = { values: values.slice(0, -reserve), split: Math.ceil((values.length - reserve) / 2),
    arrivals: values.slice(-reserve) };
  const goal = manifest(m, initial, random);
  if (stack) return {
    initial, goal, topic: ["Incoming cargo", "Double transfers", "Shifting docks"][m.variant - 3],
    commands: { transfer: ["lane"], ship: ["lane"], ...(paired ? { liftPair: ["lane"] } : {}) },
    task: "Ship in order. Even crates leave from A, odd from B. Each shipment drops the next arrival on the opposite tower." +
      (paired ? " Lift 2 makes two top transfers in one move." : "") +
      (m.variant === 5 ? " Docks swap every three shipments. Lift 2 requires the smaller tag on top." : ""),
    gesture: "Select a top crate to ship it or transfer cargo to expose the next tag.",
    hint: "Count the crates above your target. Add one transfer if the target must change towers." +
      (paired ? " Combine two transfers whenever you can." : ""),
    lesson: "Every transfer pops one stack and pushes the other. Two successive transfers reverse a pair. New arrivals cover the previous top.",
  };
  return {
    initial, goal, topic: ["Cross-belt arrivals", "Double rotations", "Linked belts"][m.variant - 3],
    commands: { rotateBelt: ["lane"], serve: ["lane"], ...(paired ? { rotatePair: ["lane"] } : {}) },
    task: "Serve in order. Rotate only the belt holding the next ticket. Stop at its front." +
      (m.variant === 5 ? " Serve one bag per belt in each wave, then arrivals join A and B in order. Rotate 2 also turns the other belt once on the first ticket of each wave." :
        " After service, the next arrival joins the opposite belt." + (paired ? " Rotate 2 sends two front bags to the rear in one move." : "")),
    gesture: "Tap a front tag to serve it. Rotate the active belt to bring the next ticket forward.",
    hint: m.variant === 5 ? "Look at both tickets. A double rotation can push the next ticket past the front of the other belt." :
      "Count the bags ahead of the ticket. Each rotation takes one from the front and puts it at the rear.",
    lesson: "Rotation preserves the circular order of each belt. " + (m.variant === 5 ?
      "A shortcut on one queue can cost extra moves on the other. Compare both tickets before committing." :
      "An arrival joins behind every bag already on its destination belt."),
  };
}

// Both belts finish a wave just past their served tickets regardless of
// rotation choices. Minimize each wave exactly by trying each possible count
// of linked doubles on its first ticket, including zero.
function linkedDouble(m, state, other, gap) {
  const next = other.indexOf(m.goal[state.output.length + 1]);
  if (next < 0) return true;
  const singles = gap + Math.ceil(next / 2);
  for (let pairs = 1; pairs <= Math.floor(gap / 2); pairs++) {
    const remaining = (next + other.length - pairs % other.length) % other.length;
    if (gap - pairs + Math.ceil(remaining / 2) < singles) return true;
  }
  return false;
}

export function nextAdvancedFreightMove(m, state) {
  const target = m.goal[state.output.length];
  if (target == null) return null;
  const lanes = lanesOf(state);
  const lane = Number(lanes[1].includes(target));
  const items = lanes[lane];
  if (m.id === "stack") {
    const steps = distance(m, items, lane, target, state.output.length);
    if (!steps) return ["ship", lane];
    return [steps >= 2 && m.commands.liftPair && canLift(m, items) ? "liftPair" : "transfer", lane];
  }
  const gap = items.indexOf(target);
  if (!gap) return ["serve", lane];
  const linked = m.variant === 5 && state.output.length % 2 === 0;
  return [gap >= 2 && m.commands.rotatePair && (!linked || linkedDouble(m, state, lanes[1 - lane], gap))
    ? "rotatePair" : "rotateBelt", lane];
}

export function advancedFreightMove(m, state, command, lane) {
  if (lane !== 0 && lane !== 1) return { error: "Choose lane 0 (A) or 1 (B)." };
  const stack = m.id === "stack";
  const lanes = lanesOf(state), items = lanes[lane];
  const target = m.goal[state.output.length];
  if (!items.length) return { error: "That lane is empty. Try the other lane." };
  const value = items.at(stack ? -1 : 0);
  let { output, arrivals } = state;
  let message;
  if (command === "ship" || command === "serve") {
    if (value !== target) return { error: "That sends " + value + ". The next tag is " + target + "." };
    if (stack && lane !== dock(m, target, output.length)) {
      return { error: "This shipment must leave from tower " + letter(1 - lane) + ". Transfer the top crate." };
    }
    if (stack) items.pop();
    else items.shift();
    output = [...output, value];
    arrivals = arrivals.slice();
    message = "Dispatched " + value + "." + unload(m, lanes, arrivals, lane, output.length);
    if (stack && m.variant === 5 && output.length % 3 === 0 && output.length < m.size) message += " Docks switched.";
  } else if (stack) {
    const pair = command === "liftPair";
    if (pair && items.length < 2) return { error: "Lift 2 needs two crates." };
    if (pair && !canLift(m, items)) return { error: "The smaller tag must be on top. Transfer one crate instead." };
    const tags = pair ? value + " and " + items.at(-2) : value;
    transfer(lanes, lane, pair ? 2 : 1);
    message = "Transferred " + tags + " to " + letter(1 - lane) + ".";
  } else {
    const count = command === "rotatePair" ? 2 : 1;
    const gap = items.indexOf(target);
    if (gap < 0) return { error: "Only belt " + letter(1 - lane) + " holds the next tag, " + target + "." };
    if (!gap) return { error: "The next ticket is at the front. Serve " + letter(lane) + "." };
    if (count > gap) return { error: "That would skip " + target + ". Rotate one bag instead." };
    rotate(items, count);
    message = "Moved " + count + (count === 1 ? " bag" : " bags") + " to the rear of " + letter(lane) + ".";
    if (count === 2 && m.variant === 5 && output.length % 2 === 0) {
      rotate(lanes[1 - lane], 1);
      message += " Linked belt " + letter(1 - lane) + " turned once.";
    }
  }
  const values = lanes.flat();
  return { state: { ...state, values, ids: values.map(String), split: lanes[0].length, arrivals, output }, message };
}

export function freightStatus(m, state) {
  const delivered = state.output.length;
  if (delivered >= m.goal.length) return "";
  if (m.id === "stack") {
    const even = switched(m, delivered) ? "B" : "A";
    const odd = even === "A" ? "B" : "A";
    return "Even → " + even + " · Odd → " + odd + (m.variant === 5 ? " · Switch in " + (3 - delivered % 3) : "");
  }
  if (m.variant === 5) return "Wave " + (1 + Math.floor(delivered / 2)) + (delivered % 2 ? " · Independent" : " · Linked doubles");
  return "Arrivals → opposite belt";
}

export function freightCue(m, state, after, [command, lane]) {
  const stack = m.id === "stack";
  const name = letter(lane);
  const target = m.goal[state.output.length];
  const items = lanesOf(state)[lane];
  const value = items.at(stack ? -1 : 0);
  const next = lanesOf(after)[lane].at(stack ? -1 : 0);
  const gesture = {
    ship: "Ship " + value + " from tower " + name + ".",
    serve: "Serve " + value + " from belt " + name + ".",
    transfer: "Transfer " + value + " to " + letter(1 - lane) + ".",
    liftPair: "Lift 2 from tower " + name + ".",
    rotateBelt: "Rotate belt " + name + " once.",
    rotatePair: "Rotate 2 on belt " + name + ".",
  }[command];
  let why;
  if (command === "ship" || command === "serve") why = "The next tag is ready in the correct lane.";
  else if (stack) {
    const count = distance(m, items, lane, target, state.output.length);
    why = target + " must leave from " + letter(dock(m, target, state.output.length)) + ". " +
      count + (count === 1 ? " transfer remains." : " transfers remain.");
    if (count >= 2 && m.variant === 5 && command === "transfer") why += " The top tag is too heavy for a pair.";
  } else if (m.variant === 5 && state.output.length % 2 === 0 && items.indexOf(target) >= 2) {
    why = command === "rotatePair" ? "Turning both belts now saves moves across this wave." :
      "A double turn would also move the second ticket. A single turn keeps the other belt in place.";
  } else why = items.indexOf(target) + " ahead of " + target + ". Stop when it reaches the front.";
  return { command, lane, focus: "item:" + state.values.indexOf(value), gesture, why,
    question: "What will be at the " + (stack ? "top" : "front") + " of " + name + " next?",
    answer: String(next ?? "Empty"), other: String(value) };
}
