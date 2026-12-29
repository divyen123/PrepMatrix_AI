const literal = value => JSON.stringify(value).replaceAll(",", ", ");

function joins({ owners, count, left }) {
  return {
    focus: "rows",
    lesson: "Each output entry contains a customer ID and its order. The final line is the result size.",
    experiment: "Give two orders the same owner. How many rows does that customer produce?",
    python: `owners = ${literal(owners)}
rows = []
for customer in range(1, ${count+1}):
    matches = list(i + 1 for i, owner in enumerate(owners) if owner == customer)${left ? "\n    if not matches:\n        matches = [0]" : ""}
    for order in matches:
        label = "O" + str(order) if order else "NULL"
        rows.append(str(customer) + "-" + label)
        print(rows[-1])
print(len(rows))`,
    javascript: `const owners = ${literal(owners)};
const rows = [];
for (let customer = 1; customer <= ${count}; customer++) {
  const matches = [];
  for (const [i, owner] of owners.entries()) {
    if (owner === customer) matches.push(i + 1);
  }${left ? "\n  if (!matches.length) matches.push(0);" : ""}
  for (const order of matches) {
    const label = order ? "O" + order : "NULL";
    rows.push(customer + "-" + label);
    console.log(rows.at(-1));
  }
}
console.log(rows.length);`,
  };
}

function groups({ sales, floor, limit }) {
  return {
    focus: "sums",
    lesson: "Sales repeat in Red, Sky, Mint order. Each bar accumulates one team’s qualifying sales. The console lists the passing teams in rank order.",
    experiment: "Change the minimum sale. Does the winning team change?",
    python: `sales = ${literal(sales)}
minimum = ${floor}
threshold = ${limit}
teams = ["Red", "Sky", "Mint"]
sums = [0, 0, 0]
for j, sale in enumerate(sales):
    i = j % 3
    if sale >= minimum:
        sums[i] += sale
for i in sorted(range(3), key=sums.__getitem__, reverse=True):
    if sums[i] >= threshold:
        print(teams[i])`,
    javascript: `const sales = ${literal(sales)};
const minimum = ${floor};
const threshold = ${limit};
const teams = ["Red", "Sky", "Mint"];
const sums = [0, 0, 0];
for (const [j, sale] of sales.entries()) {
  const i = j % 3;
  if (sale >= minimum) sums[i] += sale;
}
const rank = [0, 1, 2].sort((a, b) => sums[b] - sums[a]);
for (const i of rank) {
  if (sums[i] >= threshold) console.log(teams[i]);
}`,
  };
}

function indexScan({ keys, queries }) {
  return {
    focus: "keys",
    lesson: "Three adjacent entries form a leaf. Separators point to the next leaf’s first key. Watch the scan stop above the upper bound.",
    experiment: "Raise the second upper bound. When does the scan enter another leaf?",
    python: `keys = ${literal(keys)}
queries = ${literal(queries)}
separators = keys[3::3]
for low, high in queries:
    leaf = sum(x <= low for x in separators)
    i = 3 * leaf
    count = 0
    while i < len(keys) and keys[i] <= high:
        if keys[i] >= low:
            count += 1
        i += 1
    print(count)`,
    javascript: `const keys = ${literal(keys)};
const queries = ${literal(queries)};
const separators = [keys[3], keys[6], keys[9]];
for (const [low, high] of queries) {
  const leaf = separators.filter(x => x <= low).length;
  let i = 3 * leaf;
  let count = 0;
  while (i < keys.length && keys[i] <= high) {
    if (keys[i] >= low) count++;
    i++;
  }
  console.log(count);
}`,
  };
}

function locks({ events }) {
  return {
    focus: "owner",
    lesson: "An empty item represents commit. Each row has one owner and at most one waiter in this schedule. Follow the waits to detect a cycle.",
    experiment: "Change the first lock request to a free row. Does the cycle still occur?",
    python: `events = ${literal(events)}
owner = {}
waiting = {}
for t, row in events:
    cursor = owner.get(row)
    while cursor in waiting:
        cursor = owner[waiting[cursor]]
    if row and cursor != t:
        if row in owner:
            waiting[t] = row
            print("Wait")
        else:
            owner[row] = t
            print("Grant")
        continue
    print("Abort" if row else "Release")
    for item in list(owner):
        if owner[item] != t:
            continue
        del owner[item]
        for w in list(waiting):
            if waiting[w] == item:
                owner[item] = w
                del waiting[w]`,
    javascript: `const events = ${literal(events)};
const owner = {}, waiting = {};
for (const [t, row] of events) {
  let cursor = owner[row];
  while (waiting[cursor]) cursor = owner[waiting[cursor]];
  if (row && cursor !== t) {
    if (owner[row]) {
      waiting[t] = row;
      console.log("Wait");
    } else {
      owner[row] = t;
      console.log("Grant");
    }
    continue;
  }
  console.log(row ? "Abort" : "Release");
  for (const item of Object.keys(owner)) {
    if (owner[item] !== t) continue;
    delete owner[item];
    for (const w of Object.keys(waiting)) {
      if (waiting[w] === item) {
        owner[item] = Number(w);
        delete waiting[w];
      }
    }
  }
}`,
  };
}

function recovery({ writes, committed, crash }) {
  return {
    focus: "disk",
    lesson: "Each log record holds the writer, before value and after value. Writer 1 owns item A, writer 2 owns B and writer 3 owns C.",
    experiment: "Remove one transaction from the committed list. Which value returns to its original state?",
    python: `disk = ${literal(crash)}
log = ${literal(writes)}
committed = ${literal(committed)}
for t, before, after in log:
    if t in committed:
        disk[t - 1] = after
for t, before, after in reversed(log):
    if t not in committed:
        disk[t - 1] = before
for value in disk:
    print(value)`,
    javascript: `const disk = ${literal(crash)};
const log = ${literal(writes)};
const committed = ${literal(committed)};
for (const [t, before, after] of log) {
  if (committed.includes(t)) disk[t - 1] = after;
}
for (const [t, before] of [...log].reverse()) {
  if (!committed.includes(t)) disk[t - 1] = before;
}
for (const value of disk) console.log(value);`,
  };
}

function closure({ rules, starts }) {
  return {
    focus: "known",
    lesson: "Each new attribute extends the starting set. Stop once no rule can add an attribute. The output lists each closure in alphabetical order.",
    experiment: "Remove the first dependency. Which starting sets can still reach every attribute?",
    python: `rules = ${literal(rules)}
starts = ${literal(starts)}
for start in starts:
    known = list(start)
    while True:
        for left, right in rules:
            if right not in known and set(left) <= set(known):
                known.append(right)
                break
        else:
            break
    print("".join(sorted(known)))`,
    javascript: `const rules = ${literal(rules)};
const starts = ${literal(starts)};
for (const start of starts) {
  const known = [...start];
  while (true) {
    const rule = rules.find(([left, right]) =>
      !known.includes(right) && [...left].every(c => known.includes(c)));
    if (!rule) break;
    known.push(rule[1]);
  }
  console.log(known.sort().join(""));
}`,
  };
}

export const databasePrograms = { joins, groups, indexScan, locks, recovery, closure };
