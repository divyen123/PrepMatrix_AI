import { useState } from 'react';
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ScanText } from 'lucide-react';
import { validReviewEdit } from '../utils/resumeRecruiterReview.js';
import './ResumeRecruiterReview.css';

function Suggestion({ finding, onApply }) {
  const [replacement, setReplacement] = useState(finding.after);
  const valid = validReviewEdit(finding, replacement);
  return <div className="resume-suggestion">
    <p>{finding.advice}</p>
    <div className="resume-suggestion-pair">
      <div>
        <strong>Before</strong>
        <p>{finding.before || 'Empty field'}</p>
      </div>
      <label>
        <strong>After · Editable</strong>
        <textarea aria-label="Suggested wording" rows={4} value={replacement}
          onChange={event => setReplacement(event.target.value)} />
      </label>
    </div>
    <footer>
      <small>{replacement.length > finding.limit
        ? 'Shorten this to ' + finding.limit + ' characters.'
        : /\[[^\]]*\]/u.test(replacement)
          ? 'Replace the brackets with your own details.'
          : !valid ? 'Enter a different value within the field limits.' : 'Check the wording before applying.'}</small>
      <button type="button" disabled={!valid} onClick={() => onApply(finding, replacement)}>
        <Check size={14} aria-hidden="true"/> Apply edit
      </button>
    </footer>
  </div>;
}

export default function ResumeRecruiterReview({ findings, current, open, onToggle, onSelect, onApply }) {
  const count = findings.length;
  const position = findings.indexOf(current);
  const step = offset => onSelect(findings[(position + offset + count) % count]);
  return <section className="resume-recruiter" aria-label="Live recruiter review">
    <button className="resume-recruiter-toggle" type="button" aria-expanded={open} onClick={onToggle}>
      <ScanText size={17} aria-hidden="true" />Recruiter review
      <span>{count ? count + (count === 1 ? ' tip' : ' tips') : 'Live'}</span>
      <ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && <div className="resume-recruiter-content">
      {current ? <>
        <div className="resume-recruiter-steps">
          <strong>{current.label}</strong>
          {count > 1 && <>
            <button type="button" aria-label="Previous suggestion" onClick={() => step(-1)}><ChevronLeft size={14}/></button>
            <span>{position + 1} / {count}</span>
            <button type="button" aria-label="Next suggestion" onClick={() => step(1)}><ChevronRight size={14}/></button>
          </>}
        </div>
        <Suggestion key={JSON.stringify([current.key, current.before, current.after])} finding={current} onApply={onApply} />
      </> : <div className="resume-recruiter-done">
        <CheckCircle2 size={16} aria-hidden="true" />
        <span>{count ? 'No more tips for this section.' : 'No suggestions for the visible draft.'}</span>
        {count > 0 && <button type="button" onClick={() => onSelect(findings[0])}>Next tip <ChevronRight size={14}/></button>}
      </div>}
    </div>}
  </section>;
}
