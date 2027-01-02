import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeResumeDraft, normalizeResumeLayout } from './resumeBuilder.js';
import { reviewResume, applyReviewEdit, validReviewEdit } from './resumeRecruiterReview.js';

const layout = normalizeResumeLayout();
const draft = normalizeResumeDraft({
  personal: {headline:'Student'}, skills:['SQL','React','SQL'],
  projects:[{id:'todo',name:'Planner',highlights:['Responsible for designing the interface', 'Improved latency by 20%']}],
  experience:[{role:'Teaching assistant',highlights:['Demonstrated sorting algorithms.']}],
  education:[{institution:'College'}],
});
const findings = reviewResume(draft,layout);

test('live review uses current wording, preserves the rest of the draft and updates after applying', () => {
  const advice = findings.find(item => item.section === 'projects');
  assert.equal(advice.before, 'Responsible for designing the interface');
  assert.equal(advice.after, 'Designed the interface');
  const edited = applyReviewEdit(draft, advice, advice.after);
  assert.deepEqual(edited.projects[0].highlights, ['Designed the interface', 'Improved latency by 20%']);
  assert.equal(edited.experience, draft.experience);
  assert.equal(reviewResume(edited,layout).some(item => item.section === 'projects'), false);
  assert.equal(applyReviewEdit(edited, advice, 'Overwrite new content'), edited);
  assert.equal(draft.projects[0].highlights[0], advice.before);
});

test('review prompts cannot insert invented data or unfilled placeholders', () => {
  for (const section of ['summary','experience','education']) {
    const advice = findings.find(item => item.section === section);
    assert.equal(validReviewEdit(advice, advice.after), false);
    assert.equal(applyReviewEdit(draft,advice,advice.after),draft);
    assert.equal(validReviewEdit(advice, 'x'.repeat(advice.limit + 1)), false);
  }
  const education = findings.find(item => item.section === 'education');
  assert.equal(applyReviewEdit(draft,education,'Expected 2028').education[0].endDate,'Expected 2028');
});

test('checks only visible sections, deduplicates skills, and keeps profile text local', () => {
  const visible = reviewResume(draft, normalizeResumeLayout({hiddenSections:['experience','projects']}));
  assert.ok(!visible.some(item => ['experience','projects'].includes(item.section)));
  const skills = visible.find(item => item.section === 'skills');
  assert.deepEqual(applyReviewEdit(draft,skills,skills.after).skills,['SQL','React']);
  const headline = visible.find(item => item.section === 'personal');
  assert.equal(applyReviewEdit(draft,headline,headline.after).personal.headline,'Student · SQL and React');
});
