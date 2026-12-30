const range = (first, end) => Array.from({ length: end - first }, (_, i) => first + i);
const item = index => "item:" + index;

// Record decisions before changing the array. IDs follow the original bars
// through every swap, shift and merge, while picks refer to visible slots.
function trace(sort) {
  return values => {
    const bars = values.map((value, i) => ({ value, id: String(i) }));
    const steps = [];
    const fixed = new Set();
    function swap(i, j) {
      [bars[i], bars[j]] = [bars[j], bars[i]];
    }
    function record({ active, answer, slots, runs = [], ...step }, view = bars) {
      const dim = [];
      const sorted = [];
      view.forEach((_, i) => {
        if (fixed.has(i)) sorted.push(i);
        else if (runs.length && !runs.some(([a, b]) => i >= a && i <= b)) dim.push(i);
      });
      steps.push({
        ...step, values: view.map(bar => bar.value), ids: view.map(bar => bar.id),
        active, runs, sorted, dim,
        action: item(answer),
        choices: active.map(i => ({ id: item(i), label: slots ? "[" + i + "]" : String(view[i].value) })),
      });
    }
    sort({ bars, fixed, record, swap });
    steps.push({
      title: "Sorted", values: bars.map(bar => bar.value), ids: bars.map(bar => bar.id),
      sorted: range(0, bars.length), active: [], dim: [], runs: [], marks: {},
    });
    return steps;
  };
}

function bubble({ bars, record, swap, fixed }) {
  for (let end = bars.length - 1; end > 0; end--) {
    for (let i = 0; i < end; i++) {
      const left = bars[i].value, right = bars[i + 1].value;
      record({
        title: "Pass " + (bars.length - end) + " · Neighbors",
        prompt: "Which bar belongs on the right?",
        why: left > right ? "Swap the pair to move " + left + " right." : right + " is already on the right. Keep the pair.",
        active: [i, i + 1], answer: left > right ? i : i + 1,
        marks: { [i]: "L", [i + 1]: "R" },
      });
      if (left > right) swap(i, i + 1);
    }
    fixed.add(end);
  }
}

function selection({ bars, record, swap, fixed }) {
  for (let start = 0; start < bars.length - 1; start++) {
    let min = start;
    for (let j = start + 1; j < bars.length; j++) {
      if (bars[j].value < bars[min].value) min = j;
    }
    const smallest = bars[min].value;
    record({
      title: "Fill [" + start + "]",
      prompt: "Pick the smallest remaining bar.",
      why: start === min ? smallest + " is already in place." :
        "Swap " + smallest + " with " + bars[start].value + " to lock slot [" + start + "].",
      active: range(start, bars.length), answer: min,
      marks: { [start]: "Fill" }, runs: [[start, bars.length - 1]],
    });
    swap(min, start);
    fixed.add(start);
  }
}

function insertion({ bars, record }) {
  for (let i = 1; i < bars.length; i++) {
    const key = bars[i];
    let to = i;
    while (to && bars[to - 1].value > key.value) to--;
    record({
      title: "Insert " + key.value,
      prompt: "Which slot fits " + key.value + " in the ordered row?",
      why: to === i ? key.value + " follows " + bars[i - 1].value + " already." :
        "Shift the larger bars right. Insert " + key.value + " at [" + to + "].",
      active: range(0, i + 1), answer: to, slots: true,
      marks: { [i]: "Key" }, runs: [[0, i - 1], [i, i]],
    });
    for (let j = i; j > to; j--) bars[j] = bars[j - 1];
    bars[to] = key;
  }
}

function merge({ bars, record, fixed }) {
  // Bottom-up merge sort. In each snapshot the emitted prefix sits beside
  // the two unread buffers, so either head can be picked on the conveyor.
  for (let width = 1; width < bars.length; width *= 2) {
    for (let lo = 0; lo + width < bars.length; lo += 2 * width) {
      const end = Math.min(lo + 2 * width, bars.length);
      const left = bars.slice(lo, lo + width), right = bars.slice(lo + width, end);
      let l = 0, r = 0;
      for (let i = lo; i < end; i++) {
        const useLeft = r === right.length || (l < left.length && left[l].value <= right[r].value);
        if (l < left.length && r < right.length) {
          const j = i + left.length - l;
          const view = [...bars.slice(0, i), ...left.slice(l), ...right.slice(r), ...bars.slice(end)];
          const a = left[l].value, b = right[r].value;
          record({
            title: "Merge · " + left.length + " + " + right.length,
            prompt: "Which highlighted bar goes next?",
            why: a === b ? "Take the left bar first to preserve equal values’ order." :
              Math.min(a, b) + " goes first. It’s smaller than " + Math.max(a, b) + ".",
            active: [i, j], answer: useLeft ? i : j,
            marks: { [i]: "L", [j]: "R" }, runs: [[i, j - 1], [j, end - 1]],
          }, view);
        }
        bars[i] = useLeft ? left[l++] : right[r++];
        if (lo === 0 && end === bars.length) fixed.add(i);
      }
    }
  }
}

function quick({ bars, record, swap, fixed }) {
  // Lomuto partition. Keep the pivot at the right until the scan ends.
  function partition(lo, hi) {
    if (lo > hi) return;
    if (lo === hi) {
      fixed.add(lo);
      return;
    }
    const pivot = bars[hi].value;
    let boundary = lo;
    for (let i = lo; i < hi; i++) {
      const value = bars[i].value;
      record({
        title: "Partition · Pivot " + pivot,
        prompt: "Which highlighted bar is smaller?",
        why: value < pivot ? value + " joins the smaller group at [" + boundary + "]." :
          value + " stays on the high side of " + pivot + ".",
        active: [i, hi], answer: value < pivot ? i : hi,
        marks: { [i]: "Scan", [hi]: "Pivot" }, runs: [[lo, hi]],
      });
      if (value < pivot) swap(i, boundary++);
    }
    record({
      title: "Place pivot " + pivot,
      prompt: "Which slot separates the two groups?",
      why: "There are " + (boundary - lo) + " smaller bars in this range. Put " + pivot + " at [" + boundary + "].",
      active: range(lo, hi + 1), answer: boundary, slots: true,
      marks: { [hi]: "Pivot" }, runs: [[lo, hi]],
    });
    swap(hi, boundary);
    fixed.add(boundary);
    partition(lo, boundary - 1);
    partition(boundary + 1, hi);
  }
  partition(0, bars.length - 1);
}

export const sortAlgorithms = {
  bubble: {
    label: "Bubble sort", complexity: "O(n²)", build: trace(bubble),
    rule: "Compare neighbors and move the larger bar right on each pass.",
  },
  selection: {
    label: "Selection sort", complexity: "O(n²)", build: trace(selection),
    rule: "Swap the smallest remaining bar into the first open slot.",
  },
  insertion: {
    label: "Insertion sort", complexity: "O(n²)", build: trace(insertion),
    rule: "Insert each new key into the ordered row on its left.",
  },
  merge: {
    label: "Merge sort", complexity: "O(n log n)", build: trace(merge),
    rule: "Merge two ordered runs by taking the smaller front bar first.",
  },
  quick: {
    label: "Quick sort", complexity: "O(n log n) avg", build: trace(quick),
    rule: "Group smaller bars left of the pivot, then repeat on each side.",
  },
};
