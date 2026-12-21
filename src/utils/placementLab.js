export const LABS = {
  stack: {
    title: "Stack",
    initial: [12, 29, 7, 35],
    capacity: 6,
    operations: [
      { id: "push", label: "Push", usesValue: true },
      { id: "pop", label: "Pop" },
      { id: "peek", label: "Peek" },
    ],
  },
  queue: {
    title: "Queue",
    initial: [18, 43, 27, 6],
    capacity: 6,
    operations: [
      { id: "enqueue", label: "Enqueue", usesValue: true },
      { id: "dequeue", label: "Dequeue" },
      { id: "front", label: "Front" },
    ],
  },
  linked: {
    title: "Linked list",
    initial: [12, 25, 38, 54],
    capacity: 6,
    operations: [
      { id: "insert", label: "Insert", usesValue: true, usesIndex: true },
      { id: "remove", label: "Remove", usesIndex: true },
      { id: "traverse", label: "Traverse" },
    ],
  },
  sorting: {
    title: "Sorting",
    initial: [42, 16, 72, 30, 61, 9],
    capacity: 8,
    operations: [
      { id: "bubble", label: "Bubble sort" },
      { id: "selection", label: "Selection sort" },
      { id: "insertion", label: "Insertion sort" },
    ],
  },
};

const arrayLiteral = values => `[${values.join(", ")}]`;
const indices = count => Array.from({ length: count }, (_, i) => i);

// Each named instruction maps to a one-based line of the Python example.
// Snapshot both values and identities so equal elements can move independently.
function recorder(values, instructions, operation) {
  const cells = values.map((value, i) => ({ value, id: String(i) }));
  const trace = { code: Object.values(instructions), frames: [] };
  const lines = Object.keys(instructions);
  function step(key, title, description, active = [], extra = {}) {
    const line = lines.indexOf(key) + 1;
    if (!line) throw new Error(`Unknown lab instruction: ${key}`);
    trace.frames.push({
      values: cells.map(cell => cell.value),
      ids: cells.map(cell => cell.id),
      line, title, description, active, stage: key, operation, ...extra,
    });
  }
  return { cells, step, trace };
}

function linearTrace(lab, values, operation, value) {
  const stack = lab === "stack";
  const adding = operation === "push" || operation === "enqueue";
  const removing = operation === "pop" || operation === "dequeue";
  const end = stack ? "top" : "front";
  const at = stack ? values.length - 1 : 0;
  const current = values.length ? [at] : [];
  const focus = adding && !stack && values.length ? [values.length - 1] : current;
  const capacity = LABS[lab].capacity;
  const { cells, step, trace } = recorder(values, {
    ...(!stack && { import: "from collections import deque" }),
    init: stack ? `stack = ${arrayLiteral(values)}` : `queue = deque(${arrayLiteral(values)})`,
    check: adding ? `if len(${lab}) >= ${capacity}:` : `if not ${lab}:`,
    error: adding ? '    raise OverflowError("Full")' : '    raise IndexError("Empty")',
    change: adding ? `${lab}.append(${value})`
      : removing ? `item = ${stack ? "stack.pop()" : "queue.popleft()"}`
        : `item = ${stack ? "stack[-1]" : "queue[0]"}`,
    output: adding ? `print(${stack ? "stack" : "list(queue)"})` : "print(item)",
  }, operation);

  const reading = !adding && !removing;
  if (reading) {
    step("init", stack ? "What does peek do?" : "What is the front?", stack
      ? "Imagine checking which action Undo would reverse. Peek reads the newest item at the top and leaves it there."
      : "Imagine a printer showing the next job. Front reads the oldest waiting item and keeps its place in line.",
      focus, { duration: 4900 });
  } else {
    step("init", stack ? "Last in, first out" : "First in, first out", stack
      ? "Think of a stack of plates. Push places a plate on top. Pop lifts the top plate off first."
      : "Think of a checkout line. Enqueue adds a new arrival at the rear. Dequeue serves the person at the front.",
      focus, { duration: 4400 });
  }
  if (adding) {
    step("check", "Check capacity", `${cells.length} of ${capacity} places are occupied. Adding ${value} needs one free place.`);
    if (cells.length >= capacity) {
      step("error", "Overflow", `This ${lab} has reached its limit. Remove an item before adding ${value}.`, [], { result: "Full" });
      return trace;
    }
    cells.push({ value, id: String(cells.length) });
    const last = cells.length - 1;
    step("change", stack ? "Push onto the top" : "Enqueue at the rear", stack
      ? `${value} becomes the top at index ${last}. The earlier items stay below it.`
      : `${value} joins at index ${last}. ${last} ${last === 1 ? "item is" : "items are"} ahead of it.`, [last]);
    step("output", "Read the new order", stack
      ? `The next pop will remove ${value}, the last item added.`
      : `The next dequeue will remove ${cells[0].value}, the first item in line.`,
      [last], { result: arrayLiteral(cells.map(cell => cell.value)) });
  } else {
    step("check", "Check for an item", cells.length
      ? `The ${lab} contains ${cells.length} ${cells.length === 1 ? "item" : "items"}. The ${end} is at index ${at}.`
      : `There is no item at the ${end}.`, current);
    if (!cells.length) {
      step("error", "Underflow", `The ${lab} is empty. ${stack ? "Push" : "Enqueue"} a value before trying again.`, [], { result: "Empty" });
      return trace;
    }
    const result = String(values[at]);
    if (removing) cells.splice(at, 1);
    const next = cells.length ? [stack ? cells.length - 1 : 0] : [];
    step("change", `${removing ? "Remove" : "Read"} the ${end}`, removing
      ? `Remove ${result} from the ${end} and store it in item.`
      : stack
        ? `Copy the last value, ${result}, into item. Watch the original block stay on top.`
        : `Index 0 selects the first item. Read ${result} into item. Nobody in the queue moves forward.`,
      removing ? [] : current, reading ? { readIndex: at, duration: 4000 } : {});
    step("output", `Print ${result}`, !removing ? `The ${end} is still ${result}. Read it again to get the same value, or choose ${stack ? "Pop" : "Dequeue"} to remove it.`
      : cells.length ? `${cells[next[0]].value} is now at the ${end}.` : `The ${lab} is now empty.`,
      next, { result });
  }
  return trace;
}

