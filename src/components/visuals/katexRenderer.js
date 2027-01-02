import katex from "katex";
import "katex/dist/katex.min.css";

// KaTeX only takes fixed colours. FormulaVisual marks its first to fourth variable with these, and the page's own
// colours take their place.
const PLACEHOLDER = /color:#0a0b0([1-4])/gu;

/** Loaded only when an answer or a formula contains maths. */
export function renderMath(tex, display) {
  return katex.renderToString(tex, {
    displayMode: display,
    errorColor: "currentColor",
    maxExpand: 200,
    maxSize: 12,
    strict: "ignore",
    throwOnError: false,
    trust: false,
  }).replace(PLACEHOLDER, "color:var(--variable-$1)");
}
