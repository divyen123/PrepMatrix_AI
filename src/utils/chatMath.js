// Finds maths written as $x$, $$x$$, \(x\) or \[x\] in a chat answer.

const MAX_INLINE = 400;
const MAX_DISPLAY = 2000;
const MAX_DISPLAY_LINES = 40;

// "$5 and 10$" is money. Maths is one unbroken piece or contains an operator, a command or a power.
const looksLikeMath = (value) => !/\s/u.test(value) || /[\\^_=+*/<>{}|≤≥≈×÷±-]/u.test(value);

function result(source, offset, match, display) {
  const value = match[1].trim();
  return value ? { end: offset + match[0].length, token: { type: "math", value, display } } : null;
}

export function matchChatMath(source, offset) {
  const opening = source[offset];
  if (opening !== "$" && opening !== "\\") return null;
  const rest = source.slice(offset, offset + MAX_DISPLAY + 8);
  if (opening === "\\") {
    if (rest[1] === "$") return { end: offset + 2, token: { type: "text", value: "$" } };
    const inline = rest.match(/^\\\(([^\n]+?)\\\)/u);
    if (inline) return inline[1].length <= MAX_INLINE ? result(source, offset, inline, false) : null;
    const block = rest.match(/^\\\[([^\n]+?)\\\]/u);
    return block ? result(source, offset, block, true) : null;
  }
  const block = rest.match(/^\$\$([^$\n]+?)\$\$/u);
  if (block) return result(source, offset, block, true);
  const inline = rest.match(/^\$(?![\s$])((?:\\.|[^$\\\n])+?)\$(?!\d)/u);
  return inline && inline[1].length <= MAX_INLINE && !/\s$/u.test(inline[1]) && looksLikeMath(inline[1])
    ? result(source, offset, inline, false)
    : null;
}

/** Maths set on its own lines, or null. `next` is the first line after it. */
export function readMathBlock(lines, index) {
  const first = String(lines[index] ?? "").trim();
  const marker = first.startsWith("$$") ? "$$" : first.startsWith("\\[") ? "\\]" : "";
  if (!marker) return null;
  const parts = [first.slice(2)];
  for (let cursor = index; cursor < lines.length && cursor - index <= MAX_DISPLAY_LINES; cursor += 1) {
    if (cursor > index) parts.push(lines[cursor]);
    const line = parts.at(-1).trimEnd().replace(/[.,;]$/u, "");
    if (line.endsWith(marker)) {
      parts[parts.length - 1] = line.slice(0, -2);
      const value = parts.join("\n").trim();
      return value && value.length <= MAX_DISPLAY && !value.includes(marker) ? { value, next: cursor + 1 } : null;
    }
    if (line.includes(marker)) return null;
  }
  return null;
}

