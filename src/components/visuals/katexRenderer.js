import katex from "katex";
import "katex/dist/katex.min.css";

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
  });
}
