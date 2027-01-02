import test from 'node:test';
import assert from 'node:assert/strict';
import { alignCodeLines, appendExecution, captureExecution, COMPARISON_HISTORY_LIMIT, executionOutput } from './codeMatrixComparison.js';

test('aligns additions and replacements without marking later matching lines', () => {
  const rows = alignCodeLines('start\nold\nend\n', 'new\nstart\nfixed\nend\n');
  assert.deepEqual(rows.map(row => [row.left, row.right, row.changed]), [
    [null,0,true],[0,1,false],[1,2,true],[2,3,false],[3,4,false],
  ]);
  assert.deepEqual(alignCodeLines('a\r\nb', 'a\nb').map(row => row.changed), [false,false]);
});

test('preserves all source lines for deletions, whitespace edits and unrelated long inputs', () => {
  for (const [before,after] of [['a\nb\nc','b'],['', 'x\n'],['a\n\n ', '\na\n'],['a\n'.repeat(5000), 'b\n'.repeat(3000)]]) {
    const rows = alignCodeLines(before, after);
    assert.equal(rows.filter(row => row.left !== null).map(row => row.a).join('\n'), before);
    assert.equal(rows.filter(row => row.right !== null).map(row => row.b).join('\n'), after);
  }
});

test('retains bounded execution summaries and practice cases without debug traces', () => {
  let runs = [];
  for (let i = 0; i < 14; i++) {
    const result = {language:'python',code:'print(' + i + ')', stdout:String(i), trace:[{sensitive:'data'}], cases:[{passed:true}]};
    runs = appendExecution(runs, captureExecution(result, { title:'Sum' }));
  }
  assert.equal(runs.length, COMPARISON_HISTORY_LIMIT);
  assert.equal(runs.at(-1).number, 14);
  assert.equal(runs[0].source['main.py'], 'print(6)');
  assert.equal(runs[0].trace, undefined);
  assert.equal(runs[0].cases[0].passed, true);
  assert.equal(executionOutput(runs[0]), '6');
});

test('includes web file changes and SQL tabular output', () => {
  const run = captureExecution({ files:{ html:'<main/>',css:'a{}' },code:'console.log(5)',previewChannel:'channel' });
  assert.deepEqual(run.source, { 'index.html':'<main/>','style.css':'a{}','script.js':'console.log(5)' });
  assert.equal(executionOutput({ tables:[{columns:['id','grade'],values:[[1,null]]}] }), 'id\tgrade\n1\tNULL');
});
