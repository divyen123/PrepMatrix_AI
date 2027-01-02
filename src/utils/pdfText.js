// The built-in PDF fonts only draw Latin letters and common punctuation. Any other character garbles its whole line,
// so those are written out.
const WRITTEN_OUT = new Map([
  ["\u2010", "-"], ["\u2011", "-"], ["\u2012", "-"], ["\u2013", "-"], ["\u2014", "-"], ["\u2212", "-"],
  ["\u2018", "'"], ["\u2019", "'"], ["\u201c", '"'], ["\u201d", '"'], ["\u2026", "..."], ["\u20b9", "Rs "],
  ["\u2190", "<-"], ["\u2192", "->"], ["\u2194", "<->"], ["\u21d2", "=>"], ["\u21d4", "<=>"],
  ["\u2264", "<="], ["\u2265", ">="], ["\u2260", "!="], ["\u2248", "~"],
  ["\u221e", "infinity"], ["\u221a", "sqrt"], ["\u2211", "sum"], ["\u222b", "integral"], ["\u2206", "Delta"],
  ["\u03b1", "alpha"], ["\u03b2", "beta"], ["\u03b3", "gamma"], ["\u03b4", "delta"], ["\u03b5", "epsilon"],
  ["\u03b7", "eta"], ["\u03b8", "theta"], ["\u03bb", "lambda"], ["\u03bc", "\u00b5"], ["\u03c0", "pi"], ["\u03c1", "rho"],
  ["\u03c3", "sigma"], ["\u03c4", "tau"], ["\u03c6", "phi"], ["\u03c9", "omega"],
  ["\u0394", "Delta"], ["\u03a3", "Sigma"], ["\u03a6", "Phi"], ["\u03a9", "Omega"],
]);
const GREEK_BESIDE_LETTER = /(?<=\p{L})(?=[\u0370-\u03bb\u03bd-\u03ff])|(?<=[\u0370-\u03bb\u03bd-\u03ff])(?=\p{L})/gu;
const SUPERSCRIPTS = /[\u00b9\u00b2\u00b3\u2070\u2071\u2074-\u207f]+/gu;
const isDrawn = (character) => character.codePointAt(0) <= 255 || character === "\u2022";

export function pdfSafeText(value) {
  const text = String(value ?? "")
    .replace(/\r\n?/gu, "\n")
    // Only powers 1 to 3 can be drawn raised. Flattening the rest would turn 2 to the power n into 2n.
    .replace(SUPERSCRIPTS, (power) => ([...power].every(isDrawn) ? power : `^${power.normalize("NFKD")}`))
    .replace(GREEK_BESIDE_LETTER, " ");
  return Array.from(text, (character) => {
    if (character === "\n") return character;
    if (/\s/u.test(character)) return " ";
    if (WRITTEN_OUT.has(character)) return WRITTEN_OUT.get(character);
    if (isDrawn(character)) return character;
    const plain = [...character.normalize("NFKD").replace(/\p{M}/gu, "")].map((part) => WRITTEN_OUT.get(part) ?? part);
    return plain.join("") && plain.every((part) => [...part].every(isDrawn)) ? plain.join("") : "?";
  }).join("");
}
