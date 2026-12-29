import { choice, range, strip, total } from "./arcadeSimulation.js";

function joins({ tier, shuffle, ask, numbers }) {
  const customers = shuffle(["Ira", "Mia", "Dev", "Rio", "Ari", "Sam"]).slice(0, 4 + tier);
  const owners = shuffle([1,3,2, tier === 2 ? 1 : 7, ...(tier ? [5] : []), ...(tier === 2 ? [3] : [])]);
  const result = [];
  const join = tier ? "LEFT" : "INNER";
  const scene = (row, used = []) => ({ customers, owners, row, used, join });
  const status = () => strip("Output", ...(result.length ? result : ["No rows yet"]));
  customers.forEach((name, row) => {
    const matches = range(owners.length).filter(i => owners[i] === row+1);
    const used = [];
    for (const i of matches.length ? matches : [-1]) {
      const label = i < 0 ? tier ? "NULL" : "Skip" : "O" + (i+1);
      const missing = tier ? "A left join keeps this customer with a NULL order." : "An inner join drops unmatched customers.";
      const why = i < 0 ? missing : "There is an order for customer " + (row+1) + ". Use the first unused match.";
      ask({
        task: name, scene: scene(row, used), strip: status(), answer: label,
        prompt: "Which order joins to " + name + (used.length ? " next?" : "?"),
        detail: "Match customer ID " + (row+1) + " to the Owner column. Process matching orders from top to bottom.",
        options: [...owners.map((owner, j) => choice("O" + (j+1), "Owner " + owner,
          used.includes(j) ? "That order is already in the output." : owner !== row+1 ?
            "This order belongs to customer " + owner + ". Compare the owner with " + name + "’s ID." : why)),
          choice("Skip", "Drop row", why), choice("NULL", "Keep row", why)],
        hint: i < 0 ? missing : label + " has owner " + (row+1) + ", the same as " + name + "’s ID.",
        message: i < 0 ? name + " has no match. " + missing : name + " matched " + label + " on ID " + (row+1) + ".",
      });
      if (i >= 0) used.push(i);
      if (label !== "Skip") result.push(name + "·" + label);
    }
  });
  const why = "Count one row per match" + (tier ? " plus one NULL row for each unmatched customer." : ". Ignore unmatched customers.");
  ask({
    task: "Σ", prompt: "How many rows does the join return?", detail: why, scene: scene(), strip: status(),
    options: numbers(result.length, [customers.length, owners.length, result.length-1], why),
    answer: result.length, hint: "Count the output pairs. There are " + result.length + ".", message: result.length + " rows returned.",
  });
  return { inputs: { owners, count: customers.length, left: !!tier }, scene: scene(), strip: status(),
    summary: join + " JOIN produced " + result.length + " rows for " + customers.length + " customers." };
}

