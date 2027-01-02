// A small calculator for formulas that arrive from the AI. An expression is
// parsed into a plain tree and worked out here; it is never run as code.

const MAX_LENGTH = 180;
const MAX_TOKENS = 140;
const MAX_DEPTH = 24;

const FUNCTIONS = new Map([
  ["sqrt", { arity: 1, run: Math.sqrt }],
  ["abs", { arity: 1, run: Math.abs }],
  ["sin", { arity: 1, run: Math.sin }],
  ["cos", { arity: 1, run: Math.cos }],
  ["tan", { arity: 1, run: Math.tan }],
  ["asin", { arity: 1, run: Math.asin }],
  ["acos", { arity: 1, run: Math.acos }],
  ["atan", { arity: 1, run: Math.atan }],
  ["exp", { arity: 1, run: Math.exp }],
  ["ln", { arity: 1, run: Math.log }],
  ["log", { arity: 1, run: Math.log10 }],
  ["round", { arity: 1, run: Math.round }],
  ["floor", { arity: 1, run: Math.floor }],
  ["ceil", { arity: 1, run: Math.ceil }],
  ["min", { arity: 2, run: Math.min }],
  ["max", { arity: 2, run: Math.max }],
]);
const CONSTANTS = new Map([["pi", Math.PI], ["e", Math.E]]);

const GREEK = new Set([
  "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu",
  "nu", "xi", "pi", "rho", "sigma", "tau", "phi", "chi", "psi", "omega",
  "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Phi", "Psi", "Omega",
]);

