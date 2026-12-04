import { $, esc, state } from './core.js';
import { parseSlices, sectionOf } from './board.js';
import { docSection } from './doc.js';
import { scheduleFit } from './layout.js';
import { KINDS, filled, parseDecisions, parseTable, prose, rich } from './overview.js';
import { COMMENTS, renderCommentsPanel } from './comments.js';
import { briefHtml, rulesHtml } from './brief.js';

export function buildIndex(md, log) {
  const idx = new Map();
  const add = (id, entry) => { if (id && /^[A-Z]+\d+$/.test(id) && !idx.has(id)) idx.set(id, { id, ...entry }); };
  for (const r of parseTable(sectionOf(md, 'Elements'))) add(r.id, { title: r.name, fields: [['Block', r.block], ['Trigger → outcome', r['trigger → outcome']], ['Client', r.client], ['Source', r.source]] });
  for (const r of parseTable(sectionOf(md, 'Aggregates'))) add(r.id, { title: r.aggregate, fields: [['Invariants', r.invariants], ['Commands', r.commands], ['Events', r.events], ['Context', r.context], ['Source', r.source]] });
  for (const r of parseTable(sectionOf(md, 'Open questions'))) add(r.id, { title: r.question, fields: [['Status', r.status], ['Owner', r.owner], ['Kind', r.kind], ['Blocks', r.blocks]] });
  for (const r of parseTable(sectionOf(md, 'Challenger findings'))) add(r['#'], { title: r.finding, fields: [['Severity', r.severity], ['Decision', r.decision]] });
  for (const s of parseSlices(md)) {
    add(s.id, { title: s.title, fields: [['Status', s.fields.status], ['Path', s.fields.path], ['Repos', s.fields.repos], ['Client', s.fields.client], ['Depends on', s.fields['depends on']], ['Hand-off', s.handoff]], rules: s.rules });
    for (const r of s.rules) add(r.id, { title: r.text, fields: [['Slice', `${s.id} ${s.title}`]], examples: r.examples });
  }
  for (const d of parseDecisions(log)) add(d.id, { title: d.text, fields: [['Step', d.step], ['Date', d.date]] });
  return idx;
}

export const drawer = { stack: [] };
export function openRef(id, push = true) {
  const e = state.refs?.get(id);
  if (push && drawer.stack.at(-1) !== id) drawer.stack.push(id);
  if (id === COMMENTS) {
    $('#dback').style.visibility = drawer.stack.length > 1 ? 'visible' : 'hidden';
    renderCommentsPanel();
    $('#drawer').classList.add('on');
    return;
  }
  const kind = KINDS[id.match(/^[A-Z]+/)[0]] || '';
  $('#dtitle').innerHTML = `<span class="ref ref-${id.match(/^[A-Z]+/)[0].toLowerCase()}">${esc(id)}</span> ${esc(kind)}`;
  $('#dback').style.visibility = drawer.stack.length > 1 ? 'visible' : 'hidden';
  if (!e) {
    $('#dbody').innerHTML = '<p class="muted">Not found on this board.</p>';
  } else {
    const word = new RegExp(`\\b${id}\\b`);
    const backrefs = [...state.refs.values()].filter((x) => x.id !== id && word.test(JSON.stringify(x))).map((x) => x.id);
    $('#dbody').innerHTML = `<h3>${rich(e.title || '')}</h3>
      ${/^S\d+$/.test(id) ? sliceRefHtml(id, e) : `<dl class="facts">${e.fields.filter(([, v]) => filled(v) || v === 'none').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${prose(v)}</dd>`).join('')}</dl>
      ${e.rules?.length ? `<h4>Rules</h4><ol class="flow">${e.rules.map((r) => `<li><span class="ref ref-r">${r.id}</span> ${rich(r.text)}</li>`).join('')}</ol>` : ''}`}
      ${e.examples?.length ? `<h4>Examples</h4><ul>${e.examples.map((x) => `<li>${x.mark} <strong>${esc(x.id)}</strong> ${rich(x.text)}</li>`).join('')}</ul>` : ''}
      ${backrefs.length ? `<h4>Referenced by · ${backrefs.length}</h4><div class="backrefs">${backrefs.map((b) => `<span class="ref ref-${b.match(/^[A-Z]+/)[0].toLowerCase()}" title="${esc(state.refs.get(b)?.title || '')}">${b}</span>`).join('')}</div>` : ''}`;
  }
  $('#drawer').classList.add('on');
  $('#dbody').scrollTop = 0;
  scheduleFit();
}
function sliceRefHtml(id, e) {
  const f = Object.fromEntries(e.fields);
  const brief = docSection(state.data?.plan || '', id, false);
  const facts = brief ? [['Status', f.Status]] : [['Status', f.Status], ['Repos', f.Repos], ['Client', f.Client], ['After', f['Depends on']]];
  return `<div class="sfacts">${facts.filter(([, v]) => filled(v)).map(([k, v]) => `<span>${k} <strong>${rich(v)}</strong></span>`).join('')}</div>
    ${brief ? `<div class="doc">${briefHtml(brief)}</div>` : e.rules?.length ? rulesHtml(e.rules) : ''}
    ${filled(f.Path) ? `<details class="more bsec"><summary>Event path · ${f.Path.split('→').length} steps</summary><div class="flowline">${rich(f.Path)}</div></details>` : ''}
    ${filled(f['Hand-off']) ? `<p class="hint">Hand-off: ${rich(f['Hand-off'])}</p>` : ''}`;
}
export function closeRef() {
  $('#drawer').classList.remove('on');
  drawer.stack = [];
}
export async function copyText(text, button = document.activeElement) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  if (button?.tagName === 'BUTTON') {
    const label = button.textContent;
    button.textContent = 'Copied ✓';
    setTimeout(() => (button.textContent = label), 1500);
  }
}
export function slackText(title, items) {
  const clean = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '*$1*');
  const lines = [`*${clean(title)}*`, ''];
  items.forEach((q, i) => {
    lines.push(`${i + 1}. *${q.id}* ${clean(q.text)}`);
    if (q.context) lines.push(`   _Context:_ ${clean(q.context)}`);
    if (q.options?.length) lines.push(`   _Options:_ ${q.options.map(clean).join(' / ')}`);
    if (q.blocks?.length) lines.push(`   _Blocks:_ ${q.blocks.join(', ')}`);
  });
  return lines.join('\n');
}

export function openQuestions(md) {
  const rows = parseTable(sectionOf(md, 'Open questions'));
  const slices = parseSlices(md);
  const open = rows.filter((r) => r.id && !/^(ANSWERED|DEFERRED|CLOSED)/i.test(r.status || '')).map((r) => {
    const ids = new Set(r.blocks?.match(/\bS\d+\b/g) || []);
    const word = new RegExp(`\\b${r.id}\\b`);
    for (const s of slices) if (word.test(`${s.fields.status || ''} ${s.reason || ''}`)) ids.add(s.id);
    return { ...r, unblocks: [...ids] };
  });
  return { open, total: rows.filter((r) => r.id).length };
}
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#dclose').addEventListener('click', closeRef);
  $('#dback').addEventListener('click', () => { drawer.stack.pop(); if (drawer.stack.length) openRef(drawer.stack.at(-1), false); });
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.ref');
    if (!chip || e.target.closest('#viewer')) return;
    e.preventDefault();
    e.stopPropagation();
    openRef(chip.textContent.trim());
  }, true);

}