function groups({ tier, shuffle, ask, numbers }) {
  const sales = shuffle([9, 14, 22, 26, 31, 38, 41, 53, 65]).slice(0, tier === 2 ? 9 : 6);
  const teams = ["Red", "Sky", "Mint"];
  const floor = tier === 2 ? 20 : 0;
  const sums = teams.map((_, i) => total(sales.filter((n,j) => j%3 === i && n >= floor)));
  const limit = tier ? [...sums].sort((a,b) => a-b)[1] : 0;
  const computed = [], passed = [];
  const scene = i => ({ teams, sales, floor, limit, computed, passed, i });
  const status = () => strip("Output", ...(passed.length ? passed.map(i => teams[i] + " " + sums[i]) : ["No groups yet"]));
  teams.forEach((team, i) => {
    const values = sales.filter((n,j) => j%3 === i && n >= floor);
    const formula = values.join(" + ") + " = " + sums[i];
    const detail = "Add only " + team + " sales" + (floor ? " of at least " + floor : "") + ".";
    ask({
      task: team, scene: scene(i), strip: status(), prompt: "What is the sum for " + team + "?", detail,
      options: numbers(sums[i], [total(sales.filter((_,j) => j%3 === i)), Math.max(...values), sums[i]+5, sums[i]-5], detail),
      answer: sums[i], hint: formula + ".", message: team + " total · " + formula + ".",
    });
    computed.push(sums[i]);
    const keep = sums[i] >= limit;
    if (tier) {
      const rule = "HAVING keeps group totals greater than or equal to " + limit + ".";
      ask({
        task: "≥", scene: scene(i), strip: status(), prompt: "Does " + team + " pass HAVING?", detail: rule,
        options: [choice("Keep", "Return group", rule), choice("Drop", "Exclude group", rule)],
        answer: keep ? "Keep" : "Drop", hint: sums[i] + (keep ? " ≥ " : " < ") + limit + ".",
        message: team + " " + (keep ? "passed" : "missed") + " the threshold of " + limit + ".",
      });
    }
    if (keep) passed.push(i);
  });
  const sorted = [...passed].sort((a,b) => sums[b] - sums[a] || a-b);
  const ordered = [];
  for (const i of sorted.slice(0, tier === 2 ? 2 : 1)) {
    const why = "Sort qualifying totals from largest to smallest. Break ties in table order.";
    ask({
      task: "#" + (ordered.length+1), scene: scene(), strip: status(),
      prompt: "Which team ranks " + (ordered.length ? "second?" : "first?"), detail: why,
      options: teams.map((team,j) => choice(team, "Sum " + sums[j], !passed.includes(j) ? "This group failed HAVING." : why)),
      answer: teams[i], hint: teams[i] + " has the next highest sum, " + sums[i] + ".",
      message: teams[i] + " ranks #" + (ordered.length + 1) + " with " + sums[i] + ".",
    });
    ordered.push(i);
  }
  passed.splice(0, passed.length, ...sorted);
  return { inputs: { sales, floor, limit }, scene: scene(), strip: status(),
    summary: sorted.length + " groups passed. " + teams[sorted[0]] + " leads with " + sums[sorted[0]] + "." };
}

function indexScan({ tier, seed, shuffle, ask, numbers }) {
  const keys = shuffle(range(28).map(i => 10 + i * 3)).slice(0,12).sort((a,b) => a-b);
  const ranges = seed % 2 ? [[3,5], [10,11], [1,5], [4,11]] : [[0,1], [6,8], [4,7], [2,10]];
  const queries = ranges.slice(0,tier+2)
    .map(([a,b],i) => [keys[a] + Number(i > 1), keys[b] + Number(i === 2)]);
  const results = [];
  const scene = (lo, hi, leaf) => ({ keys, lo, hi, leaf });
  const status = () => strip("Row counts", ...(results.length ? results : ["Start"]));
  for (const [lo,hi] of queries) {
    const span = lo + "–" + hi;
    const leaves = range(4);
    let i = leaves.filter(j => j > 0 && keys[j*3] <= lo).length;
    const rule = "Start at leaf 1. Move one leaf right for every separator ≤ " + lo + ".";
    ask({
      task: span, scene: scene(lo,hi), strip: status(), prompt: "Find the first leaf for keys " + span, detail: rule,
      options: leaves.map(j => choice("L" + (j+1), keys[3*j] + "–" + keys[3*j+2], rule)),
      answer: "L" + (i+1), hint: i + " separators are ≤ " + lo + ". Select L" + (i+1) + ".",
      message: "The search for " + lo + " starts at L" + (i+1) + ".",
    });
    let count = 0;
    for (;;) {
      count += keys.slice(i*3, i*3+3).filter(key => key >= lo && key <= hi).length;
      const more = i < 3 && keys[(i+1)*3] <= hi;
      const why = "Follow the next link only if its first key is at most " + hi + ".";
      ask({
        task: "→", scene: scene(lo,hi,i), strip: status(), prompt: "Scan " + span + " · Continue past L" + (i+1) + "?",
        detail: why, options: [choice("Next leaf", "Follow link", why), choice("Stop", "End scan", why)],
        answer: more ? "Next leaf" : "Stop",
        hint: i === 3 ? "Stop. This is the last leaf." : "Next key " + keys[3*i+3] + (more ? " ≤ " : " > ") + hi + ".",
        message: "Scanned L" + (i+1) + ". " + (more ? "Follow the next link." : "Range complete."),
      });
      if (!more) break;
      i++;
    }
    const why = "Count each leaf key in the range once. Ignore root separators.";
    ask({
      task: "Σ", scene: scene(lo,hi,i), strip: status(), prompt: "How many keys lie in " + span + "?", detail: why,
      options: numbers(count, [count-1,count+1,count+2], why), answer: count,
      hint: keys.filter(key => key >= lo && key <= hi).join(", ") + " qualify.", message: span + " returned " + count + " keys.",
    });
    results.push(count);
  }
  return { inputs: { keys, queries }, scene: scene(), strip: status(),
    summary: "Completed " + queries.length + " index scans and returned " + total(results) + " matching rows." };
}

