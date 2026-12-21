// Dimensions are in model space. Each part has an inspectable id and a
// separate animation key so an element can change index without teleporting.
const fills = {
  block: 0x4263ce,
  active: 0x079c99,
  comparing: 0xda8323,
  sorted: 0x189458,
  platform: 0x273957,
};

export function stateAt(frame, index) {
  if (frame.comparing?.includes(index)) return "comparing";
  if (frame.sorted?.includes(index)) return "sorted";
  return frame.active?.includes(index) ? "active" : "block";
}

const light = { lit: false };
const mint = 0x53f9df;
const amber = 0xffbf52;

function platform(draw, span, depth) {
  const floor = draw.part("base", 0, 0);
  draw.box(floor, [span, .42, depth], [0, -.21, 0], fills.platform, .11, { deck: true });
  draw.box(floor, [span - .2, .08, depth - .18], [0, -.44, 0], 0x121b33, .035);
  draw.box(floor, [span - .24, .019, depth + .008], [0, -.09, 0], 0x779ccc, .009, light);
  for (const side of [-1, 1]) {
    const x = side * (span / 2 - .23);
    draw.box(floor, [.38, .13, depth - .26], [x, -.465, 0], 0x101b31, .03);
    draw.box(floor, [.18, .04, .02], [x, -.24, depth / 2], mint, .01, light);
  }
  return floor;
}

function pointer(draw, id, x, y, toX, toY, z = 0, color = mint) {
  const pin = draw.part(id, x, y, z);
  draw.arrow(pin, [0, 0, 0], [toX - x, toY - y, 0], color);
  draw.label(pin, id, [0, 0, 0], "pin", id, .22);
}

// Raised glass on the face of each cartridge. The status lamp and inset
// screen stay attached when a block leaves its housing or shifts position.
function display(draw, owner, at, width, height, active) {
  const [x, y, z] = at;
  draw.box(owner, [width, height, .048], [x, y, z], active ? 0x74e6d5 : 0x829ddb, .024);
  draw.box(owner, [width - .046, height - .046, .045], [x, y, z + .012], active ? 0x095857 : 0x172a5e, .022);
  draw.box(owner, [width - .12, .016, .008], [x, y + height / 2 - .05, z + .036],
    active ? mint : 0x839ede, .004, { ...light, opacity: .64 });
}

