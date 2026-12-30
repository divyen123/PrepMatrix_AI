import { cargo, carriage, conveyor, gantry, rail, suitcase } from "./labWorld.js";

// Dimensions are in model space. Each part has an inspectable id and a
// separate animation key so an element can change index without teleporting.
const fills = {
  block: 0x476cde,
  active: 0x00b5a0,
  dim: 0x344763,
  comparing: 0xda8323,
  sorted: 0x189458,
  platform: 0x273957,
};

export function stateAt(frame, index) {
  if (frame.dim?.includes(index)) return "dim";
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
    draw.label(floor, i, [draw.world ? -2.79 : -1.77, y, .86], "index", i < count ? `item:${i}` : `slot:${i}`, .21);
    if (i >= count) {
      const slot = draw.part("slot:" + i, 0, y);
      draw.box(slot, [2.6, .68, 1.51], [0, 0, 0], 0x74bdd8, .052, { opacity: .035 });
      continue;
    }
    const element = draw.item(i, 0, y);
    const active = frame.active.includes(i);
    draw.block(element, [2.57, .666, 1.56], [0, 0, 0], fills[stateAt(frame, i)]);
    if (draw.world) cargo(draw, element, active);
    display(draw, element, [0, 0, .78], 1.27, .51, active);
    draw.box(element, [2.28, .042, 1.32], [0, .334, 0], active ? 0x08777e : 0x2c458f, .021);
    for (let j = 0; j < 4; j++) {
      draw.box(element, [.045, .26, .022], [.81 + .085 * j, 0, .778], 0x132e5b, .01);
    }
    draw.dot(element, [-.93, 0, .778], active ? mint : 0x89b4ff, .059);
    draw.label(element, frame.values[i], [0, 0, .82], "value", element.id, .34);
  }
  const top = (Math.max(1, count) - .5) * pitch;
  pointer(draw, "top", draw.world ? 3.18 : 2.62, top, 1.45, top, .2);
  if (draw.world) return gantry(draw, floor, pitch * count, height);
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
    if (draw.world) suitcase(draw, element);
    draw.box(element, [1.135, .12, 1.325], [0, .368, 0], active ? 0x075759 : 0x1e326c, .05);
    draw.box(element, [1.03, .073, 1.22], [0, -.625, 0], 0x182749, .033);
    display(draw, element, [0, -.1, .655], .91, .67, active);
    draw.box(element, [.52, .037, .02], [0, .368, .668], active ? mint : 0x8ab0ff, .01, light);
    draw.label(element, frame.values[i], [0, -.1, .7], "value", id, .4);
  }
  const near = count <= 2;
  const rear = count ? count - 1 : capacity - 1;
  const offset = count === 1 ? 1.16 : count === 2 ? .46 : 0;
  const tip = count ? (draw.world ? 1.69 : 1.48) : .16;
  pointer(draw, "front", center(0) - offset, tip + 1.12, center(0) - offset * .29, tip);
  pointer(draw, "rear", center(rear) + offset, tip + 1.12, center(rear) + offset * .29, tip);
  return { center: [near ? -.44 : 0, 1.04], span: [span + (near ? 2.5 : 1.22), 5.12], yaw: .28, pitch: .34 };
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
  if (draw.world) {
    rail(draw, floor, span - .56, .04);
    if (wrap) rail(draw, floor, span - .56, 2.49);
  }
  for (let i = 0; i < count; i++) {
    const [x, y] = where(i);
    const next = frame.next ? frame.next[i] ?? count : i + 1;
    const [nextX, nextY] = where(next);
    const direction = i < columns ? 1 : -1;
    const down = y !== nextY;
    const element = draw.item(i, x, y);
    const id = `link:${i}`;
    const link = draw.part(id, x, y, 0, "next:" + frame.ids[i]);
    const active = frame.active.includes(i);
    const accent = frame.dim?.includes(i) ? 0x6b7fa5 : frame.links?.includes(i) ? amber : frame.next || i < frame.visited ? mint : 0x85d8ff;
    draw.block(element, [1.84, 1.17, 1.13], [0, 0, 0], !active && i < frame.visited ? 0x236274 : fills[stateAt(frame, i)]);
    if (draw.world) carriage(draw, element, active);
    draw.box(element, [1.66, .13, 1.06], [0, -.622, 0], 0x16223b, .052);
    display(draw, element, [-direction * .3, 0, .565], 1.02, .84, active);
    draw.label(element, frame.values[i], [-direction * .3, 0, .61], "value", element.id, .45);
    draw.box(link, [.49, .93, .057], [.58 * direction, 0, .572], 0x0c1b3c, .026);
    draw.dot(link, [.58 * direction, 0, .606], accent, .136);
    draw.box(link, [.28, .033, .02], [.58 * direction, .294, .612], accent, .01, light);
    draw.box(link, [.28, .033, .02], [.58 * direction, -.294, .612], accent, .01, light);
    if (next !== i + 1) {
      // Route a bypass above its row. An unconnected outlet has no cable.
      if (next !== count) draw.cable(link, nextX - x, nextY - y, accent, direction);
      draw.label(link, "", [.58 * direction, 0, .606], "arrow", id, .65);
      continue;
    }
    const tip = next === count ? .75 : .99;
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

// Jobs sit in independent sockets. Unlike a FIFO queue there is no front job.
function processor(draw, frame, capacity) {
  const floor = platform(draw, 9.7, 3.12);
  draw.box(floor, [9.48, .085, 2.93], [0, .04, 0], 0x105055, .04);
  for (let i = 0; i < capacity; i++) {
    const x = (i - (capacity - 1) / 2) * 1.51;
    draw.box(floor, [1.38, .15, 1.45], [x, .14, .22], 0x111e30, .05);
    if (draw.world) {
      for (let j = -2; j <= 2; j++) {
        draw.box(floor, [.066, .036, 2.67], [x + j * .2, .095, 0], 0x4ca6a0, .016);
        draw.box(floor, [.102, .077, .29], [x + j * .2, .204, .97], amber, .023);
        draw.box(floor, [.105, .14, .105], [x + j * .2, .14, -1.17], 0x8fbcdb, .02);
      }
      draw.box(floor, [.95, .17, .36], [x, .16, -.85], 0x1e293c, .054);
      draw.box(floor, [.53, .033, .08], [x, .251, -.85], frame.values[i] ? 0x68c3ff : mint, .015, light);
    }
    if (!frame.values[i]) continue;
    const chip = draw.item(i, x, .79);
    draw.block(chip, [1.26, 1.05, 1.19], [0, 0, .22], 0x3764ba);
    display(draw, chip, [0, 0, .82], 1.06, .8, false);
    draw.label(chip, frame.values[i], [0, 0, .88], "value", chip.id, .47);
    if (draw.world) {
      for (let j = -2; j <= 2; j++) draw.box(chip, [.132, .26, 1.05], [j * .232, .61, .22], 0x92b2d4, .037);
    }
  }
  const cpu = draw.part("CPU", 0, 2.68);
  draw.block(cpu, [2.15, 1.24, 1.67], [0, 0, 0], 0x008f88);
  if (draw.world) {
    for (let i = -3; i <= 3; i++) {
      draw.box(cpu, [2.53, .11, .102], [0, -.33, i * .2], amber, .035);
    }
  }
  draw.label(cpu, frame.output.at(-1) ? frame.output.at(-1) + " ms" : "CPU", [0, 0, .85], "pin", "CPU", .25);
  return { center: [0, 1.32], span: [10.84, 5.86], yaw: .24, pitch: .41 };
}

// A lane boundary is part of the snapshot. Keep a single 3D scene so a
// transferred crate or a diverted bag retains its identity while moving.
function freight(draw, frame, capacity, stack) {
  const { values, split } = frame;
  const count = Math.max(split, values.length - split, Math.ceil(capacity / 2));
  const span = stack ? 10.8 : count * 1.48 + 2.4;
  const height = stack ? count * .82 + 1.8 : 5.5;
  const floor = platform(draw, span, 2.25);
  for (let lane = 0; lane < 2; lane++) {
    const begin = lane ? split : 0, end = lane ? values.length : split;
    const label = lane ? "B" : "A";
    const center = (lane ? 1 : -1) * 2.53;
    const beltY = lane ? .05 : 2.75;
    if (stack) {
      for (const side of [-1, 1]) {
        const x = center + 1.68 * side;
        draw.box(floor, [.24, height, .48], [x, height / 2, -.46], 0xb98036, .055);
        draw.box(floor, [.09, height - .16, .06], [x, height / 2, -.205], 0x3a506c, .02);
        for (let j = 0; j < count; j++) {
          draw.box(floor, [.16, .12, .1], [x, j * .82 + .4, -.16], j < end - begin ? mint : 0x486180, .02);
        }
      }
      draw.box(floor, [3.85, .29, .94], [center, height, -.4], 0xf3a539, .07);
      draw.label(floor, "Tower " + label, [center, height, .12], "pin", "lane:" + lane, .26);
      const lift = (end - begin) * .82 + .37;
      draw.box(floor, [2.17, .18, 1.44], [center, lift, 0], 0x6485a7, .045);
      for (const dx of [-.88,.88]) {
        draw.box(floor, [.08, height - lift, .1], [center + dx, (lift + height)/2, -.24], 0x89aacb, .025);
        draw.box(floor, [.18, .16, 1.48], [center + dx, lift - .07, 0], mint, .03, light);
      }
    } else {
      const belt = draw.part("lane:" + lane, 0, beltY);
      conveyor(draw, belt, span - .62);
      draw.label(belt, label + " · Front", [-span / 2 + 1.55, 2.04, 0], "pin", belt.id, .22);
      draw.label(belt, "Rear", [span / 2 - 1.32, 2.04, 0], "pin", "rear:" + lane, .22);
    }
    for (let i = begin; i < end; i++) {
      const index = i - begin;
      const item = draw.item(i, stack ? center : -span / 2 + 1.75 + index * 1.48,
        stack ? .43 + index * .82 : beltY + .85);
      const active = frame.active.includes(i);
      const color = active ? fills.active : lane ? 0x6954b9 : fills.block;
      draw.block(item, stack ? [2.57,.68,1.56] : [1.12,1.22,1.31], [0,0,0], color);
      if (stack) cargo(draw, item, active);
      else suitcase(draw, item);
      display(draw, item, [0,0,stack ? .78 : .66], stack ? 1.39 : .91, stack ? .53 : .72, active);
      draw.label(item, values[i], [0,0,stack ? .83 : .71], "value", item.id, stack ? .37 : .44);
    }
  }
  return { center: [0, height / 2], span: [span + .75, height + 1.62], yaw: .17, pitch: stack ? .13 : .24 };
}

function stations(draw, frame) {
  const { values, next, order, circular } = frame;
  const n = values.length;
  const radius = Math.max(4.2, n * .49);
  const radiusX = radius * (n > 16 ? 1.86 : 1.45);
  const positions = values.map(v => {
    const rank = order.indexOf(v);
    const angle = circular ? 2 * Math.PI * rank / n : -.78 * Math.PI + 1.56 * Math.PI * rank / (n - 1);
    return [radiusX * Math.sin(angle), radius * Math.cos(angle)];
  });
  const floor = platform(draw, radiusX * 2 + 2, 1.95);
  floor.start.y = floor.end.y = -radius - 1.25;
  const end = draw.part("null", 0, circular ? 0 : -.62 * radius);
  draw.block(end, [1.9, .9, .85], [0,0,0], 0x384d6b);
  draw.label(end, "null", [0,0,.46], "value", "null", .35);
  positions.forEach(([x,y], i) => {
    const active = frame.active.includes(i);
    const element = draw.item(i, x, y);
    draw.block(element, [1.84,1.17,1.13], [0,0,0], fills[stateAt(frame,i)]);
    carriage(draw, element, active);
    display(draw, element, [0,0,.565], 1.35, .85, active);
    draw.label(element, values[i], [0,0,.62], "value", element.id, .47);
    if (!i) draw.label(element, "Head", [0,1.33,0], "pin", element.id, .26);
    const link = draw.part("link:" + i, x, y);
    if (next[i] == null && order.at(-1) !== values[i]) {
      draw.dot(link, [.85,.42,.59], amber, .15);
      return;
    }
    const [tx, ty] = positions[next[i]] ?? [0, end.end.y];
    const dx = tx - x, dy = ty - y, length = Math.hypot(dx, dy);
    const gap = Math.min(1.08, (length - .39) / 2);
    const a = gap / length;
    const correct = (values[next[i]] ?? null) === (order[order.indexOf(values[i]) + 1] ?? (circular ? order[0] : null));
    const bend = correct || next[i] == null ? 0 : .19;
    const mid = [dx/2 - (x+tx)*bend, dy/2 - (y+ty)*bend, -.08];
    draw.arrow(link, [dx*a,dy*a,-.08], [dx*(1-a),dy*(1-a),-.08],
      correct ? (active ? mint : 0x648ec2) : amber, bend ? mid : null);
    draw.label(link, "", [(dx/2+mid[0])/2,(dy/2+mid[1])/2,-.08], "arrow", link.id, .55);
  });
  return { center: [0,.32], span: [radiusX*2+3.45,radius*2+4.2], yaw: .1, pitch: .14 };
}

export function recordColumns(cpu, capacity) {
  if (cpu) return capacity > 12 ? 5 : 4;
  const columns = Math.min(9, Math.ceil(Math.sqrt(capacity * 1.4)));
  return Math.ceil(capacity / Math.ceil(capacity / columns));
}

function records(draw, frame, capacity, width) {
  const cpu = !!frame.jobs;
  const columns = frame.algorithm && cpu && (width < 560 || capacity === 6 || capacity === 9)
    ? (capacity === 4 ? 2 : 3) : recordColumns(cpu, capacity);
  const rows = Math.ceil(capacity / columns);
  const gap = cpu ? 3.12 : 1.65;
  const pitch = cpu ? 2.23 : 1.68;
  const span = columns * gap, height = rows * pitch;
  const base = platform(draw, span + .54, 1.72);
  draw.box(base, [span+.34,height,.18], [0,height/2,-.65], cpu ? 0x104450 : 0x142742, .08);
  const position = slot => [(slot % columns - (columns - 1) / 2) * gap, height - (Math.floor(slot / columns) + .5) * pitch];
  if (draw.world) {
    // Recessed sockets remain in place as jobs run and leave the board.
    for (let slot = 0; slot < capacity; slot++) {
      const [x,y] = position(slot);
      draw.box(base,[gap-.09,pitch-.11,.09],[x,y,-.535],0x071321,.045);
      if (cpu) {
        draw.box(base,[2.56,1.61,.07],[x,y,-.47],0x143444,.06);
        for (const sign of [-1,1]) {
          draw.box(base,[.037,1.38,.018],[x+sign*1.04,y,-.43],0x287582,.008);
          draw.box(base,[.09,.87,.02],[x+sign*.77,y,-.43],0x226065,.008);
          draw.dot(base,[x+sign*1.35,y-.84,-.465],0x70c6c3,.045);
        }
      }
    }
  }
  if (cpu) {
    const socket = draw.part("CPU", 0, height+.9);
    draw.block(socket, [3.5,.86,1.05], [0,0,0], 0x007f7c);
    for (const side of [-1,1]) {
      for (const y of [-.24,0,.24]) draw.box(socket,[.35,.09,.5],[side*1.86,y,0],amber,.03);
      draw.box(socket,[.06,.62,.03],[side*1.61,0,.53],mint,.025,light);
    }
    draw.label(socket, "CPU · " + frame.clock + " ms", [0,0,.56], "pin", socket.id,.26);
  } else if (frame.algorithm && frame.results?.length) {
    const index = frame.probe ?? frame.results.at(-1);
    const [x,y] = position(index);
    const scanner = draw.part("item:" + index,x,y,.56,"scanner");
    const color = frame.probe == null ? mint : amber;
    draw.box(scanner,[gap-.12,.055,.09],[0,.56,0],color,.02,light);
    draw.box(scanner,[gap-.15,.32,.018],[0,.42,0],color,.006,{...light,opacity:.15});
    for (const side of [-1,1]) draw.box(scanner,[.06,.29,.1],[side*(gap-.16)/2,.48,.025],color,.02,light);
  }
  frame.values.forEach((value,i) => {
    const slot = cpu ? value - 1 : i;
    const [x,y] = position(slot);
    const item = draw.item(i, x, y);
    const job = frame.jobs?.[value];
    const active = cpu ? job.release <= frame.clock : i === frame.probe;
    const color = frame.dispatch === value ? fills.comparing :
      active ? fills.active : fills[stateAt(frame,i)];
    draw.block(item, [gap - .25,pitch - .37,.99], [0,0,0], color);
    if (cpu) {
      for (const dx of [-.94,-.5,0,.5,.94]) {
        draw.box(item,[.13,.17,.55],[dx,.97,0],0xecac50,.028);
        draw.box(item,[.13,.17,.55],[dx,-.97,0],0xecac50,.028);
      }
      const left = job.remaining ?? job.burst;
      const bar = 2.24 * left / job.burst;
      draw.box(item,[2.38,.12,.03],[0,-.7,.5],0x102438,.03);
      draw.box(item,[bar,.066,.028],[bar/2-1.12,-.7,.522],active ? mint : 0x8094bc,.02,light);
      draw.label(item, "J" + value + " · " + left + " ms", [0,.37,.52], "value", item.id,.31);
      const priority = frame.variant === 1 || frame.algorithm === "priority";
      const due = [2,3,5].includes(frame.variant) || frame.algorithm === "edf";
      draw.label(item, "t" + job.release + (priority ? " · P" + job.priority : due ? " · d" + job.deadline : ""),
        [0,-.22,.52], "index", item.id,.25);
    } else {
      if (draw.world) {
        draw.box(item,[1.22,.58,.04],[0,.2,.5],active ? 0x075952 : 0x172d55,.04);
        draw.dot(item,[.51,-.43,.513],active ? amber : 0x91bddc,.041);
      }
      draw.label(item, value, [0,.2,.52], "value", item.id,.38);
      draw.label(item, "[" + i + "]", [0,-.32,.52], "index", item.id,.23);
    }
  });
  return { center: [0, height/2 + (cpu ? .5 : 0)], span: [span+1.4, height+(cpu ? 2.6 : 1.4)], yaw: .1, pitch: .13 };
}

function sorting(draw, frame) {
  const { values } = frame;
  const span = values.length * 1.09;
  const floor = platform(draw, span + .33, 1.56);
  if (draw.world) conveyor(draw, floor, span + .33);
  frame.runs?.forEach(([a,b], lane) => {
    const x = (a + b - values.length + 1) * .545;
    draw.box(floor,[(b-a+1)*1.09-.1,.06,.057],[x,-.035,.81],lane ? amber : mint,.02,light);
  });
  const max = Math.max(...values, 1);
  values.forEach((value, i) => {
    const height = Math.max(.08, 3.55 * value / max);
    const x = (i - (values.length - 1) / 2) * 1.09;
    const element = draw.item(i, x, 0);
    const mark = frame.marks?.[i];
    const warm = ["Pivot","Key","R","Fill"].includes(mark);
    const color = warm ? fills.comparing : fills[stateAt(frame, i)];
    draw.block(element, [.885, height, 1.06], [0, height / 2 + .04, 0], color);
    if (draw.world) {
      draw.box(element, [.82, .049, 1], [0, height + .045, 0], warm ? amber : mark ? mint : 0xa1cafa, .023);
      draw.box(element,[.82,.069,1.075],[0,.092,0],0x223659,.025);
      if (mark) draw.box(element,[.44,.067,.035],[0,.2,.54],warm ? amber : mint,.015,light);
      for (let tick = .37; tick < height; tick += .4) {
        draw.box(element, [.17, .026, .022], [-.252, tick, .531], 0xaccdfa, .009, light);
      }
    }
    draw.label(element, value, [0, height + .49, 0], "bar", element.id, .34);
    if (mark) draw.label(element,mark,[0,height+1,0],warm ? "mark-gold" : "mark",element.id,.21);
    draw.label(floor, i, [x, -.23, .79], "index", element.id, .20);
  });
  return { center: [0, frame.algorithm ? 2.07 : 1.79], span: [Math.max(4, span + .86), frame.algorithm ? 6.2 : 5.79], yaw: frame.algorithm ? .14 : .21, pitch: .26 };
}

export function drawLabModel(draw, labId, frame, capacity, width, sentinel = "None") {
  if (frame.split != null) return freight(draw, frame, capacity, labId === "stack");
  if (frame.order) return stations(draw, frame);
  if (frame.jobs || frame.results) return records(draw, frame, capacity, width);
  if (labId === "stack") return stack(draw, frame, capacity);
  if (labId === "queue") return queue(draw, frame, capacity);
  if (labId === "linked") return linked(draw, frame, width, sentinel);
  if (labId === "cpu") return processor(draw, frame, capacity);
  return sorting(draw, frame);
}