function locks({ tier, seed, shuffle, ask }) {
  const [a,b,c] = shuffle(["A","B","C"]);
  // An empty item denotes commit. A release wakes its single waiter.
  // Alternate a three-way cycle with a chain that clears on commit.
  const events = seed % 2 ? [
    [[1,a],[3,a],[2,b],[2,""],[1,""],[3,b],[3,""]],
    [[1,a],[2,b],[2,a],[3,c],[1,b],[3,a],[2,""],[3,""]],
    [[1,a],[2,b],[3,c],[1,b],[2,c],[3,""],[2,""],[1,c],[1,""]],
  ][tier] : [
    [[1,a],[2,b],[3,a],[2,""],[1,""],[3,b],[3,""]],
    [[1,a],[2,b],[1,b],[2,a],[3,c],[3,b],[1,""],[3,""]],
    [[1,a],[2,b],[3,c],[1,b],[2,c],[3,a],[2,""],[1,c],[1,""]],
  ][tier];
  const owners = {}, waiting = {}, finished = {};
  const status = () => strip("Waits for", ...(Object.keys(waiting).length ?
    Object.entries(waiting).map(([t,x]) => "T" + t + " → T" + owners[x]) : ["No waits"]));
  const scene = (t,x) => ({ owners, waiting, finished, t, x });
  events.forEach(([t,x]) => {
    const name = "T" + t;
    const owner = owners[x];
    let cursor = owner;
    while (cursor && waiting[cursor]) cursor = owners[waiting[cursor]];
    const cycle = cursor === t;
    const action = !x ? "Release" : cycle ? "Abort" : owner ? "Wait" : "Grant";
    const why = !x ? "Commit releases all locks held by " + name + "." : cycle ?
      "Following the wait arrows returns to " + name + ". Abort this requester to break the cycle." :
      owner ? "T" + owner + " holds " + x + ". Waiting here creates no cycle." : x + " is free. Grant the exclusive lock.";
    ask({
      task: name, scene: scene(t,x), strip: status(), prompt: name + (x ? " requests an exclusive lock on " + x : " commits"),
      detail: x ? "Trace the current owner’s waits. Abort the requester only if the new wait closes a cycle." :
        "Choose the lock manager’s action when a transaction finishes.",
      options: [choice("Grant", "Lock row", why), choice("Wait", "Queue", why),
        choice("Abort", "Break cycle", why), choice("Release", "Commit", why)],
      answer: action, hint: why, message: name + " · " + action + ". " + why,
    });
    if (action === "Grant") owners[x] = t;
    else if (action === "Wait") waiting[t] = x;
    else {
      finished[t] = cycle ? "Aborted" : "Committed";
      for (const row of Object.keys(owners)) {
        if (owners[row] !== t) continue;
        const next = Object.keys(waiting).find(id => waiting[id] === row);
        if (next) { owners[row] = Number(next); delete waiting[next]; }
        else delete owners[row];
      }
    }
  });
  return { inputs: { events }, scene: scene(), strip: status(),
    summary: Object.values(finished).includes("Aborted") ? "Broke a deadlock and let two transactions commit." :
      "All three transactions committed without a deadlock." };
}

