import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Columns2, X } from 'lucide-react';
import { alignCodeLines, COMPARISON_HISTORY_LIMIT, executionOutput } from '../utils/codeMatrixComparison.js';
import './CodeMatrixComparison.css';

const PAGE_SIZE = 250;
const status = {
  success: 'Completed', error: 'Error', timeout: 'Timed out', stopped: 'Stopped',
  skipped: 'Skipped', pending: 'Skipped',
};

function Diff({ left, right }) {
  const [changesOnly, setChangesOnly] = useState(false);
  const [page, setPage] = useState(0);
  const rows = useMemo(() => alignCodeLines(left, right), [left, right]);
  const changes = useMemo(() => rows.filter(row => row.changed), [rows]);
  const visible = changesOnly ? changes : rows;
  const pages = Math.ceil(visible.length / PAGE_SIZE);
  const offset = page * PAGE_SIZE;
  return <>
    <div className="cmx-diff-controls">
      <span>{changes.length ? changes.length + (changes.length === 1 ? ' changed line' : ' changed lines') : 'Identical source'}</span>
      {changes.length > 0 && changes.length < rows.length && <label>
        <input type="checkbox" checked={changesOnly} onChange={event => { setChangesOnly(event.target.checked); setPage(0); }} />Changes only
      </label>}
      {pages > 1 && <div>
        <button type="button" disabled={!page} onClick={() => setPage(page - 1)} aria-label="Previous page of lines"><ChevronLeft size={15}/></button>
        {page + 1} / {pages}
        <button type="button" disabled={page + 1 === pages} onClick={() => setPage(page + 1)} aria-label="Next page of lines"><ChevronRight size={15}/></button>
      </div>}
    </div>
    <div className="cmx-diff-lines" key={offset + String(changesOnly)} tabIndex={0} role="region" aria-label="Source changes">
      {visible.slice(offset, offset + PAGE_SIZE).map(({left: a, right: b, a: oldLine, b: newLine, changed}, index) =>
        <div key={index} className="cmx-diff-pair">
          <code className={changed && a !== null ? 'is-removed' : ''}><span>{a !== null && (a + 1) + (changed ? ' −' : '  ')}</span>{oldLine}</code>
          <code className={changed && b !== null ? 'is-added' : ''}><span>{b !== null && (b + 1) + (changed ? ' +' : '  ')}</span>{newLine}</code>
        </div>)}
    </div>
  </>;
}

function Source({ left, right }) {
  const files = [...new Set([...Object.keys(left.source), ...Object.keys(right.source)])];
  const sameFileSet = files.every(name => name in left.source && name in right.source);
  const [file, setFile] = useState(() => files.find(name => left.source[name] !== right.source[name]) || files[0]);
  const source = run => sameFileSet ? run.source[file] : Object.values(run.source).join('\n');
  return <>
    {sameFileSet && files.length > 1
      ? <div className="cmx-diff-files">{files.map(name => <button type="button" key={name} aria-pressed={file === name} onClick={() => setFile(name)}>{name}</button>)}</div>
      : <div className="cmx-diff-pair cmx-diff-files">{[left, right].map(run => <strong key={run.number}>{Object.keys(run.source).join(' · ')}</strong>)}</div>}
    <Diff key={file} left={source(left)} right={source(right)} />
  </>;
}

function TestCase({ test }) {
  if (!test) return <div>—</div>;
  const label = test.passed ? 'Passed' : test.status === 'success' ? 'Wrong output' : status[test.status];
  return <div>
    <strong className={test.passed ? 'is-pass' : 'is-fail'}>{label}</strong>
    <span>Input</span><pre>{test.input || '(empty)'}</pre>
    <span>Expected</span><pre>{test.expectedOutput || '(empty)'}</pre>
    <span>Actual</span><pre>{test.stdout || '(empty)'}</pre>
    {test.stderr && <pre className="is-fail">{test.stderr}</pre>}
  </div>;
}

function Results({ left, right }) {
  const testCount = Math.max(left.cases?.length || 0, right.cases?.length || 0);
  return <>
    <h3>Output</h3>
    <div className="cmx-diff-pair cmx-diff-output">
      {[left, right].map(run => <div key={run.number}>
        <strong className={run.status === 'success' ? 'is-pass' : 'is-fail'}>
          {run.cases?.length ? run.passed + ' of ' + run.total + ' tests passed' : status[run.status] || run.status}
        </strong>
        {Number.isFinite(run.durationMs) && <small> · {Math.round(run.durationMs)} ms</small>}
        {!run.cases?.length && <pre>{executionOutput(run) || (run.channel ? 'No console output' : 'No output')}</pre>}
        {run.stderr && !run.cases?.some(test => test.stderr === run.stderr) && <pre className="is-fail">{run.stderr}</pre>}
      </div>)}
    </div>
    {testCount > 0 && <>
      <h3>Test results</h3>
      {Array.from({length:testCount}, (_, i) => {
        const a = left.cases?.[i], b = right.cases?.[i];
        return <details key={i} open={a?.passed !== b?.passed}>
          <summary>Test {i + 1}
            {[a,b].map((test,index) => <span key={index} className={test?.passed ? 'is-pass' : 'is-fail'}>
              {index === 0 ? 'A' : 'B'} · {!test ? '—' : test.passed ? 'Passed' : test.status === 'success' ? 'Wrong output' : status[test.status]}
            </span>)}
          </summary>
          <div className="cmx-diff-pair cmx-diff-output"><TestCase test={a}/><TestCase test={b}/></div>
        </details>;
      })}
    </>}
  </>;
}

function ComparisonDialog({ runs, onClose }) {
  const dialog = useRef(null);
  const [pair, setPair] = useState([runs.at(-2)?.number, runs.at(-1)?.number]);
  const [left, right] = pair.map(number => runs.find(item => item.number === number));
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="cmx-compare" ref={dialog} aria-label="Compare executions" onCancel={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div>
      <header>
        <div><h2>Compare executions</h2><p>Last {COMPARISON_HISTORY_LIMIT} runs in this workspace session</p></div>
        <button type="button" aria-label="Close comparison" onClick={onClose}><X size={17}/></button>
      </header>
      {!left || !right ? <p className="cmx-diff-empty">Run your code {runs.length ? 'once more' : 'twice'} to compare source changes, output and practice tests.</p> : <>
        <div className="cmx-diff-picker">
          {[left,right].map((run,index) => <label key={index}>{index === 0 ? 'A' : 'B'}
            <select value={run.number} aria-label={index ? 'Run B' : 'Run A'} onChange={event => setPair(pair.map((n, i) => i === index ? Number(event.target.value) : n))}>
              {runs.map(item => <option key={item.number} value={item.number} disabled={pair[1-index] === item.number}>#{item.number} · {item.title}</option>)}
            </select>
          </label>)}
          <button type="button" aria-label="Swap runs" onClick={() => setPair([right.number, left.number])}><ArrowLeftRight size={15}/></button>
        </div>
        <div className="cmx-diff-body" key={pair.join('-')}>
          <Source left={left} right={right}/>
          <Results left={left} right={right}/>
        </div>
      </>}
    </div>
  </dialog>;
}

export default function CodeMatrixComparison({ runs, busy }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="cmx-button cmx-compare-trigger" disabled={busy}
      onClick={() => setOpen(true)} aria-haspopup="dialog" title="Compare executions">
      <Columns2 size={15} aria-hidden="true"/>Compare
    </button>
    {open && <ComparisonDialog runs={runs} onClose={() => setOpen(false)} />}
  </>;
}