function linkedTrace(values, operation, value, index) {
  const insert = operation === "insert";
  const traverse = operation === "traverse";
  const capacity = LABS.linked.capacity;
  const { step, trace, cells } = recorder(values, {
    node: "class Node:",
    create: "    def __init__(self, value, link=None):",
    data: "        self.value = value",
    next: "        self.next = link",
    init: `data = ${arrayLiteral(values)}`,
    head: "head = None",
    build: "for item in reversed(data):",
    attach: "    head = Node(item, head)",
    ...(traverse ? {
      start: "current = head",
      check: "while current is not None:",
      visit: "    print(current.value)",
      advance: "    current = current.next",
    } : {
      size: "size = len(data)",
      position: `index = ${index}`,
      check: `if not 0 <= index ${insert ? "<=" : "<"} size:`,
      error: '    raise IndexError("Invalid index")',
      ...(insert && {
        full: `if size >= ${capacity}:`,
        overflow: '    raise OverflowError("Full")',
        allocate: `node = Node(${value})`,
      }),
      first: "if index == 0:",
      headLink: insert ? "    node.next = head" : "    node = head",
      newHead: insert ? "    head = node" : "    head = node.next",
      otherwise: "else:",
      start: "    prev = head",
      loop: "    for _ in range(index - 1):",
      advance: "        prev = prev.next",
      link: insert ? "    node.next = prev.next" : "    node = prev.next",
      redirect: insert ? "    prev.next = node" : "    prev.next = node.next",
      update: insert ? "size += 1" : "size -= 1",
      output: "print(node.value)",
    }),
  }, operation);
  const first = values.length ? [0] : [];
  if (traverse) {
    step("init", "What is traversal?", "Traversal means visiting nodes one at a time in link order. Like playing a playlist, start at the first item and follow each next link.", first,
      { duration: 4900, visited: 0 });
    step("start", "Begin at the head", first.length
      ? `The head points to ${values[0]}. A second pointer, current, starts here and will move while head stays fixed.`
      : "There is no head node. The cursor is None.", first, { cursor: 0, visited: 0, duration: 3900 });
    values.forEach((item, i) => {
      const result = values.slice(0, i + 1).join(" → ");
      step("check", "Is there a node here?", `Yes. Current points to node ${i + 1}, so the loop continues.`, [i],
        { cursor: i, visited: i, result: values.slice(0, i).join(" → ") || undefined, duration: 1900 });
      step("visit", `Visit ${item}`, `Print ${item}. This is visit ${i + 1} of ${values.length}. The node and its link stay in place.`, [i],
        { cursor: i, readIndex: i, visited: i + 1, result });
      step("advance", "Follow next", i + 1 < values.length
        ? `Follow the arrow from ${item} to ${values[i + 1]}. Current now points to node ${i + 2}.` : "The last next link takes current to None. There is no node to read there.",
        i + 1 < values.length ? [i + 1] : [], { cursor: i + 1, visited: i + 1, links: [i], result });
    });
    step("check", "Stop at None", values.length ? "The loop ends. Each node was read once. The head still points to the beginning." : "The loop never starts because the list is empty.",
      [], { cursor: values.length, visited: values.length, result: values.join(" → ") || "Empty" });
    return trace;
  }

  step("init", "Start at the head", "Each node stores a value and a next link. Follow the arrows from head until you reach None.", first);
  const max = values.length - (insert ? 0 : 1);
  step("position", `Target index ${index}`, "Count from zero. A linked list reaches a position by following next links.");
  step("check", "Check the index", max < 0 ? "The list is empty, so there is no node to remove."
    : `Valid indices for this operation run from 0 to ${max}.`);
  if (index < 0 || index > max) {
    step("error", "Invalid index", "The operation stops without changing any links.", [], { result: "Invalid index" });
    return trace;
  }
  if (insert) {
    step("full", "Check capacity", `This lab displays up to ${capacity} nodes. The list currently has ${cells.length}.`);
    if (cells.length >= capacity) {
      step("overflow", "List full", "Remove a node to free a place in the lab.", [], { result: "Full" });
      return trace;
    }
    step("allocate", `Create node ${value}`, "The new node starts with its own value and a next link set to None. It is still outside the chain.");
  }
  const atHead = index === 0;
  step("first", "Check the head", atHead ? "At index 0 the head itself must change." : `Find the node at index ${index - 1}, immediately before the target.`, first);
  if (!atHead) {
    step("start", "Start at the head", `Set prev to the first node, ${values[0]}.`, first);
    step("loop", "Stop before the target", index === 1
      ? "The head is already the previous node. No links need to be followed."
      : `Follow ${index - 1} ${index === 2 ? "link" : "links"} to stop at index ${index - 1}.`, first);
    for (let i = 0; i < index - 1; i++) {
      step("advance", "Follow next", `Move prev from ${values[i]} to ${values[i + 1]} at index ${i + 1}.`, [i + 1], { links: [i] });
    }
  }
  const item = insert ? value : values[index];
  const successor = values[index + (insert ? 0 : 1)] ?? "None";
  step(atHead ? "headLink" : "link", insert ? "Preserve the next link" : "Keep the removed node", insert
    ? `Point the new node at ${successor} before redirecting ${atHead ? "the head" : "the previous link"}.`
    : `Keep a reference to ${item}. Its next link points to ${successor}.`,
    index < cells.length ? [index] : [], { links: atHead ? [] : [index - 1] });
  if (insert) cells.splice(index, 0, { value, id: String(cells.length) });
  else cells.splice(index, 1);
  const active = index < cells.length ? [index] : [];
  step(atHead ? "newHead" : "redirect", atHead ? "Update the head" : "Redirect next",
    `${atHead ? "The head" : "The previous node"} now points to ${insert ? value : successor}. ${insert ? "The new node joins the chain." : "The removed node is outside the chain."}`,
    active, { links: atHead ? [] : [index - 1] });
  step("update", "Update the size", `The list now holds ${cells.length} ${cells.length === 1 ? "node" : "nodes"}.`, active);
  step("output", `${insert ? "Inserted" : "Removed"} ${item}`, `The operation at index ${index} is complete.`, active, { result: String(item) });
  return trace;
}