const SPOKEN = [
  [/\\(?:times|cdot|ast)(?![a-z])/giu, " times "],
  [/\\div(?![a-z])/giu, " divided by "],
  [/\\pm(?![a-z])/giu, " plus or minus "],
  [/\\(?:leq?|leqslant)(?![a-z])/giu, " is at most "],
  [/\\(?:geq?|geqslant)(?![a-z])/giu, " is at least "],
  [/\\(?:neq?)(?![a-z])/giu, " is not equal to "],
  [/\\approx(?![a-z])/giu, " is about "],
  [/\\(?:to|rightarrow|longrightarrow|Rightarrow|implies)(?![a-z])/gu, " gives "],
  [/\\infty(?![a-z])/giu, " infinity "],
  [/\\sum(?![a-z])/giu, " the sum of "],
  [/\\int(?![a-z])/giu, " the integral of "],
  [/\^\s*\{?\s*2\s*\}?(?!\d)/gu, " squared "],
  [/\^\s*\{?\s*3\s*\}?(?!\d)/gu, " cubed "],
  [/\^\s*\{([^{}]*)\}/gu, " to the power $1 "],
  [/\^\s*(\\?[\p{L}\p{N}]+)/gu, " to the power $1 "],
  [/=/gu, " equals "],
  [/\+/gu, " plus "],
  [/[-−]/gu, " minus "],
  [/\//gu, " over "],
  [/</gu, " is less than "],
  [/>/gu, " is greater than "],
];

/** Maths as words, for an answer that is read aloud. */
export function mathInWords(tex = "") {
  let words = String(tex)
    .replace(/\\(?:left|right|displaystyle|limits|quad|qquad|begin\{[^{}]*\}|end\{[^{}]*\})/gu, " ")
    .replace(/\\[,;:! ]|\\\\|&/gu, " ")
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/gu, " $1 ");
  for (let depth = 0; depth < 6 && /\\(?:[dt]?frac|sqrt)\s*\{/u.test(words); depth += 1) {
    words = words
      .replace(/\\sqrt\s*\{([^{}]*)\}/gu, " the square root of $1 ")
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/gu, " $1 over $2 ");
    // Simple powers inside a fraction hide its braces, so settle them between passes.
    words = words.replace(/\^\s*\{\s*2\s*\}/gu, " squared ").replace(/\^\s*\{\s*3\s*\}/gu, " cubed ")
      .replace(/\^\s*\{([^{}]*)\}/gu, " to the power $1 ").replace(/_\s*\{([^{}]*)\}/gu, " $1 ");
  }
  for (const [pattern, spoken] of SPOKEN) words = words.replace(pattern, spoken);
  return words.replace(/\\([a-z]+)/giu, " $1 ").replace(/[_{}$\\]/gu, " ").replace(/\s+/gu, " ").trim();
}

/** An answer cut into plain text and maths: { value, display, source }, with `block` when it stands on its own lines. */
export function splitChatMath(text = "") {
  const lines = String(text).split(/\r?\n/u);
  const parts = [];
  let plain = "";
  let inCode = false;
  const addMath = (math) => {
    if (plain) parts.push(plain);
    plain = "";
    parts.push(math);
  };
  for (let index = 0; index < lines.length;) {
    if (index) plain += "\n";
    const line = lines[index];
    if (/^\s*(?:```|~~~)/u.test(line)) inCode = !inCode;
    const block = inCode ? null : readMathBlock(lines, index);
    if (block) {
      addMath({ value: block.value, display: true, block: true, source: lines.slice(index, block.next).join("\n") });
      index = block.next;
      continue;
    }
    for (let offset = 0; offset < line.length;) {
      const code = inCode ? line : line.slice(offset).match(/^`[^`\n]+`/u)?.[0];
      const match = code ? null : matchChatMath(line, offset);
      if (match?.token.type === "math") {
        addMath({ value: match.token.value, display: match.token.display, source: line.slice(offset, match.end) });
      }
      else plain += code ?? match?.token.value ?? line[offset];
      offset = match ? match.end : offset + (code?.length ?? 1);
    }
    index += 1;
  }
  if (plain) parts.push(plain);
  return parts;
}

/** What a student selected on the page, as it was typed. Maths is taken whole, in its written form. */
export function selectedChatText(selection) {
  const range = selection.getRangeAt(0).cloneRange();
  const mathsAround = (node) => (node.closest ? node : node.parentElement).closest("[data-source]");
  const [first, last] = [mathsAround(range.startContainer), mathsAround(range.endContainer)];
  if (first) range.setStartBefore(first);
  if (last) range.setEndAfter(last);
  const copy = range.cloneContents();
  copy.querySelectorAll("[data-source]").forEach((maths) => maths.replaceWith(maths.dataset.source));
  return copy.textContent;
}

/** Replaces every piece of maths in an answer with words. */
export const speakChatMath = (text) => splitChatMath(text)
  .map((part) => (typeof part === "string" ? part : `${mathInWords(part.value)}${part.block ? "." : ""}`))
  .join("");