function recovery({ tier, shuffle, ask }) {
  const base = shuffle([10,20,30,40,50,60]).slice(0,3);
  const deltas = shuffle([4,6,7,9,11,12,14,17]);
  const writers = [[1,2,3,1],[1,2,3,1,2,3],[1,2,3,2,1,3,1,2]][tier];
  const committed = shuffle([1,2,3]).slice(0, tier === 2 ? 1 : 2);
  const values = [...base], disk = [...base];
  const writes = writers.map((t,i) => {
    const j = t-1, before = values[j];
    values[j] += deltas[i];
    if (i < (tier === 0 ? 2 : 4)) disk[j] = values[j];
    return [t, before, values[j]];
  });
  const crash = [...disk];
  const scene = (i, phase) => ({ writes, committed, disk, i, phase });
  const status = () => strip("On disk", ...disk.map((n,j) => "ABC"[j] + " = " + n));
  // Independent items (one per writer) allow a simple undo/redo protocol.
  for (const phase of ["Redo","Undo"]) {
    const redo = phase === "Redo";
    const order = range(writes.length);
    if (!redo) order.reverse();
    for (const i of order) {
      const [t, before, after] = writes[i];
      const winner = committed.includes(t);
      if (!redo && winner) continue;
      const apply = redo === winner;
      const target = redo ? after : before;
      const why = "T" + t + (winner ? " committed." : " never committed.") + (apply ?
        " Restore the " + (redo ? "after" : "before") + " value." : " Skip it on the forward pass.");
      const item = "ABC"[t-1];
      ask({
        task: (redo ? "R" : "U") + (i+1), scene: scene(i, phase), strip: status(),
        prompt: phase + " pass · Which value should log #" + (i+1) + " write to " + item + "?",
        detail: redo ? "Replay committed writes in log order, even if the value is already on disk." :
          "Uncommitted writes remain. Restore their before values in reverse order.",
        options: [choice(before, "Before", why), choice(after, "After", why), choice("Skip", "No change", why)],
        answer: apply ? target : "Skip", hint: why,
        message: apply ? phase + " #" + (i+1) + " restored " + item + " to " + target + "." : "Skipped #" + (i+1) + ". T" + t + " did not commit.",
      });
      if (apply) disk[t-1] = target;
    }
  }
  return { inputs: { writes, committed, crash }, scene: scene(), strip: status(),
    summary: "Recovered " + committed.length + " committed transaction" + (committed.length === 1 ? "" : "s") + " and removed every incomplete write." };
}

function closure({ tier, shuffle, ask }) {
  const attrs = "ABCDEF".slice(0,4+tier);
  const names = shuffle([...attrs]);
  const rename = s => [...s].map(c => names[attrs.indexOf(c)]).sort().join("");
  const rules = shuffle([
    [["A","B"], ["B","C"], ["C","D"]],
    [["A","B"], ["AB","C"], ["C","D"], ["BD","E"], ["E","B"]],
    [["A","B"], ["BC","D"], ["D","E"], ["AE","F"], ["F","C"], ["E","B"]],
  ][tier].map(pair => pair.map(rename)));
  const starts = [["A","B"],["A","BC","E"],["AC","A","AF","BC"]][tier].map(rename);
  const results = [];
  const scene = (start, known) => ({ attrs, rules, start, known });
  const status = () => strip("Closures", ...(results.length ? results : ["Start"]));
  for (const start of starts) {
    let known = start;
    for (;;) {
      const missing = left => [...left].find(c => !known.includes(c));
      const i = rules.findIndex(([left,right]) => !missing(left) && !known.includes(right));
      if (i < 0) break;
      const [left,right] = rules[i];
      const label = j => rules[j].join(" → ");
      ask({
        task: start, scene: scene(start,known), strip: status(), prompt: "Extend the closure of " + start,
        detail: "Apply the first rule whose left side is known and whose right side is new.",
        options: rules.map(([lhs,rhs], j) => choice(label(j), "Rule " + (j+1), missing(lhs) ?
          "You still need " + missing(lhs) + " on the left." : known.includes(rhs) ?
            rhs + " is already known. Choose a rule that adds an attribute." : "An earlier rule can add an attribute.")),
        answer: label(i), hint: left + " is known. Rule " + (i+1) + " adds " + right + ".",
        message: label(i) + " added " + right + " to the closure.",
      });
      known = [...known, right].sort().join("");
    }
    const key = known === attrs;
    const why = key ? "Every attribute is present." : "Missing " + [...attrs].filter(c => !known.includes(c)).join(", ") + ".";
    ask({
      task: "?", scene: scene(start,known), strip: status(), prompt: "Is " + start + " a superkey?",
      detail: "No rule can add another attribute. Does this closure cover the whole relation?",
      options: [choice("Yes", "All attributes", why), choice("No", "Incomplete", why)],
      answer: key ? "Yes" : "No", hint: why, message: start + (key ? " is a superkey." : " cannot determine every attribute."),
    });
    results.push(start + "⁺ " + known);
  }
  return { inputs: { rules, starts }, scene: scene("", ""), strip: status(),
    summary: "Computed " + starts.length + " closures and classified each starting set." };
}

