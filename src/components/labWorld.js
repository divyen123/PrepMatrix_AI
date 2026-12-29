// Small mechanical assemblies share the renderer's geometry and material cache.
// All pieces use the same moving parent as their associated value or pointer.
const metal = 0x425a7c, dark = 0x152541, brass = 0xfaa434;
const led = { lit: false };
const mint = 0x5effda;
const white = 0xe1edf9;

export function gantry(draw, floor, top, height) {
  const roof = height + 1.41;
  for (const side of [-1, 1]) {
    const x = side * 2.18;
    draw.box(floor, [.92, .4, 1.94], [x, -.29, 0], dark, .08);
    draw.box(floor, [.71, .18, 1.7], [x, -.04, 0], metal, .04);
    draw.box(floor, [.39, roof, .54], [x, roof / 2, -.53], brass, .056);
    draw.box(floor, [.19, roof - .44, .04], [x, roof / 2, -.25], dark, .018);
    for (let i = 0; i < 8; i++) {
      draw.box(floor, [.19, .09, .08], [x, .49 + .72 * i, -.235], metal, .02);
    }
    draw.box(floor, [.62, .37, .73], [x, roof, -.53], dark, .047);
    draw.box(floor, [.27, .065, .025], [x, roof, -.15], mint, .015, led);
  }
  draw.box(floor, [4.85, .37, .48], [0, roof, -.54], brass, .044);
  draw.box(floor, [3.86, .057, .39], [0, roof - .24, -.53], metal, .018);
  draw.box(floor, [1.31, .56, .97], [0, roof, -.28], dark, .094);
  draw.box(floor, [.99, .21, .028], [0, roof, .22], metal, .012);
  for (let i = -2; i <= 2; i++) draw.dot(floor, [i * .17, roof, .245], i < 1 ? mint : white, .045);
  const y = Math.min(roof - .58, top + .58);
  const clamp = draw.part("hoist", 0, y);
  draw.box(clamp, [2.1, .2, 1.24], [0, 0, 0], brass, .04);
  for (const side of [-1, 1]) {
    const x = side * .88;
    draw.box(clamp, [.31, .3, 1.29], [x, -.068, 0], dark, .04);
    draw.box(clamp, [.21, .038, 1.08], [x, -.228, 0], mint, .015, led);
    const length = roof - y - .22;
    draw.box(floor, [.045, length, .045], [side * .41, y + length / 2, -.34], 0xb5ccdd, .014);
  }
  return { center: [.21, roof / 2], span: [7.4, roof + 1.66], yaw: .44, pitch: .24 };
}

export function cargo(draw, element, active) {
  for (const side of [-1, 1]) {
    for (let j = -2; j <= 2; j++) {
      draw.box(element, [.07, .47, .093], [side * 1.284, 0, .242 * j], active ? 0x197e87 : 0x324d9c, .032);
    }
    draw.box(element, [.13, .56, 1.56], [side * 1.175, 0, .018], brass, .024);
  }
}

export function suitcase(draw, element) {
  for (const side of [-1, 1]) {
    draw.box(element, [.085, .19, .12], [side * .23, .67, 0], metal, .028);
    draw.box(element, [.068, 1.04, 1.34], [side * .478, .032, 0], brass, .03);
  }
  draw.box(element, [.56, .11, .165], [0, .785, 0], dark, .034);
  draw.box(element, [.26, .28, .045], [.293, .343, .689], white, .017);
  for (let i = 0; i < 3; i++) draw.box(element, [.15, .022, .015], [.293, .291 + .05 * i, .719], dark, .007);
}

export function rail(draw, owner, span, y) {
  for (const z of [-.47, .47]) {
    draw.box(owner, [span, .072, .1], [0, y, z], 0x89abcb, .028);
  }
  for (let x = -span / 2 + .28; x < span / 2; x += .59) {
    draw.box(owner, [.27, .08, 1.27], [x, y - .058, 0], 0x152440, .02);
  }
}

export function carriage(draw, element, active) {
  draw.box(element, [1.81, .14, 1.04], [0, .609, 0], active ? 0x8ef7e4 : 0xbedcfc, .069);
  draw.box(element, [1.04, .09, .56], [0, .701, 0], metal, .043);
  for (const side of [-1, 1]) {
    const x = side * .56;
    draw.dot(element, [x, -.59, .431], dark, .228);
    draw.dot(element, [x, -.59, .565], 0x94c6ef, .117);
    draw.dot(element, [x, -.59, .653], dark, .045);
  }
  draw.box(element, [1.64, .063, .07], [0, -.477, .539], brass, .024);
}

export function conveyor(draw, owner, span) {
  for (const side of [-1, 1]) {
    draw.box(owner, [span, .097, .08], [0, -.014, side * .72], metal, .03);
    draw.box(owner, [.26, .35, 1.56], [side * (span / 2 - .15), -.145, 0], brass, .038);
    draw.dot(owner, [side * (span / 2 - .15), -.145, .789], dark, .064);
  }
  for (let i = .34; i < span - .22; i += .23) draw.roller(owner, [-span / 2 + i, -.03, 0]);
}
