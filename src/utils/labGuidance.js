import { applyMove, solved, suggestedMove, traversal } from "./labMissions.js";
import { laneItems, searchDecision } from "./labAssignments.js";
import { freightCue } from "./labAdvancedFreight.js";
import { arrayReason } from "./labAdvancedArrays.js";
import { cpuReason } from "./labAdvancedSystems.js";

// A guided turn and its prediction come from the same transition the learner
// will actually perform. Never advance the board in response to a prediction.
export function guidedTurn(m, state, selected = null) {
  if (solved(m, state)) return null;
  const move = suggestedMove(m, state);
  if (!move) return null;
  const { state: after } = applyMove(m, state, move);
  if (!after) return null;
  if (m.variant >= 3 && state.split != null) return freightCue(m, state, after, move);
  const { values, arrivals, output } = state;
  const target = m.goal[m.id === "search" ? state.results?.length ?? 0 : output.length];
  const [command, a, b] = move;
  const item = i => "item:" + i;
  const prediction = (question, answer, other) => ({ question, answer: String(answer), other: String(other) });
  const cue = (focus, gesture, why, quiz) => ({ command, focus, gesture, why, ...quiz });
  switch (command) {
    case "ship":
    case "serve":
    case "divert":
    case "rotateBelt":
    case "transfer": {
      const lane = a ?? 0;
      const crane = m.id === "stack";
      const position = crane ? -1 : 0;
      const value = laneItems(state, lane).at(position);
      const next = laneItems(after, lane).at(position) ?? "Empty";
      const name = lane ? "B" : "A";
      const gesture = {
        transfer: "Transfer " + value + " from " + name + " to " + (lane ? "A." : "B."),
        ship: "Ship " + value + " from tower " + name + ".",
        divert: "Divert " + value + " to standby B.",
        serve: "Serve " + value + " from " + name + ".",
        rotateBelt: "Rotate belt " + name + ".",
      }[command];
      return { ...cue(item(values.indexOf(value)), gesture,
        value === target ? command === "transfer" ? "The next shipment must leave from the other tower." :
          "This tag matches the next request and is ready to leave." :
          "The next request is " + target + ". Moving " + value + " brings it closer to the " + (crane ? "top." : "front."),
        prediction("What will be at the " + (crane ? "top" : "front") + " of " + name + " next?", next, value)), lane };
    }
    case "dispatch": {
      const job = m.jobs[a];
      return cue(item(values.indexOf(a)), "Dispatch J" + a + ".",
        m.variant >= 3 ? cpuReason(m.variant, job, state.clock) :
          "J" + a + " has arrived and wins under the current rule. It needs " + job.burst + " ms of CPU time.",
        prediction("When will this burst finish?", state.clock + job.burst + " ms", state.clock + job.burst + 1 + " ms"));
    }
    case "left":
    case "right":
    case "match": {
      const found = values[state.probe] === target;
      return cue(item(state.probe), command === "match" ? "Confirm the match." : "Keep the " + command + " half.",
        m.queries ? arrayReason(m, state, move) :
          found ? (m.variant ? "Save this candidate and look for another occurrence on the requested side." : "The probed value equals the requested key.") :
          "Sorted order rules out the other half of the range.",
        prediction("Does this end the current request?", after.results.length > state.results.length ? "Yes" : "No",
          after.results.length > state.results.length ? "No" : "Yes"));
    }
    case "pop":
      return cue(item(values.length - 1), "Pop " + target + " from the top.",
        "The top crate matches the next delivery." + (arrivals.length ? " Pushing now would cover it." : ""),
        prediction("What will be on top after Pop?", after.values.at(-1) ?? "Empty", target));
    case "push":
      return cue("slot:" + values.length, "Push " + arrivals[0] + " onto the stack.",
        "Crate " + target + " is still in the incoming line. Load arrivals in order until it reaches the top.",
        prediction("What will be on top after Push?", arrivals[0], values.at(-1) ?? "Empty"));
    case "take":
      return cue(item(0), "Deliver bag " + target + " from the front.",
        "The first bag matches the ticket. Delivering it moves every waiting bag one place closer.",
        prediction("Which bag will be at the front next?", after.values[0] ?? "Empty", target));
    case "rotate":
      return cue(item(0), "Rotate bag " + values[0] + " to the rear.",
        "Only the front bag can leave. Rotation moves " + target + " one place closer to the front.",
        prediction("Which bag will be at the rear after rotating?", after.values.at(-1), values.at(-1)));
    case "run": {
      const wait = after.values.length * a;
      return cue(item(values.indexOf(a)), "Run the " + a + " ms job.",
        after.values.length ? "The shortest job minimizes waiting time for the jobs still in line." : "This is the last job. No other job has to wait for it.",
        prediction("How much extra waiting time across all other jobs?", wait + " ms", wait + a + " ms"));
    }
    case "probe": {
      const value = values[a];
      const direction = state.results && searchDecision(m, { ...state, probe: a });
      const answer = direction ? { match: "Found it", left: "Go left", right: "Go right" }[direction] :
        value === target ? "Found it" : value < target ? "Go right" : "Go left";
      return cue(item(a), "Probe " + value + " at index " + a + ".",
        "The midpoint of indices " + state.low + " to " + state.high + " is " + a + " after rounding down.",
        prediction((m.queries ? "Find " + m.queries[state.results.length] + " " : "Compare with ") + target +
          ". What happens next?", answer, answer === "Go left" ? "Go right" : "Go left"));
    }
    case "hop":
      return cue(a, "Select router " + a + ".",
        "This link costs " + (after.cost - state.cost) + ". The route can still reach " + m.destination + " within the budget of " + m.limit + ".",
        prediction("How much budget will remain after this hop?", m.limit - after.cost, m.limit - state.cost));
    case "connect":
    case "swap": {
      const linked = command === "connect";
      const i = linked ? values.indexOf(a) : a;
      const j = linked ? values.indexOf(b) : b;
      const reverse = !linked && selected === j;
      const dest = reverse ? i : j;
      const wrong = selected != null && selected !== i && !reverse;
      const focus = selected == null ? i : wrong ? selected : dest;
      const end = values[dest] ?? "null";
      const gesture = wrong ? "Tap " + values[selected] + " again to clear your selection." :
        selected != null ? "Now select " + end + " to " + command + "." :
        "Select " + values[i] + ", then " + end + " to " + command + ".";
      const reachable = linked && traversal(after).visited.length;
      return cue(focus < 0 ? "null" : item(focus), gesture,
        m.variant >= 3 ? arrayReason(m, state, move) :
          linked ? "Fix the pointer from " + a + " first so its chain is ready when you reach it from the head." :
          m.adjacent ? "These neighboring bars are out of order. Swapping them removes one inversion." :
          "Index " + i + " is the first mismatch. Put " + values[j] + " in its final position.",
        linked ? prediction("How many nodes will be reachable from the head?", reachable, reachable === values.length ? reachable - 1 : values.length) :
          prediction("What will be at index " + i + " after the swap?", after.values[i], values[i]));
    }
  }
}

// A wrong load or detour can make a board unsolvable long before the move
// limit is reached. Return the most recent prefix with a valid continuation.
export function recoveryPoint(m, history) {
  if (!["stack", "networks"].includes(m.id) || !history.length) return null;
  const current = history.at(-1).state;
  if (solved(m, current) || suggestedMove(m, current)) return null;
  let count = history.length - 1;
  while (count && !suggestedMove(m, history[count - 1].state)) count--;
  return count;
}