const level = (policy, rule) => ({ policy, rule });
export const dbGames = {
  joins: {
    name: "Join workshop", topic: "Relational joins", color: "#61dcff", track: "Rows", build: joins,
    levels: [
      level("Inner join", "Match each customer to an order with the same ID in Owner. Skip customers without orders."),
      level("Left join", "Keep every customer. When an order is missing, emit one row with NULL in the order column."),
      level("One-to-many left join", "Return a row for every matching order in order number sequence. Only customers with no orders receive NULL."),
    ],
    tip: "The left table supplies the customer ID. An order’s own number identifies the order, while Owner points to its customer.",
  },
  groups: {
    name: "Sales analyst", topic: "SQL aggregation", color: "#b3e973", track: "Tasks", build: groups,
    levels: [
      level("GROUP BY", "Add sales for each team separately. Sort the totals from largest to smallest."),
      level("GROUP BY · HAVING", "Compute each group total. Then apply the minimum total in HAVING and rank the remaining groups."),
      level("WHERE · HAVING · ORDER BY", "Apply WHERE to individual sales before adding. Use HAVING on the sums. Then rank the two leading teams."),
    ],
    tip: "A faded sale was filtered out before aggregation. Equal totals follow the team order shown here.",
  },
  indexScan: {
    name: "Index trail", topic: "B+ tree lookup", color: "#ac9cff", track: "Scans", build: indexScan,
    levels: [
      level("Single-leaf scans", "Use the separators to find the first leaf. Count only keys inside each inclusive range."),
      level("Linked leaves", "Start at the lower bound. Follow leaf links while the next first key is within the upper bound."),
      level("Multi-leaf ranges", "Use the lower bound even when it falls between keys. Scan right until the next leaf begins beyond the range."),
    ],
    tip: "Root keys guide the search. Only leaves contain the rows. An exact match with a separator goes to its right.",
  },
  locks: {
    name: "Deadlock patrol", topic: "Transaction locks", color: "#ffbd6c", track: "Events", build: locks,
    levels: [
      level("Exclusive locks", "Grant a free row. A requester must wait for a locked row. Commit releases every row and wakes its waiter."),
      level("Two-way deadlock", "Check for a cycle before waiting. Abort the requester if it would close a cycle. Commit and abort both release locks."),
      level("Three-way deadlock", "Follow every wait in the chain. Abort the requester if the chain returns to it. Released rows go to their waiters."),
    ],
    tip: "T1 → T2 means T1 needs a row held by T2. Only one transaction can hold an exclusive lock on a row.",
  },
  recovery: {
    name: "Crash recovery", topic: "Write-ahead logging", color: "#ff94be", track: "Log", build: recovery,
    levels: [
      level("Redo and undo", "Replay committed writes from top to bottom. Then undo incomplete transactions from bottom to top."),
      level("Repeated writes", "An item can change several times. Redo committed after values in order. Undo all other writes in reverse."),
      level("Multiple rollbacks", "Replay only committed changes, then unwind interleaved incomplete writes from the latest to the earliest."),
    ],
    tip: "In this recovery model each writer owns a different item. The log survives the crash, but the disk may hold only some writes.",
  },
  closure: {
    name: "Key detective", topic: "Functional dependencies", color: "#61efcf", track: "Sets", build: closure,
    levels: [
      level("Attribute closure", "Start with the highlighted attributes. A rule A → B means knowing A lets you add B. Repeat until nothing new follows."),
      level("Composite dependencies", "For AB → C you need both A and B. Apply the first rule that adds something new, then check for a superkey."),
      level("Cyclic dependencies", "Follow compound rules even when they loop back. Each rule must add something new. Test each starting set independently."),
    ],
    tip: "The closure includes the starting set. A superkey determines every attribute, even if it contains redundant ones.",
  },
};
