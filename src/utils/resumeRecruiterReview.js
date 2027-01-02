// Live checks run on the draft in the browser, including for shared documents.
// Missing evidence stays in brackets until the author supplies the facts.
const actionVerbs = {
  building: 'Built', creating: 'Created', developing: 'Developed', designing: 'Designed',
  fixing: 'Fixed', leading: 'Led', managing: 'Managed', testing: 'Tested', improving: 'Improved',
  maintaining: 'Maintained', implementing: 'Implemented', organizing: 'Organized', writing: 'Wrote',
  analysing: 'Analysed', analyzing: 'Analyzed', delivering: 'Delivered', coordinating: 'Coordinated',
};

function leadWithAction(value) {
  const match = value.match(/^(?:(?:i )?was )?responsible for (\w+)\s+(.+)$/iu);
  const verb = match?.[1].toLowerCase();
  if (verb && Object.hasOwn(actionVerbs, verb)) return actionVerbs[verb] + ' ' + match[2];
  return '';
}

function hasOutcome(text) {
  return /\d+(?:\.\d+)?\s*(?:%|x\b|people|users?|hours?|days?|students?|teams?|projects?|clients?|reports?|customers?|minutes?|records?|requests?|seconds?|participants?|tests?)|\b(?:saved|reduced|increased|improved|enabled|cut|prevented|eliminated|allowed|resulting|won|helping)\b/iu.test(text);
}

export function reviewResume(draft, layout) {
  const findings = [];
  function suggest(section, target, label, advice, before, after, limit) {
    if (layout.hiddenSections.includes(section) || before === after) return;
    const editor = { personal: 'profile', summary: 'profile', certifications: 'skills', achievements: 'skills',
      languages: 'skills', tools: 'skills' }[section] || section;
    const key = [section, target.id, target.field, target.index].join('/');
    findings.push({ key, editor, section, ...target, label, advice, before, after, limit });
  }

  const headline = draft.personal.headline;
  const skills = draft.skills.map(skill => skill.trim()).filter(Boolean);
  const strengths = [...new Set(skills)].slice(0, 2).join(' and ');
  if (!headline.trim() || /^(?:student|fresher|graduate|intern|job seeker)$/iu.test(headline.trim())) {
    suggest('personal', {field:'headline'}, 'Professional headline',
      'Give a recruiter a specific role and area of focus.', headline,
      (headline.trim() || '[Target role]') + ' · ' + (strengths || '[Core skill]'), 140);
  }
  const summary = draft.summary.trim();
  if (!summary || summary.split(/\s+/u).length < 12) {
    const intro = summary || headline.trim() || '[Role or field]';
    suggest('summary', {}, 'Professional summary', 'Include one concrete example of how you used a relevant skill.',
      draft.summary, intro.replace(/[.!?]+$/u, '') + '. Used ' + (strengths || '[skill]') + ' to [action and result].', 1200);
  } else if (/^I am (?:an? )?/iu.test(summary)) {
    const opening = summary.replace(/^I am (?:an? )?/iu, '');
    suggest('summary', {}, 'Professional summary', 'Open with your professional identity to make the first line easier to scan.',
      draft.summary, opening.charAt(0).toUpperCase() + opening.slice(1), 1200);
  } else if (summary.split(/\s+/u).length > 80) {
    const first = summary.match(/^.{30,320}?[.!?](?=\s)/u)?.[0];
    suggest('summary', {}, 'Professional summary', 'Keep the strongest evidence in the opening two or three sentences.',
      draft.summary, (first || '[Role and strengths]') + ' [Most relevant achievement]', 1200);
  }

  for (const section of ['experience', 'projects']) {
    draft[section].forEach((item, index) => {
      const name = section === 'experience' ? item.role || item.organization : item.name;
      const lines = item.highlights;
      if (!name && !lines.some(line => line.trim())) return;
      const label = (section === 'experience' ? 'Experience' : 'Project') + ' · ' + (name || index + 1);
      const activeLine = lines.findIndex(line => leadWithAction(line.trim()));
      const weakLine = lines.findIndex(line => line.trim() && !hasOutcome(line));
      if (activeLine >= 0) {
        suggest(section, { id:item.id, index:activeLine }, label,
          'Start with the action you took. Check that the new phrasing reflects your contribution.',
          lines[activeLine], leadWithAction(lines[activeLine].trim()), 240);
      } else if (weakLine >= 0 && !lines.some(hasOutcome)) {
        const before = lines[weakLine];
        suggest(section, { id:item.id, index:weakLine }, label,
          'Show what changed for the people using your work. Add a measured result only if you can verify it.',
          before, before.trim().replace(/[.!?]+$/u,'') + ', [result or benefit].', 240);
      } else if (!lines.some(line => line.trim())) {
        suggest(section, { id:item.id, index:0 }, label,
          'Give one example of what you contributed and who benefited.',
          lines[0] || '', '[Action you took] using ' + (item.technologies?.trim() || '[method]') + ' to [outcome].', 240);
      }
    });
  }

  for (const section of ['skills','tools']) {
    const values = draft[section];
    const unique = [...new Map(values.map(item => [item.trim().toLowerCase(), item.trim()])).values()];
    if (!values.length && section === 'skills') {
      suggest('skills', {}, 'Skills', 'Lead with skills you can demonstrate in a project or interview.',
        '', '[Relevant skill], [Second skill], [Third skill]', 1500);
    } else if (unique.length < values.length) {
      suggest(section, {}, section === 'skills' ? 'Skills' : 'Tools', 'Remove repeated entries to save space.',
        values.join(', '), unique.join(', '), 1500);
    }
  }

  for (const [section, name, field, advice, after, limit] of [
    ['education','institution','endDate','Help recruiters understand your availability by adding a graduation date.','[Graduation year or expected date]',40],
    ['certifications','name','issuer','Identify the organization that issued this credential.','[Issuing organization]',140],
    ['languages','name','proficiency','Specify how comfortably you can use this language at work.','[Proficiency level]',80],
    ['achievements','title','description','Explain the selection process or the significance of the award.','[What you achieved] out of [scope or context].',500],
  ]) {
    for (const item of draft[section]) {
      if (item[name].trim() && !item[field].trim()) {
        suggest(section, { id:item.id, field }, item[name], advice, item[field], after, limit);
      }
    }
  }
  return findings;
}

