import * as Y from "yjs";

const entries = new Set([
  "experience",
  "projects",
  "education",
  "certifications",
  "achievements",
  "languages",
]);
const lists = new Set(["tools", "skills", "highlights"]);

// Replace only the edited range so concurrent changes elsewhere in a field survive.
function editText(text, next) {
  const prev = text.toString();
  if (prev === next) return;
  let start = 0,
    end = 0;
  while (start < prev.length && start < next.length && prev[start] === next[start]) start++;
  while (
    end < prev.length - start &&
    end < next.length - start &&
    prev[prev.length - 1 - end] === next[next.length - 1 - end]
  )
    end++;
  if (start && /[\uD800-\uDBFF]/u.test(prev[start - 1])) start--;
  if (end && /[\uDC00-\uDFFF]/u.test(prev[prev.length - end])) end--;
  if (prev.length > start + end) text.delete(start, prev.length - start - end);
  if (next.length > start + end) text.insert(start, next.slice(start, next.length - end));
}

function writeFields(map, value, layout = false) {
  for (const [key, next] of Object.entries(value)) {
    let field = map.get(key);
    if (entries.has(key)) {
      if (!field) {
        field = new Y.Array();
        map.set(key, field);
      }
      const rows = field.toArray();
      const byId = new Map(rows.map((row) => [row.get("id"), row]));
      const nextIds = new Set(next.map((item) => item.id));
      for (let i = rows.length - 1; i >= 0; i--) {
        if (!nextIds.has(rows[i].get("id"))) field.delete(i, 1);
      }
      next.forEach((item, index) => {
        const row = byId.get(item.id) || new Y.Map();
        if (!byId.has(item.id)) field.insert(index, [row]);
        writeFields(row, item);
      });
    } else if (layout && key === "hiddenSections") {
      if (!field) {
        field = new Y.Map();
        map.set(key, field);
      }
      for (const section of field.keys()) if (!next.includes(section)) field.delete(section);
      for (const section of next) if (!field.has(section)) field.set(section, true);
    } else if (key === "personal" || key === "draft" || key === "layout") {
      if (!field) {
        field = new Y.Map();
        map.set(key, field);
      }
      writeFields(field, next, key === "layout");
    } else if (!layout && key !== "id" && (typeof next === "string" || lists.has(key))) {
      if (!field) {
        field = new Y.Text();
        map.set(key, field);
      }
      editText(field, Array.isArray(next) ? next.join("\n") : next);
    } else if (JSON.stringify(field) !== JSON.stringify(next)) {
      map.set(key, next);
    }
  }
}

export function writeSharedResume(doc, { draft, layout }) {
  doc.transact(() => writeFields(doc.getMap("resume"), { draft, layout }), "editor");
}

export function readSharedResume(doc) {
  const { draft, layout } = doc.getMap("resume").toJSON();
  layout.hiddenSections = Object.keys(layout.hiddenSections);
  const unpack = (text) => (text ? text.split("\n") : []);
  draft.skills = unpack(draft.skills);
  draft.tools = unpack(draft.tools);
  for (const key of ["experience", "education", "projects"]) {
    for (const item of draft[key]) item.highlights = unpack(item.highlights);
  }
  return { draft, layout };
}

export function encodeBytes(bytes) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}
export function decodeBytes(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
