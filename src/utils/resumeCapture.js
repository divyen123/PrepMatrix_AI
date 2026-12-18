import { getFontEmbedCSS } from "html-to-image";

const FONT_ERROR = "The resume fonts could not be prepared. Please retry when the fonts have loaded. No generation was used.";
const normalizeFamily = (family) => family.replaceAll(/["']/g, "").trim().toLowerCase();

function faceKey(family, weight, style, unicodeRange) {
  const numericWeight = { normal: "400", bold: "700" }[weight] || weight || "400";
  return [
    normalizeFamily(family), numericWeight,
    style || "normal", (unicodeRange || "U+0-10FFFF").replaceAll(" ", "").toLowerCase(),
  ].join("|");
}

function serializeFontFace(rule, { src, fontDisplay } = {}) {
  const descriptors = rule.style;
  const declarations = [];
  for (let index = 0; index < descriptors.length; index += 1) {
    const name = descriptors.item(index);
    if (name === "src" || name === "font-display") continue;
    declarations.push(`${name}: ${descriptors.getPropertyValue(name)}`);
  }
  declarations.push(`src: ${src ?? descriptors.getPropertyValue("src")}`);
  if (fontDisplay) declarations.push(`font-display: ${fontDisplay}`);
  else {
    const existingDisplay = descriptors.getPropertyValue("font-display");
    if (existingDisplay) declarations.push(`font-display: ${existingDisplay}`);
  }
  return `@font-face { ${declarations.join("; ")}; }`;
}

async function embeddedFonts(element, usedFamilies) {
  const fonts = element.ownerDocument.fonts;
  if (fonts?.ready) await fonts.ready;
  const faces = Array.from(fonts || []).filter((face) => usedFamilies.has(normalizeFamily(face.family)));
  const faceStatus = new Map(faces.map((face) => [
    faceKey(face.family, face.weight, face.style, face.unicodeRange), face.status,
  ]));
  const loaded = new Set([...faceStatus].filter(([, status]) => status === "loaded").map(([key]) => key));
  // When the preview used system fonts (for example offline), let the image
  // use that same fallback stack. Fetching a previously unavailable web font
  // during export would rewrap the text.
  if (!loaded.size) return "";
  const embedded = await getFontEmbedCSS(element, {
    includeQueryParams: true,
    fetchRequestInit: { cache: "force-cache" },
  });
  const sheet = new element.ownerDocument.defaultView.CSSStyleSheet();
  sheet.replaceSync(embedded);
  const rules = [];
  for (const rule of sheet.cssRules) {
    const descriptor = rule.style;
    const key = faceKey(descriptor.fontFamily, descriptor.fontWeight, descriptor.fontStyle, descriptor.getPropertyValue("unicode-range"));
    const status = faceStatus.get(key);
    let src;
    let fontDisplay;
    if (status === "error") {
      // Preserve fallback for this weight/subset even when a sibling face loaded.
      src = 'local("__unavailable_resume_face__")';
    } else if (status === "loaded") {
      const urls = Array.from(descriptor.getPropertyValue("src").matchAll(/url\(\s*["']?([^"')]+)/gi), ([, url]) => url);
      if (!urls.length || urls.some((url) => !/^data:[^,]+;base64,.+/i.test(url))) throw new Error(FONT_ERROR);
      fontDisplay = "block";
      loaded.delete(key);
    } else {
      continue;
    }
    // CSSFontFaceRule.style exposes descriptors, but Firefox rejects
    // CSSStyleDeclaration.setProperty() for those descriptors. Serialize the
    // parsed values instead of mutating the rule so export works across browsers.
    rules.push(serializeFontFace(rule, { src, fontDisplay }));
  }
  if (loaded.size) throw new Error(FONT_ERROR);
  return rules.join("\n");
}

// Preserve app typography (including theme weights and fallback families). The
// shared paper stylesheet handles intrinsic widths, flex layout and pseudo-elements.
const textProperties = [
  "font-family", "font-size", "font-style", "font-weight", "font-stretch",
  "font-kerning", "font-feature-settings", "font-variation-settings", "font-optical-sizing",
  "font-synthesis", "font-variant", "font-size-adjust", "line-height", "letter-spacing", "word-spacing",
  "text-transform", "text-align", "text-decoration", "text-rendering", "text-shadow", "direction",
  "white-space", "word-break", "overflow-wrap", "hyphens",
  "color", "box-sizing", "-webkit-text-size-adjust",
];

export async function createResumeSvg(element, { width, height, scale } = {}) {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  const paper = element.cloneNode(true);
  const sourceNodes = [element, ...element.querySelectorAll("*")];
  const copyNodes = [paper, ...paper.querySelectorAll("*")];
  const usedFamilies = new Set();
  sourceNodes.forEach((source, index) => {
    const style = view.getComputedStyle(source);
    style.fontFamily.split(",").forEach((family) => usedFamilies.add(normalizeFamily(family)));
    for (const property of textProperties) {
      copyNodes[index].style.setProperty(property, style.getPropertyValue(property));
    }
  });

  // CSS zoom affects subpixel text shaping. Reapply it once inside the image,
  // independently of the export resolution or the size of the preview panel.
  let zoom = 1;
  for (let node = element; node; node = node.parentElement) {
    const value = Number.parseFloat(view.getComputedStyle(node).zoom);
    if (value > 0) zoom *= value;
  }
  Object.assign(paper.style, {
    width: width + "px", height: height + "px", maxWidth: "none", boxSizing: "border-box",
    zoom: String(zoom), margin: "0", transform: "none", boxShadow: "none",
  });
  paper.lang = element.closest("[lang]")?.lang || doc.documentElement.lang;
  const [{ default: templateCSS }, fontCSS] = await Promise.all([
    import("../pages/ResumePaper.css?inline"),
    embeddedFonts(element, usedFamilies),
  ]);
  const svgNamespace = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(svgNamespace, "svg");
  svg.setAttribute("viewBox", [0, 0, width * zoom, height * zoom].join(" "));
  svg.setAttribute("width", String(scale ? Math.round(width * scale) : width * zoom));
  svg.setAttribute("height", String(scale ? Math.round(height * scale) : height * zoom));
  const style = doc.createElementNS(svgNamespace, "style");
  style.textContent = templateCSS + "\n" + fontCSS;
  const page = doc.createElementNS(svgNamespace, "foreignObject");
  page.setAttribute("width", "100%");
  page.setAttribute("height", "100%");
  page.append(paper);
  svg.append(style, page);
  return new view.XMLSerializer().serializeToString(svg);
}

export async function captureResumeCanvas(element, { width, height, scale = 4 } = {}) {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  const serialized = await createResumeSvg(element, { width, height, scale });
  const image = new view.Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
  await image.decode();
  await new Promise((resolve) => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)));
  const canvas = doc.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not prepare the resume image. No generation was used.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