function stack(draw, frame, capacity) {
  const floor = platform(draw, 3.2, 2.08);
  const count = frame.values.length;
  const pitch = .77;
  const height = capacity * pitch + .06;
  for (const side of [-1, 1]) {
    // Tinted sides and hollow corner tubes make the free slots visible.
    draw.box(floor, [.028, height, 1.72], [side * 1.41, height / 2, 0], 0x94caff, .01, { opacity: .145 });
    for (const z of [-.87, .87]) {
      draw.box(floor, [.075, height, .075], [side * 1.41, height / 2, z], 0x7792b9, .035);
      draw.box(floor, [.16, .16, .16], [side * 1.41, .075, z], 0x394d7b, .033);
    }
    draw.box(floor, [.16, .105, 1.91], [side * 1.41, height, 0], 0x8195b8, .04);
    draw.box(floor, [.052, .014, 1.59], [side * 1.41, height + .055, 0], mint, .006, light);
    for (let i = 0; i < capacity; i++) {
      draw.box(floor, [.082, .23, .022], [side * 1.41, (i + .5) * pitch, .91],
        frame.active.includes(i) ? mint : i < count ? 0x8ba9ff : 0x294363, .01, light);
    }
  }
  for (let i = 0; i < capacity; i++) {
    const y = (i + .5) * pitch;
    draw.label(floor, i, [-1.77, y, .86], "index", i < count ? `item:${i}` : `slot:${i}`, .21);
    if (i >= count) continue;
    const element = draw.item(i, 0, y);
    const active = frame.active.includes(i);
    draw.block(element, [2.57, .666, 1.56], [0, 0, 0], fills[stateAt(frame, i)]);
    display(draw, element, [0, 0, .78], 1.27, .51, active);
    draw.box(element, [2.28, .042, 1.32], [0, .334, 0], active ? 0x08777e : 0x2c458f, .021);
    for (let j = 0; j < 4; j++) {
      draw.box(element, [.045, .26, .022], [.81 + .085 * j, 0, .778], 0x132e5b, .01);
    }
    draw.dot(element, [-.93, 0, .778], active ? mint : 0x89b4ff, .059);
    draw.label(element, frame.values[i], [0, 0, .82], "value", element.id, .34);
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
  for (const z of [-.8, .8]) {
    draw.box(floor, [span, .105, .092], [0, .045, z], 0x8398b9, .04);
    draw.box(floor, [span - .16, .014, .025], [0, .097, z], 0x9abcef, .006, light);
  }
  for (let i = 0; i < capacity; i++) {
    const x = center(i);
    const id = i < count ? `item:${i}` : `slot:${i}`;
    draw.label(floor, i, [x, -.23, .93], "index", id, .21);
    const slot = draw.part(id, x, .02);
    draw.box(slot, [1.24, .07, 1.4], [0, 0, 0], 0x0d1933, .03);
    if (i >= count) {
      for (let j = -2; j <= 2; j++) {
        draw.roller(slot, [j * .23, .045, 0]);
      }
    }
    draw.box(slot, [.82, .04, .028], [0, .023, .87],
      frame.active.includes(i) ? mint : i < count ? 0x88a7f8 : 0x2b3f64, .012, light);
    if (i >= count) continue;
    const element = draw.item(i, x, .79);
    const active = frame.active.includes(i);
    draw.block(element, [1.12, 1.22, 1.31], [0, 0, 0], fills[stateAt(frame, i)]);
    draw.box(element, [1.135, .12, 1.325], [0, .368, 0], active ? 0x075759 : 0x1e326c, .05);
    draw.box(element, [1.03, .073, 1.22], [0, -.625, 0], 0x182749, .033);
    display(draw, element, [0, -.1, .655], .91, .67, active);
    draw.box(element, [.52, .037, .02], [0, .368, .668], active ? mint : 0x8ab0ff, .01, light);
    draw.label(element, frame.values[i], [0, -.1, .7], "value", id, .4);
  }
  const near = count <= 2;
  const rear = count ? count - 1 : capacity - 1;
  const offset = count === 1 ? 1.16 : count === 2 ? .46 : 0;
  const tip = count ? 1.48 : .16;
  pointer(draw, "front", center(0) - offset, tip + 1.12, center(0) - offset * .29, tip);
  pointer(draw, "rear", center(rear) + offset, tip + 1.12, center(rear) + offset * .29, tip);
  return { center: [near ? -.44 : 0, .94], span: [span + (near ? 2.5 : 1.22), 4.85], yaw: .28, pitch: .34 };
}

function linked(draw, frame, width, sentinel) {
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
  const floor = platform(draw, span - .35, 1.62);
  if (wrap) draw.box(floor, [span - .47, .17, 1.45], [0, 2.39, 0], fills.platform, .075);
  for (let i = 0; i < count; i++) {
    const [x, y] = where(i);
    const [nextX, nextY] = where(i + 1);
    const direction = i < columns ? 1 : -1;
    const down = y !== nextY;
    const element = draw.item(i, x, y);
    const id = `link:${i}`;
    const link = draw.part(id, x, y, 0, "next:" + frame.ids[i]);
    const active = frame.active.includes(i);
    const accent = frame.links?.includes(i) ? amber : i < frame.visited ? mint : 0x85d8ff;
    draw.block(element, [1.84, 1.17, 1.13], [0, 0, 0], !active && i < frame.visited ? 0x236274 : fills[stateAt(frame, i)]);
    draw.box(element, [1.66, .13, 1.06], [0, -.622, 0], 0x16223b, .052);
    display(draw, element, [-direction * .3, 0, .565], 1.02, .84, active);
    draw.label(element, frame.values[i], [-direction * .3, 0, .61], "value", element.id, .45);
    draw.box(link, [.49, .93, .057], [.58 * direction, 0, .572], 0x0c1b3c, .026);
    draw.dot(link, [.58 * direction, 0, .606], accent, .136);
    draw.box(link, [.28, .033, .02], [.58 * direction, .294, .612], accent, .01, light);
    draw.box(link, [.28, .033, .02], [.58 * direction, -.294, .612], accent, .01, light);
    const tip = i === count - 1 ? .75 : .99;
    const end = down ? [0, nextY - y + .64, .8] : [nextX - x - direction * tip, 0, 0];
    const start = down ? [0, -.58, .8] : [direction * .92, 0, 0];
    draw.arrow(link, start, end, accent);
    draw.label(link, "", [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, start[2]], "arrow", id, .65);
  }
  const [x, y] = where(count);
  const end = draw.part("null", x, y);
  draw.block(end, [1.35, .81, .83], [0, 0, 0], 0x3d526f);
  draw.label(end, sentinel, [0, 0, .426], "value", "null", .30);
  const [headX, headY] = where(0);
  const walking = frame.operation === "traverse";
  pointer(draw, "head", headX - (wrap && walking ? .62 : 0), headY + 1.87, headX - .12, headY + .7);
  if (walking) {
    if (frame.cursor != null) {
      const [cx, cy] = where(frame.cursor);
      const upper = wrap && frame.cursor < columns;
      // Keep both pointers visible when they refer to the same node.
      const shift = upper && frame.cursor === 0 ? 2.05 : 0;
      pointer(draw, "current", cx + shift, upper ? cy + 1.87 : -1.18,
        cx + shift * .19, cy + (upper ? .7 : -.58), upper ? 0 : .91, amber);
    }
    return { center: [0, wrap ? 1.67 : .75], span: [Math.max(5, span + .82), wrap ? 7.67 : 5.25], yaw: .2, pitch: .24 };
  }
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

export function drawLabModel(draw, labId, frame, capacity, width, sentinel = "None") {
  if (labId === "stack") return stack(draw, frame, capacity);
  if (labId === "queue") return queue(draw, frame, capacity);
  if (labId === "linked") return linked(draw, frame, width, sentinel);
  return sorting(draw, frame);
}
