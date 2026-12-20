// Dimensions are in model space. Each part has an inspectable id and a
// separate animation key so an element can change index without teleporting.
const fills = {
  block: 0x5166dc,
  active: 0x079e94,
  comparing: 0xda8323,
  sorted: 0x189458,
  platform: 0x273957,
};

export function stateAt(frame, index) {
  if (frame.comparing?.includes(index)) return "comparing";
  if (frame.sorted?.includes(index)) return "sorted";
  return frame.active?.includes(index) ? "active" : "block";
}

function platform(draw, span, depth) {
  const floor = draw.part("base", 0, 0);
  draw.box(floor, [span, .42, depth], [0, -.21, 0], fills.platform, .11, { deck: true });
  draw.box(floor, [span - .2, .08, depth - .18], [0, -.44, 0], 0x121b33, .035);
  draw.box(floor, [span - .24, .022, depth - .05], [0, -.075, 0], 0x7397d7, .01, { lit: false });
  return floor;
}

function pointer(draw, id, x, y, toX, toY, z = 0) {
  const pin = draw.part(id, x, y, z);
  draw.arrow(pin, [0, 0, 0], [toX - x, toY - y, 0], 0x48e4cf);
  draw.label(pin, id, [0, 0, 0], "pin", id, .22);
}

function stack(draw, frame, capacity) {
  const floor = platform(draw, 3.2, 2.08);
  const count = frame.values.length;
  const pitch = .77;
  const height = capacity * pitch + .06;
  for (const side of [-1, 1]) {
    // Tinted sides and hollow corner tubes make the free slots visible.
    draw.box(floor, [.028, height, 1.72], [side * 1.41, height / 2, 0], 0x94caff, .01, { opacity: .11 });
    for (const z of [-.87, .87]) {
      draw.box(floor, [.034, height, .034], [side * 1.41, height / 2, z], 0x88b4f3, .015, { opacity: .66 });
    }
    draw.box(floor, [.055, .055, 1.8], [side * 1.41, height, 0], 0x93caff, .02);
    for (let i = 1; i < capacity; i++) {
      draw.box(floor, [.035, .026, .24], [side * 1.41, i * pitch, .74], 0x9ccaff, .012);
    }
  }
  for (let i = 0; i < capacity; i++) {
    const y = (i + .5) * pitch;
    draw.label(floor, i, [-1.77, y, .86], "index", i < count ? `item:${i}` : `slot:${i}`, .21);
    if (i >= count) continue;
    const element = draw.item(i, 0, y);
    draw.block(element, [2.57, .666, 1.56], [0, 0, 0], fills[stateAt(frame, i)]);
    draw.label(element, frame.values[i], [0, 0, .785], "value", element.id, .36);
  }
  const top = (Math.max(1, count) - .5) * pitch;
  pointer(draw, "top", 2.62, top, 1.45, top, .2);
  return { center: [.28, height / 2 - .21], span: [6.0, height + 1.24], yaw: .42, pitch: .32 };
}

function queue(draw, frame, capacity) {
  const count = frame.values.length;
  const pitch = 1.32;
  const span = capacity * pitch;
  const center = i => (i - (capacity - 1) / 2) * pitch;
  const floor = platform(draw, span + .42, 1.84);
  for (let i = 0; i < capacity; i++) {
    const x = center(i);
    const id = i < count ? `item:${i}` : `slot:${i}`;
    draw.label(floor, i, [x, -.23, .93], "index", id, .21);
    draw.box(draw.part(id, x, .02), [1.17, .055, 1.39], [0, 0, 0], i < count ? 0x18233d : 0x101b32, .02);
    if (i >= count) continue;
    const element = draw.item(i, x, .72);
    draw.block(element, [1.12, 1.28, 1.31], [0, 0, 0], fills[stateAt(frame, i)]);
    draw.label(element, frame.values[i], [0, 0, .66], "value", id, .41);
  }
  const near = count <= 2;
  const rear = count ? count - 1 : capacity - 1;
  const offset = count === 1 ? 1.16 : count === 2 ? .46 : 0;
  const tip = count ? 1.48 : .16;
  pointer(draw, "front", center(0) - offset, tip + 1.12, center(0) - offset * .29, tip);
  pointer(draw, "rear", center(rear) + offset, tip + 1.12, center(rear) + offset * .29, tip);
  return { center: [near ? -.44 : 0, .94], span: [span + (near ? 2.5 : 1.22), 4.85], yaw: .28, pitch: .34 };
}

