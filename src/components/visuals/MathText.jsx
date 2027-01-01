import { useEffect, useMemo, useState } from "react";
import { splitChatMath } from "../../utils/chatMath.js";
import "./MathText.css";

let renderer = null;
let loading = null;

function loadRenderer() {
  loading ||= import("./katexRenderer.js").then((module) => {
    renderer = module.renderMath;
    return renderer;
  }).catch((error) => {
    // Offline or blocked: keep the typed maths readable and allow another try later.
    loading = null;
    throw error;
  });
  return loading;
}

/** Maths in textbook notation. Shows the typed form until the maths fonts are ready. `source` is how it was written in the text. */
export default function MathText({ tex, display = false, source }) {
  const [render, setRender] = useState(() => renderer);
  useEffect(() => {
    if (render) return undefined;
    let current = true;
    loadRenderer().then((ready) => current && setRender(() => ready)).catch(() => {});
    return () => { current = false; };
  }, [render]);
  const html = useMemo(() => (render ? render(tex, display) : ""), [display, render, tex]);
  const className = `math-text${display ? " is-display" : ""}`;
  // KaTeX builds this markup itself from parsed maths, with links and raw HTML switched off.
  return html
    ? <span className={className} dangerouslySetInnerHTML={{ __html: html }} data-source={source} />
    : <span className={`${className} is-plain`} data-source={source}>{tex}</span>;
}

/** Ordinary text with its maths in textbook notation. */
export function TextWithMath({ text }) {
  const parts = splitChatMath(text);
  return parts.map((part, index) => {
    // A formula on lines of its own already ends its line. The line break after it would leave a gap.
    if (typeof part === "string") return parts[index - 1]?.block ? part.slice(1) : part;
    const source = part.block && parts[index + 1] ? `${part.source}\n` : part.source;
    return <MathText display={part.display} key={index} source={source} tex={part.value} />;
  });
}
