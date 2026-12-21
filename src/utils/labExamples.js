import { LABS } from "./placementLab.js";

// Match the simulation's named stages, even where JS and Python use different line counts.
export function javascriptExample(lab, operation, values, options = {}) {
  const data = "[" + values.join(", ") + "]";
  const value = Number(options.value ?? 42);
  const index = Number(options.index ?? (values.length > (operation === "remove" ? 1 : 0) ? 1 : 0));
  const capacity = LABS[lab].capacity;
  let instructions;
  if (lab === "linked") {
    const insert = operation === "insert";
    instructions = {
      node: "class Node {",
      create: "  constructor(value, next = null) {",
      data: "    this.value = value;",
      next: "    this.next = next;",
      close: "  }\n}",
      init: "const data = " + data + ";",
      head: "let head = null;",
      build: "for (let i = data.length - 1; i >= 0; i--) {",
      attach: "  head = new Node(data[i], head);",
      built: "}",
      ...(operation === "traverse" ? {
        start: "let current = head;",
        check: "while (current !== null) {",
        visit: "  console.log(current.value);",
        advance: "  current = current.next;",
        end: "}",
      } : {
        size: "let size = data.length;",
        position: "const index = " + index + ";",
        check: "if (index < 0 || index " + (insert ? ">" : ">=") + " size)",
        error: '  throw new RangeError("Invalid index");',
        ...(insert ? {
          full: "if (size >= " + capacity + ")",
          overflow: '  throw new RangeError("Full");',
          allocate: "const node = new Node(" + value + ");",
        } : { declare: "let node;" }),
        first: "if (index === 0) {",
        headLink: insert ? "  node.next = head;" : "  node = head;",
        newHead: insert ? "  head = node;" : "  head = node.next;",
        otherwise: "} else {",
        start: "  let prev = head;",
        loop: "  for (let i = 1; i < index; i++)",
        advance: "    prev = prev.next;",
        link: insert ? "  node.next = prev.next;" : "  node = prev.next;",
        redirect: insert ? "  prev.next = node;" : "  prev.next = node.next;",
        end: "}",
        update: insert ? "size++;" : "size--;",
        output: "console.log(node.value);",
      }),
    };
  } else if (lab === "sorting") {
    const sorts = {
      bubble: {
        pass: "for (let end = a.length - 1; end > 0; end--) {",
        scan: "  for (let i = 0; i < end; i++) {",
        compare: "    if (a[i] > a[i + 1])",
        swap: "      [a[i], a[i + 1]] = [a[i + 1], a[i]];",
        end: "  }\n}",
      },
      insertion: {
        pass: "for (let i = 1; i < a.length; i++) {",
        start: "  let j = i;",
        compare: "  while (j > 0 && a[j - 1] > a[j]) {",
        swap: "    [a[j - 1], a[j]] = [a[j], a[j - 1]];",
        move: "    j--;",
        end: "  }\n}",
      },
      selection: {
        pass: "for (let i = 0; i < a.length - 1; i++) {",
        minimum: "  let low = i;",
        scan: "  for (let j = i + 1; j < a.length; j++) {",
        compare: "    if (a[j] < a[low])",
        choose: "      low = j;",
        after: "  }",
        check: "  if (low !== i)",
        swap: "    [a[i], a[low]] = [a[low], a[i]];",
        end: "}",
      },
    };
    instructions = { init: "const a = " + data + ";", ...sorts[operation], output: "console.log(a);" };
  } else {
    const add = operation === "push" || operation === "enqueue";
    const change = {
      push: "stack.push(" + value + ");", pop: "const item = stack.pop();", peek: "const item = stack.at(-1);",
      enqueue: "queue.push(" + value + ");", dequeue: "const item = queue.shift();", front: "const item = queue[0];",
    };
    instructions = {
      init: "const " + lab + " = " + data + ";",
      check: "if (" + lab + ".length " + (add ? ">= " + capacity : "=== 0") + ")",
      error: '  throw new RangeError("' + (add ? "Full" : "Empty") + '");',
      change: change[operation],
      output: "console.log(" + (add ? lab : "item") + ");",
    };
  }
  const code = [], lines = {};
  for (const [stage, source] of Object.entries(instructions)) {
    lines[stage] = code.length + 1;
    code.push(...source.split("\n"));
  }
  return { code, lines };
}
