import { CODE_MATRIX_LANGUAGES } from './codeMatrixWorkspace.js';

export const COMPARISON_HISTORY_LIMIT = 8;

// Keep only display data in memory. In particular, drop traces and never
// evaluate the HTML, JavaScript or console messages when reopening a run.
export function captureExecution(result, question, debug) {
  const { code, language, files, status, durationMs, stdout, stderr, tables, cases, passed, total } = result;
  const name = CODE_MATRIX_LANGUAGES.find(item => item.id === language);
  const source = files
    ? { 'index.html': files.html, 'style.css': files.css, 'script.js': code }
    : { [name?.file || language]: code };
  const title = [files ? 'Web' : name?.label || language, question?.title, debug && 'Debug'].filter(Boolean).join(' · ');
  return { source, title, status, durationMs, stdout, stderr, tables, cases, passed, total, channel: result.previewChannel };
}

export function appendExecution(history, snapshot) {
  const number = (history.at(-1)?.number || 0) + 1;
  return [...history.slice(1 - COMPARISON_HISTORY_LIMIT), { ...snapshot, number }];
}

export function executionOutput(run) {
  const tables = (run.tables || []).map(({ columns, values }) =>
    [columns, ...values].map(row => row.map(cell => cell === null ? 'NULL' : String(cell)).join('\t')).join('\n'));
  return [...tables, run.stdout].filter(Boolean).join('\n');
}

// Pair replacements on a single visual row. Trim common edges first so a
// small edit in a large file still gets a precise longest-common-subsequence
// alignment. Bound the matrix when two unrelated files are compared.
export function alignCodeLines(before, after) {
  const a = before === undefined ? [] : before.split(/\r?\n/u);
  const b = after === undefined ? [] : after.split(/\r?\n/u);
  const rows = [];
  let i = 0, j = 0, endA = a.length, endB = b.length;
  function row(left, right) {
    rows.push({ left, right, a: a[left], b: b[right], changed: a[left] !== b[right] });
  }
  while (i < endA && j < endB && a[i] === b[j]) row(i++, j++);
  while (i < endA && j < endB && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const width = endB - j + 1;
  const size = (endA - i + 1) * width;
  const offset = (x, y) => (endA - x) * width + (endB - y);
  const lengths = size <= 1_000_000 ? new Uint16Array(size) : null;
  if (lengths) {
    for (let x = endA - 1; x >= i; x--) {
      for (let y = endB - 1; y >= j; y--) {
        const k = offset(x, y);
        lengths[k] = a[x] === b[y] ? 1 + lengths[k - width - 1] : Math.max(lengths[k - 1], lengths[k - width]);
      }
    }
  }
  let x = i, y = j;
  while (i < endA || j < endB) {
    while (x < endA && y < endB && a[x] !== b[y]) {
      if (!lengths) { x++; y++; }
      else if (lengths[offset(x + 1, y)] >= lengths[offset(x, y + 1)]) x++;
      else y++;
    }
    if (x === endA || y === endB) { x = endA; y = endB; }
    while (i < x || j < y) row(i < x ? i++ : null, j < y ? j++ : null);
    if (i < endA && j < endB) { row(i++, j++); x++; y++; }
  }
  while (i < a.length) row(i++, j++);
  return rows;
}