export function validReviewEdit(finding, text) {
  if (!text.trim() || text.trim() === finding.before.trim() || text.length > finding.limit || /\[[^\]]*\]/u.test(text)) return false;
  if (['skills','tools'].includes(finding.section)) {
    const values = text.split(/[,\n]/u).map(value => value.trim()).filter(Boolean);
    return values.length > 0 && values.length <= 40 && values.every(value => value.length <= 80);
  }
  return true;
}

// Recheck the field value by stable item ID in case a collaborator edited or
// removed it while the suggestion was being refined.
export function applyReviewEdit(draft, finding, text) {
  if (!validReviewEdit(finding, text)) return draft;
  const {section, id, field, index, before} = finding;
  const next = text.trim();
  if (section === 'summary') return draft.summary === before ? {...draft, summary:next} : draft;
  if (section === 'personal') return draft.personal[field] === before
    ? {...draft, personal:{...draft.personal,[field]:next}} : draft;
  if (['skills','tools'].includes(section)) return draft[section].join(', ') === before
    ? {...draft, [section]:next.split(/[,\n]/u).map(value => value.trim()).filter(Boolean)} : draft;
  const item = draft[section].find(entry => entry.id === id);
  if (!item || (field ? item[field] : item.highlights[index] ?? '') !== before) return draft;
  const patch = {};
  if (field) patch[field] = next;
  else {
    patch.highlights = [...item.highlights];
    patch.highlights[index] = next;
  }
  return {...draft, [section]:draft[section].map(entry => entry === item ? {...item, ...patch} : entry)};
}
