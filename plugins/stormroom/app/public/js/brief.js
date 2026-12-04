import { esc } from './core.js';
import { cleanMd } from './diff.js';
import { listHtml } from './doc.js';
import { prose, rich } from './overview.js';
import { planModel, verifyCount } from './plan.js';

// Slice briefs read in review order: the story, the acceptance criteria, the changes and the risks;
// everything else folds under one line. All the text stays, so comment anchors keep matching.
export const countOf = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function briefFields(md) {
  const fields = [];
  let cur = null;
  for (const line of cleanMd(md).split('\n')) {
    const m = line.match(/^- \*\*(.+?):\*\*\s*(.*)$/);
    if (m) fields.push((cur = { label: m[1], key: m[1].toLowerCase(), value: m[2].trim(), lines: [] }));
    else if (cur && /^\s+[-*] /.test(line)) cur.lines.push(line);
    else if (line.trim()) fields.push((cur = { label: '', key: '', value: line.trim(), lines: [] }));
  }
  return fields;
}
export const briefStory = (id) => briefFields(planModel.briefs.find((x) => x.id === id)?.md || '').find((f) => f.key === 'user story')?.value || '';
function criteria(lines) {
  const rules = [];
  for (const raw of lines) {
    const t = raw.replace(/^\s+[-*] /, '').replace(/\*\*/g, '').trim();
    let m;
    if ((m = t.match(/^(R\d+\.E\d+):?\s*(✅|❌)?\s*(.*)$/)) && rules.length) rules.at(-1).examples.push({ id: m[1], mark: m[2] || '', text: m[3] });
    else if ((m = t.match(/^(R\d+):?\s*(.*)$/))) rules.push({ id: m[1], text: m[2], examples: [] });
  }
  return rules;
}
const GWT = /^(Given\s.+?),\s+(when\s.+?),\s+(then\s.+)$/i;
const kw = (h) => h.replace(/^(Given|when|then)\b/i, '<b>$1</b>');
const exampleHtml = (text) => {
  const m = text.match(GWT);
  return m ? `<span class="gwt"><span>${kw(rich(`${m[1]},`))}</span><span>${kw(rich(`${m[2]},`))}</span><span>${kw(rich(m[3]))}</span></span>` : rich(text);
};
// A rule's trailing citations, such as (AGG1.1, POL1), move under the statement.
const SRC = /\s*\(([^()]*(?:\b(?:EV|CMD|ACT|POL|RM|EXT|AGG|S|D|Q|F|TD|SP)\d+|PRD)[^()]*)\)\s*$/;
export function rulesHtml(rules) {
  return `<div class="rules">${rules.map((r) => {
    const src = r.text.match(SRC);
    const marks = r.examples.some((x) => x.mark);
    return `<div class="rule"><div><span class="ref ref-r">${esc(r.id)}</span> <span class="rtext">${rich(src ? r.text.slice(0, src.index) : r.text)}</span></div>
      ${src ? `<div class="src">${rich(src[1])}</div>` : ''}
      ${r.examples.length ? `<ul class="exs${marks ? '' : ' nomk'}">${r.examples.map((x) => `<li class="${x.mark === '❌' ? 'ko' : x.mark ? 'ok' : ''}">
        ${marks ? `<span class="mk" title="${x.mark === '❌' ? 'Counter-example' : 'Example'}">${x.mark === '❌' ? '✕' : '✓'}</span>` : ''}<span>${exampleHtml(x.text)}</span><span class="exid">${esc(x.id)}</span></li>`).join('')}</ul>` : ''}</div>`;
  }).join('')}</div>`;
}
function changesHtml(lines) {
  const items = lines.map((l) => l.replace(/^\s+[-*] /, '')).map((t) => {
    const m = t.match(/^(.+?) · (.+?):\s+(.*)$/) || t.match(/^(.+?) · ()(.+)$/);
    return m ? { repo: m[1], mod: m[2], text: m[3] } : { repo: '', mod: '', text: t };
  });
  const repos = [...new Set(items.map((x) => x.repo))];
  return `<ul class="changes">${repos.map((r) => `${r && repos.length > 1 ? `<li class="repo-h">${esc(r)}</li>` : ''}${items.filter((x) => x.repo === r)
    .map((x) => `<li>${x.mod ? `<strong>${rich(x.mod)}</strong> ` : ''}${rich(x.text)}</li>`).join('')}`).join('')}</ul>`;
}
export function briefHtml(md) {
  const fields = briefFields(md);
  const take = (...keys) => { const i = fields.findIndex((f) => keys.includes(f.key)); return i < 0 ? null : fields.splice(i, 1)[0]; };
  const meta = take('release');
  const story = take('user story');
  const ac = take('acceptance criteria');
  const changes = take('changes');
  const risks = take('risks and notes', 'risks', 'notes');
  const rules = ac ? criteria(ac.lines) : [];
  const examples = rules.reduce((n, r) => n + r.examples.length, 0);
  const repos = [...new Set((changes?.lines || []).map((l) => l.replace(/^\s+[-*] /, '').match(/^(.+?) · /)?.[1]).filter(Boolean))];
  const body = (f) => `${f.value ? prose(f.value) : ''}${f.lines.length ? listHtml(f.lines) : ''}`;
  const verify = fields.reduce((n, f) => n + verifyCount(`${f.value} ${f.lines.join(' ')}`), 0);
  return `${meta ? `<div class="sfacts">${`${meta.label}: ${meta.value}`.replace(/\*\*/g, '').split(' · ').map((x) => { const i = x.indexOf(':'); return `<span>${esc(x.slice(0, i))} <strong>${rich(x.slice(i + 1).trim())}</strong></span>`; }).join('')}</div>` : ''}
    ${story ? `<div class="bsec story"><h5>User story</h5><p class="lead">${rich(story.value)}</p></div>` : ''}
    ${ac ? `<div class="bsec ac"><h5>Acceptance criteria <span class="muted">· ${countOf(rules.length, 'rule')} · ${countOf(examples, 'example')}</span></h5>${ac.value ? prose(ac.value) : ''}${rulesHtml(rules)}</div>` : ''}
    ${changes ? `<div class="bsec bchanges"><h5>Changes${repos.length === 1 ? ` <span class="muted">· ${esc(repos[0])}</span>` : ''}</h5>${changes.value ? prose(changes.value) : ''}${changesHtml(changes.lines)}</div>` : ''}
    ${risks ? `<div class="callout"><strong>${esc(risks.label)}:</strong> ${rich(risks.value)}${risks.lines.length ? listHtml(risks.lines) : ''}</div>` : ''}
    ${fields.length ? `<details class="more bsec"><summary>${esc(fields.map((f) => f.label || 'Notes').join(' · '))}${verify ? ` <mark class="verify">${verify} to verify</mark>` : ''}</summary>
      <dl class="moregrid">${fields.map((f) => `<dt>${esc(f.label)}</dt><dd>${f.key === 'terms' && !f.lines.length
        ? `<div class="chips">${f.value.replace(/\.$/, '').split(/,\s*/).map((t) => `<span class="chip small">${rich(t)}</span>`).join('')}</div>` : body(f)}</dd>`).join('')}</dl></details>` : ''}`;
}
