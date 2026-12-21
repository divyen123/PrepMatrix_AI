// Use visible prefixes so the same list survives plain-text previews, copying
// and sharing. Offsets are UTF-16 offsets, just like a DOM text range.
function lineStart(text, position) {
  return position > 0 ? text.lastIndexOf("\n", position - 1) + 1 : 0;
}

function lineEnd(text, position) {
  const end = text.indexOf("\n", position);
  return end === -1 ? text.length : end;
}

function marker(line) {
  const match = /^(?:•|(\d{1,9})\.)[ \t\u00a0]/u.exec(line);
  if (!match) return { kind: "", length: 0 };
  return { kind: match[1] ? "numbers" : "bullets", length: match[0].length, number: Number(match[1]) || 0 };
}

export function listAt(text, position) {
  return marker(text.slice(lineStart(text, position))).kind;
}

function renumberTail(text, after, number, edits) {
  for (let offset = after + 1; offset < text.length; offset = lineEnd(text, offset) + 1) {
    const current = marker(text.slice(offset));
    if (current.kind !== "numbers") break;
    if (current.number !== number) edits.push({ offset, length: current.length, value: number + ". " });
    number++;
  }
}

export function listEdits(text, start, end, kind) {
  const first = lineStart(text, start);
  const last = lineEnd(text, end > start && text[end - 1] === "\n" ? end - 1 : end);
  const lines = text.slice(first, last).split("\n");
  const markers = lines.map(marker);
  const remove = markers.every(item => item.kind === kind);
  const previous = first ? marker(text.slice(lineStart(text, first - 1), first - 1)) : null;
  let number = previous?.kind === "numbers" ? previous.number + 1 : 1;
  const edits = [];
  let offset = first;
  for (const [index, line] of lines.entries()) {
    const { length } = markers[index];
    const value = remove ? "" : kind === "bullets" ? "• " : number++ + ". ";
    if (value !== line.slice(0, length)) edits.push({ offset, length, value });
    offset += line.length + 1;
  }
  if (kind === "numbers" && !remove) renumberTail(text, last, number, edits);
  return edits;
}

export function listEnterEdits(text, start, end) {
  const first = lineStart(text, start);
  const last = lineEnd(text, end);
  const line = text.slice(first, last);
  const { kind, length, number } = marker(line);
  if (!kind || start < first + length) return null;
  if (!line.slice(length).trim()) return [{ offset: first, length: line.length, value: "" }];
  const value = kind === "bullets" ? "\n• " : "\n" + (number + 1) + ". ";
  const edits = [{ offset: start, length: end - start, value }];
  if (kind === "numbers") renumberTail(text, last, number + 2, edits);
  return edits;
}

export function offsetAfterEdits(position, edits) {
  let result = position;
  for (const { offset, length, value } of edits) {
    if (offset > position) break;
    result += value.length - Math.min(position - offset, length);
  }
  return result;
}