function linked(draw, frame, width) {
  const count = frame.values.length;
  // A U-shaped list keeps long chains legible on narrow canvases.
  const wrap = count >= 3 && width / (count + 1) < 91;
  const columns = wrap ? Math.ceil((count + 1) / 2) : count + 1;
  const gap = 2.84;
  const span = columns * gap;
  const where = i => {
    const reverse = i >= columns;
    const column = reverse ? 2 * columns - i - 1 : i;
    return [(column - (columns - 1) / 2) * gap, wrap && !reverse ? 3.13 : .75];
  };
  platform(draw, span - .35, 1.62);
  for (let i = 0; i < count; i++) {
    const [x, y] = where(i);
    const [nextX, nextY] = where(i + 1);
    const direction = i < columns ? 1 : -1;
    const down = y !== nextY;
    const element = draw.item(i, x, y);
    const id = `link:${i}`;
    const link = draw.part(id, x, y);
    const accent = frame.links?.includes(i) ? 0xffc04a : 0x85d8ff;
    draw.block(element, [1.84, 1.17, 1.13], [0, 0, 0], fills[stateAt(frame, i)]);
    draw.label(element, frame.values[i], [-direction * .3, 0, .57], "value", element.id, .47);
    draw.box(link, [.49, .99, .046], [.58 * direction, 0, .572], 0x172857, .022);
    draw.dot(link, [.58 * direction, 0, .606], accent);
    const tip = i === count - 1 ? .75 : .99;
    const end = down ? [0, nextY - y + .64, 0] : [nextX - x - direction * tip, 0, 0];
    const start = down ? [0, -.58, 0] : [direction * .92, 0, 0];
    draw.arrow(link, start, end, accent);
    draw.label(link, "", [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, 0], "arrow", id, .65);
  }
  const [x, y] = where(count);
  const end = draw.part("null", x, y);
  draw.block(end, [1.35, .81, .83], [0, 0, 0], 0x3d526f);
  draw.label(end, "None", [0, 0, .426], "value", "null", .30);
  const [headX, headY] = where(0);
  pointer(draw, "head", headX, headY + 1.87, headX, headY + .7);
  return { center: [0, wrap ? 2.25 : 1], span: [Math.max(5, span + .48), wrap ? 6.86 : 4.87], yaw: .20, pitch: .27 };
}

function sorting(draw, frame) {
  const { values } = frame;
  const span = values.length * 1.09;
  const floor = platform(draw, span + .33, 1.56);
  const max = Math.max(...values, 1);
  values.forEach((value, i) => {
    const height = Math.max(.08, 3.55 * value / max);
    const x = (i - (values.length - 1) / 2) * 1.09;
    const element = draw.item(i, x, 0);
    draw.block(element, [.885, height, 1.06], [0, height / 2 + .04, 0], fills[stateAt(frame, i)]);
    draw.label(element, value, [0, height + .49, 0], "bar", element.id, .34);
    draw.label(floor, i, [x, -.23, .79], "index", element.id, .20);
  });
  return { center: [0, 1.79], span: [Math.max(4, span + .86), 5.79], yaw: .21, pitch: .26 };
}

export function drawLabModel(draw, labId, frame, capacity, width) {
  if (labId === "stack") return stack(draw, frame, capacity);
  if (labId === "queue") return queue(draw, frame, capacity);
  if (labId === "linked") return linked(draw, frame, width);
  return sorting(draw, frame);
}