function tidy(source) {
  return String(source ?? "")
    .replace(/[×·⋅∗]/gu, "*")
    .replace(/\*\*/gu, "^")
    .replace(/÷/gu, "/")
    .replace(/[−–]/gu, "-")
    .replace(/²/gu, "^2")
    .replace(/³/gu, "^3")
    .replace(/π/gu, "pi")
    .replace(/√\s*(?=\()/gu, "sqrt");
}

/** The expression with names that never change written as numbers: "0.5 * g * t^2" becomes "0.5 * 9.81 * t^2". */
export function writeInConstants(expression, constants) {
  return tidy(expression).replace(/(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*/gu, (part, offset, text) => {
    if (!Object.hasOwn(constants, part)) return part;
    const value = String(constants[part]);
    // "2g" must not turn into the number 29.81.
    return value.startsWith("-") || /[\p{L}\p{N}_.)]\s*$/u.test(text.slice(0, offset)) ? `(${value})` : value;
  });
}

function tokenize(source) {
  const text = tidy(source);
  if (!text.trim() || text.length > MAX_LENGTH) throw new SyntaxError("Formula length");
  const tokens = [];
  for (let index = 0; index < text.length;) {
    const rest = text.slice(index);
    const space = rest.match(/^\s+/u);
    if (space) {
      index += space[0].length;
      continue;
    }
    const number = rest.match(/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/u);
    const name = number ? null : rest.match(/^\p{L}[\p{L}\p{N}_]*/u);
    if (number) tokens.push({ type: "number", value: Number(number[0]) });
    else if (name) tokens.push({ type: "name", value: name[0] });
    else if ("+-*/^(),".includes(rest[0])) tokens.push({ type: rest[0] });
    else throw new SyntaxError("Formula character");
    index += number?.[0].length || name?.[0].length || 1;
    if (tokens.length > MAX_TOKENS) throw new SyntaxError("Formula size");
  }
  return tokens;
}

function parseTokens(tokens) {
  let position = 0;
  let depth = 0;
  const peek = () => tokens[position]?.type;
  const take = (type) => {
    if (peek() !== type) throw new SyntaxError(`Formula expected ${type}`);
    return tokens[position++];
  };
  const nested = (read) => {
    depth += 1;
    if (depth > MAX_DEPTH) throw new SyntaxError("Formula depth");
    const node = read();
    depth -= 1;
    return node;
  };

  const sum = () => nested(() => {
    let node = product();
    while (peek() === "+" || peek() === "-") {
      node = { type: "binary", operator: take(peek()).type, left: node, right: product() };
    }
    return node;
  });
  function product() {
    let node = signed();
    for (;;) {
      if (peek() === "*" || peek() === "/") {
        node = { type: "binary", operator: take(peek()).type, left: node, right: signed() };
      } else if (["number", "name", "("].includes(peek())) {
        // "2v" and "2(a + b)" mean multiplication, as they do on paper.
        node = { type: "binary", operator: "*", left: node, right: power() };
      } else return node;
    }
  }
  function signed() {
    if (peek() === "-") {
      take("-");
      return nested(() => ({ type: "negate", value: signed() }));
    }
    if (peek() === "+") {
      take("+");
      return nested(signed);
    }
    return power();
  }
  function power() {
    const base = primary();
    if (peek() !== "^") return base;
    take("^");
    return nested(() => ({ type: "binary", operator: "^", left: base, right: signed() }));
  }
  function primary() {
    if (peek() === "number") return { type: "number", value: take("number").value };
    if (peek() === "(") {
      take("(");
      const node = sum();
      take(")");
      return node;
    }
    const name = take("name").value;
    const known = FUNCTIONS.get(name);
    if (!known) return { type: "symbol", name };
    take("(");
    const args = [sum()];
    while (peek() === ",") {
      take(",");
      args.push(sum());
    }
    take(")");
    if (args.length !== known.arity) throw new SyntaxError("Formula arguments");
    return { type: "call", name, args };
  }

  const tree = sum();
  if (position !== tokens.length) throw new SyntaxError("Formula ending");
  return tree;
}

/** The formula as a tree, or null when it is not one this calculator understands. */
export function parseFormula(source) {
  try {
    return parseTokens(tokenize(source));
  } catch {
    return null;
  }
}

export function isFormulaSymbol(name) {
  return typeof name === "string"
    && name.length <= 24
    && /^\p{L}[\p{L}\p{N}_]*$/u.test(name)
    && !FUNCTIONS.has(name)
    && name !== "pi";
}

function children(node) {
  if (node.type === "binary") return [node.left, node.right];
  if (node.type === "negate") return [node.value];
  return node.type === "call" ? node.args : [];
}

/** Names the formula needs a value for. Constants stay out unless they are declared as variables. */
export function formulaSymbols(tree, declared = []) {
  const names = new Set();
  const visit = (node) => {
    if (node.type === "symbol" && (declared.includes(node.name) || !CONSTANTS.has(node.name))) names.add(node.name);
    children(node).forEach(visit);
  };
  visit(tree);
  return [...names];
}

export function evaluateFormula(node, values = {}) {
  if (node.type === "number") return node.value;
  if (node.type === "symbol") {
    return Object.hasOwn(values, node.name) ? Number(values[node.name]) : CONSTANTS.get(node.name) ?? Number.NaN;
  }
  if (node.type === "negate") return -evaluateFormula(node.value, values);
  if (node.type === "call") return FUNCTIONS.get(node.name).run(...node.args.map((item) => evaluateFormula(item, values)));
  const left = evaluateFormula(node.left, values);
  const right = evaluateFormula(node.right, values);
  if (node.operator === "+") return left + right;
  if (node.operator === "-") return left - right;
  if (node.operator === "*") return left * right;
  if (node.operator === "/") return right === 0 ? Number.NaN : left / right;
  return left ** right;
}

/** Points for a graph of the result as one value changes. Undefined stretches have y: null. */
export function sampleFormula(tree, values, variable, count = 60) {
  const span = variable.max - variable.min;
  return Array.from({ length: count + 1 }, (_, index) => {
    const x = variable.min + span * index / count;
    const y = evaluateFormula(tree, { ...values, [variable.symbol]: x });
    return { x, y: Number.isFinite(y) ? y : null };
  });
}

function decimalsFor(magnitude) {
  if (magnitude >= 1000) return 0;
  if (magnitude >= 100) return 1;
  return magnitude >= 1 ? 2 : 4;
}

function roundedParts(value) {
  const magnitude = Math.abs(value);
  if (magnitude < 1e-12) return { value: 0 };
  if (magnitude >= 1e7 || magnitude < 1e-3) {
    const [digits, exponent] = value.toExponential(2).split("e");
    return { value: Number(digits), exponent: Number(exponent) };
  }
  return { value: Number(value.toFixed(decimalsFor(magnitude))) };
}

const SUPERSCRIPT = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };

/** A short reading for a label: 1,250 or 0.35 or 6.67 × 10⁻¹¹. */
export function formatQuantity(value) {
  if (!Number.isFinite(value)) return "not defined";
  const rounded = roundedParts(value);
  if (rounded.exponent === undefined) return rounded.value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return `${rounded.value} × 10${[...String(rounded.exponent)].map((digit) => SUPERSCRIPT[digit]).join("")}`;
}

/** Round steps for the scale beside a graph: the ones inside a range or, with `cover`, enough to reach past both ends. */
export function niceTicks(low, high, { cover = false, whole = false } = {}) {
  const rough = (high - low || 1) / 4;
  const scale = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((size) => size * scale)
    .find((size) => size >= rough * (1 - 1e-9) && (!whole || Number.isInteger(size)));
  const [first, last] = cover
    ? [Math.floor(low / step + 1e-9), Math.ceil(high / step - 1e-9)]
    : [Math.ceil(low / step - 1e-9), Math.floor(high / step + 1e-9)];
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)));
}

