import { LABS } from "./placementLab.js";

const structure = {
  stack: ["Stack", "Select Top to inspect the newest value. Try Peek to read it, then Pop to remove it."],
  queue: ["Queue", "Select Front to see who arrived first. Try Dequeue to serve them, or Enqueue to add someone at the rear."],
  linked: ["Singly linked list", "Select a node or its next arrow. Try Traverse to watch the cursor visit the entire chain."],
  sorting: ["Array", "Height represents value. Select a bar to inspect its current index and follow its movement."],
};

// A selection follows the same object through swaps, even when two values are equal.
export function trackPart(part, before, after) {
  if (!part) return null;
  const [kind, raw] = part.split(":");
  if (kind === "slot" && Number(raw) < after.values.length) return "item:" + raw;
  if (kind !== "item" && kind !== "link") return part;
  const index = after.ids.indexOf(before.ids[Number(raw)]);
  return index < 0 ? null : kind + ":" + index;
}

export function inspectPart(labId, frame, part) {
  const { values } = frame;
  const count = values.length;
  const [kind, raw] = (part ?? "base").split(":");
  const index = Number(raw);
  const current = values[index];
  const last = count - 1;
  const empty = count === 0;
  const [title, description] = structure[labId];
  const base = {
    title, description,
    code: labId === "linked" ? (empty ? "head is None" : "head.value  # " + values[0])
      : "len(" + (labId === "sorting" ? "a" : labId) + ")  # " + count,
  };
  if (kind === "base") return base;
  if (kind === "slot") return {
    title: "Free slot · Index " + index,
    description: "The next " + (labId === "stack" ? "push" : "enqueue") + " will fill index " + count +
      ". There is no value to read at index " + index + " yet.",
    code: "len(" + labId + ")  # " + count,
  };
  if (kind === "top") return {
    title: "Top of stack",
    description: empty ? "The stack is empty. Push a value before reading the top." : values[last] + " was pushed most recently. Peek reads it in place. Pop takes it off the stack.",
    code: empty ? "if not stack: print('Empty')" : "stack[-1]  # " + values[last],
  };
  if (kind === "front" || kind === "rear") {
    const front = kind === "front";
    return {
      title: front ? "Front of queue" : "Rear of queue",
      description: empty ? "The queue has no items. Enqueue a value to start the line."
        : front ? "Read " + values[0] + " here without removing it. It has waited the longest, so the next dequeue will serve it."
          : values[last] + " arrived last. The next enqueue will add a value after it.",
      code: empty ? "if not queue: print('Empty')" : front ? "queue[0]  # " + values[0] : "queue[-1]  # " + values[last],
    };
  }
  if (kind === "current") {
    if (frame.cursor == null) return base;
    const node = values[frame.cursor];
    return {
      title: "Traversal cursor",
      description: node == null ? "Current has reached None. There are no more nodes to visit."
        : `Current points to node ${frame.cursor + 1}. Read ${node} here, then follow its next link. The head stays in place.`,
      code: node == null ? "current is None" : "current.value  # " + node,
    };
  }
  if (kind === "head") return {
    title: "Head pointer",
    description: empty ? "An empty list starts with None." : "The first node holds " + values[0] + ". Reach any later node by following next links from here.",
    code: empty ? "head is None" : "head.value  # " + values[0],
  };
  if (kind === "null") return {
    title: "End of the list",
    description: "None means there is no next node. Traversal stops here.",
    code: empty ? "head is None" : "head" + ".next".repeat(count) + " is None",
  };
  if (current == null) return base;
  if (labId === "linked") {
    const path = "head" + ".next".repeat(index);
    const end = index === last;
    const next = end ? "Its next link points to None." : "Its next link leads to " + values[index + 1] + " at index " + (index + 1) + ".";
    return kind === "link" ? {
      title: "Next pointer · " + current + " → " + (values[index + 1] ?? "None"),
      description: "This link belongs to the node at index " + index + ". " + next,
      code: path + ".next" + (end ? " is None" : ".value  # " + values[index + 1]),
    } : {
      title: "Node " + current + " · Index " + index,
      description: (index ? "Follow " + index + (index === 1 ? " link" : " links") + " from the head. " : "This is the head node. ") + next,
      code: path + ".value  # " + current,
    };
  }
  const code = (labId === "sorting" ? "a" : labId) + "[" + index + "]  # " + current;
  if (labId === "sorting") return {
    title: "Bar " + current + " · Index " + index, code,
    description: frame.comparing?.includes(index) ? "This bar is being compared with the bar at index " + frame.comparing.find(i => i !== index) + "."
      : frame.sorted?.includes(index) ? "This bar is in the sorted portion of the array." : "This value started at index " + frame.ids[index] + ". Its height stays the same as it moves.",
  };
  const stack = labId === "stack";
  const ahead = stack ? last - index : index;
  return {
    title: "Value " + current + " · Index " + index, code,
    description: ahead === 0 ? (stack ? "This is the top. Pop removes it next." : "This is the front. Dequeue removes it next.")
      : (stack ? "Pop " : "Dequeue ") + ahead + (ahead === 1 ? " item" : " items") + " before you can remove " + current + ".",
  };
}

export function dataIssue(labId, operation, input) {
  if (labId === "sorting") {
    const values = input.array.split(",").map(Number);
    if (values.length < 2 || values.length > LABS.sorting.capacity ||
      values.some(value => !Number.isInteger(value) || value < 1 || value > 99)) {
      return "Enter 2–8 whole numbers from 1 to 99, separated by commas.";
    }
  }
  if (operation.usesValue && (!Number.isInteger(Number(input.value)) || input.value < 1 || input.value > 99)) {
    return "Choose a whole number from 1 to 99.";
  }
  if (operation.usesIndex && !/^\d{1,2}$/u.test(input.index)) return "Enter a whole-number index from 0 to 99.";
  return "";
}