const sorts = {
  bubble: {
    pass: "for end in range(len(a) - 1, 0, -1):",
    scan: "    for i in range(end):",
    compare: "        if a[i] > a[i + 1]:",
    swap: "            a[i], a[i + 1] = a[i + 1], a[i]",
  },
  selection: {
    pass: "for i in range(len(a) - 1):",
    minimum: "    low = i",
    scan: "    for j in range(i + 1, len(a)):",
    compare: "        if a[j] < a[low]:",
    choose: "            low = j",
    check: "    if low != i:",
    swap: "        a[i], a[low] = a[low], a[i]",
  },
  insertion: {
    pass: "for i in range(1, len(a)):",
    start: "    j = i",
    compare: "    while j > 0 and a[j - 1] > a[j]:",
    swap: "        a[j - 1], a[j] = a[j], a[j - 1]",
    move: "        j -= 1",
  },
};

function sortTrace(values, operation) {
  const { cells, step, trace } = recorder(values, {
    init: `a = ${arrayLiteral(values)}`,
    ...sorts[operation],
    output: "print(a)",
  });
  const all = indices(cells.length);
  const stats = { comparisons: 0, swaps: 0 };
  let sorted = [];
  const mark = (key, title, description, active = [], extra) =>
    step(key, title, description, active, { sorted, stats: { ...stats }, ...extra });
  function swap(i, j) {
    const left = cells[i].value;
    const right = cells[j].value;
    [cells[i], cells[j]] = [cells[j], cells[i]];
    stats.swaps++;
    mark("swap", `Swap ${left} and ${right}`, `${right} moves to index ${i} and ${left} moves to index ${j}.`, [i, j]);
  }
  function compare(i, j) {
    const left = cells[i].value;
    const right = cells[j].value;
    stats.comparisons++;
    const minimum = operation === "selection";
    const match = minimum ? left < right : left > right;
    const decision = minimum
      ? match ? "The candidate is smaller. Remember its index." : "Keep the current minimum."
      : match ? "The left bar is taller. Swap these neighbors." : "These bars are in order. Keep them in place.";
    mark("compare", `Compare ${left} and ${right}`,
      `${left} ${minimum ? "<" : ">"} ${right} is ${match ? "true" : "false"}. ${decision}`, [], { comparing: [i, j] });
    return match;
  }

  const introductions = {
    bubble: "Compare neighboring bars. Each pass carries the largest remaining value to the right.",
    selection: "Find the smallest remaining value and move it to the first unsorted position.",
    insertion: "Grow a sorted section on the left. Each new bar moves left until it fits.",
  };
  mark("init", LABS.sorting.operations.find(item => item.id === operation).label, introductions[operation]);
  if (operation === "bubble") {
    for (let end = cells.length - 1; end > 0; end--) {
      sorted = all.slice(end + 1);
      mark("pass", `Pass ${cells.length - end}`, `Scan up to index ${end}. Everything beyond it is already in its final position.`, [end]);
      for (let i = 0; i < end; i++) {
        if (compare(i, i + 1)) swap(i, i + 1);
      }
    }
  } else if (operation === "selection") {
    for (let i = 0; i < cells.length - 1; i++) {
      sorted = all.slice(0, i);
      let low = i;
      mark("minimum", `Fill index ${i}`, `Start with ${cells[i].value} as the smallest remaining value.`, [i]);
      for (let j = i + 1; j < cells.length; j++) {
        if (compare(j, low)) {
          low = j;
          mark("choose", "New minimum", `The smallest value seen on this pass is ${cells[low].value}, at index ${low}.`, [low]);
        }
      }
      mark("check", "Check the minimum", i === low
        ? `${cells[low].value} is already in place. No swap is needed.`
        : `${cells[low].value} belongs at index ${i}.`, [low]);
      if (i !== low) swap(i, low);
    }
  } else {
    for (let i = 1; i < cells.length; i++) {
      let j = i;
      sorted = all.slice(0, i);
      mark("start", `Insert ${cells[i].value}`, `Index ${i} is just outside the sorted section. Compare this bar with its left neighbor.`, [j]);
      while (j > 0 && compare(j - 1, j)) {
        sorted = all.slice(0, j - 1);
        swap(j - 1, j);
        j--;
        mark("move", "Move one step left", `${cells[j].value} is now at index ${j}.`, [j]);
      }
      if (j === 0) mark("compare", "Reached the start", "There is no left neighbor at index 0. Stop moving this bar.", [j]);
    }
  }
  sorted = all;
  mark("output", "Sort complete", cells.length < 2 ? "Fewer than two bars need no comparisons."
    : "The bars are now in ascending order. Every bar is at least as tall as the one before it.",
    [], { result: arrayLiteral(cells.map(cell => cell.value)) });
  return trace;
}

export function buildTrace(labId, values, operationId, options = {}) {
  const lab = LABS[labId];
  const operation = lab?.operations?.find(item => item.id === (operationId ?? lab.operations[0].id));
  if (!operation) throw new RangeError("Unknown lab operation");
  const value = Number(options.value ?? 42);
  const lastIndex = operation.id === "remove" ? values.length - 1 : values.length;
  const index = Number(options.index ?? (lastIndex > 0 ? 1 : 0));
  if (operation.usesValue && (!Number.isInteger(value) || value < 1 || value > 99)) {
    throw new RangeError("Choose a whole number between 1 and 99.");
  }
  if (operation.usesIndex && !Number.isInteger(index)) throw new RangeError("Choose a whole-number index.");
  if (labId === "sorting") return sortTrace(values, operation.id);
  if (labId === "linked") return linkedTrace(values, operation.id, value, index);
  return linearTrace(labId, values, operation.id, value);
}