function numberLatex(value) {
  if (!Number.isFinite(value)) return "\\text{?}";
  const rounded = roundedParts(value);
  return rounded.exponent === undefined
    ? String(rounded.value)
    : `${rounded.value} \\times 10^{${rounded.exponent}}`;
}

/** A number that belongs to the formula itself, such as 273.15, is shown as it was written. */
function literalLatex(value) {
  if (value && (value >= 1e7 || value < 1e-3)) {
    const [digits, exponent] = Number(value.toPrecision(6)).toExponential().split("e");
    return `${digits} \\times 10^{${Number(exponent)}}`;
  }
  return String(Number(value.toPrecision(8)));
}

function nameLatex(name) {
  if (GREEK.has(name)) return `\\${name}`;
  return [...name].length === 1 ? name : `\\mathrm{${name.replaceAll("_", "\\,")}}`;
}

export function symbolLatex(name) {
  const numbered = name.match(/^(\p{L}+?)_?(\d+)$/u);
  if (numbered && ([...numbered[1]].length === 1 || GREEK.has(numbered[1]) || name.includes("_"))) {
    return `${nameLatex(numbered[1])}_{${numbered[2]}}`;
  }
  const split = name.indexOf("_");
  if (split < 1 || split === name.length - 1) return nameLatex(name.replaceAll("_", ""));
  return `${nameLatex(name.slice(0, split))}_{${nameLatex(name.slice(split + 1))}}`;
}

const STRENGTH = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
const strengthOf = (node) => node.type === "binary" ? STRENGTH[node.operator] : node.type === "negate" ? 1 : 5;

/**
 * The formula in the notation used in textbooks. Passing values writes the
 * numbers in place of the letters, so a student sees what was worked out.
 * `paint` can wrap each variable, for example in a colour.
 */
export function formulaLatex(tree, values = null, paint = (_name, text) => text) {
  const startsWithDigit = (node) => {
    if (node.type === "number") return true;
    if (node.type === "symbol") return Boolean(values && Object.hasOwn(values, node.name));
    return node.type === "binary" && node.operator !== "/" && startsWithDigit(node.left);
  };
  const isNegative = (node) => (
    node.type === "symbol" && values && Object.hasOwn(values, node.name) && Number(values[node.name]) < 0
  );
  const group = (text) => `\\left(${text}\\right)`;
  const within = (node, strength) => {
    const text = write(node);
    // 3 \times 10^{8} is a product too, so squaring it needs brackets.
    const isPowerOfTen = strength > 2 && ["number", "symbol"].includes(node.type) && text.includes("\\times");
    return strengthOf(node) < strength || isNegative(node) || isPowerOfTen ? group(text) : text;
  };

  function write(node) {
    if (node.type === "number") return literalLatex(node.value);
    if (node.type === "symbol") {
      return paint(node.name, values && Object.hasOwn(values, node.name) ? numberLatex(Number(values[node.name])) : symbolLatex(node.name));
    }
    if (node.type === "negate") return `-${within(node.value, 2)}`;
    if (node.type === "call") {
      const args = node.args.map(write);
      if (node.name === "sqrt") return `\\sqrt{${args[0]}}`;
      if (node.name === "abs") return `\\left|${args[0]}\\right|`;
      if (node.name === "exp") return `e^{${args[0]}}`;
      if (node.name === "floor") return `\\left\\lfloor ${args[0]}\\right\\rfloor`;
      if (node.name === "ceil") return `\\left\\lceil ${args[0]}\\right\\rceil`;
      const inverse = node.name.match(/^a(sin|cos|tan)$/u);
      const label = inverse ? `\\${inverse[1]}^{-1}` : node.name === "log" ? "\\log_{10}"
        : node.name === "round" ? "\\operatorname{round}" : `\\${node.name}`;
      return `${label}${group(args.join(",\\,"))}`;
    }
    const { operator, left, right } = node;
    if (operator === "/") return `\\frac{${write(left)}}{${write(right)}}`;
    if (operator === "^") return `${within(left, 5)}^{${write(right)}}`;
    if (operator === "*") return `${within(left, 2)}${startsWithDigit(right) ? " \\times " : "\\,"}${within(right, 2)}`;
    return `${write(left)} ${operator} ${within(right, 2)}`;
  }
  return write(tree);
}
