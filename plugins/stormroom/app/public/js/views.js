import { $, answered, esc, gate, optionsOf, setMeta, state } from './core.js';
import { parseSlices, renderSlices, sectionOf, statusClass } from './board.js';
import { boardTitle, filled, fmtTokens, isOut, parseDecisions, parseRuns, parseTable, rich } from './overview.js';
import { copyText, openQuestions, openRef, slackText } from './drawer.js';
import { openViewer } from './viewer.js';
import { getMermaid, renderMermaid } from './mermaid.js';

export function renderQuestions(md) {
  const { open, total } = openQuestions(md);
  setMeta('questionsCount', total ? `${open.length} open` : '', open.length ? 'warn' : '');
  if (!open.length) { $('#questions').innerHTML = `<p class="muted">${total ? 'Every question is answered.' : 'No questions yet.'}</p>`; return; }
  const gateQs = new Map((gate()?.questions || []).map((q) => [q.id, q]));
  const groups = Object.entries(open.reduce((acc, q) => ((acc[q.owner || 'Unassigned'] ||= []).push(q), acc), {}))
    .sort(([a], [b]) => (a === 'me') - (b === 'me') || a.localeCompare(b));
  state.questionGroups = Object.fromEntries(groups.map(([owner, qs]) => [owner, qs.map((q) => ({
    id: q.id, text: q.question, context: gateQs.get(q.id)?.context, options: gateQs.get(q.id) ? optionsOf(gateQs.get(q.id)) : [], blocks: q.unblocks }))]));
  $('#questions').innerHTML = groups.map(([owner, qs]) => {
    qs.sort((a, b) => b.unblocks.length - a.unblocks.length || a.id.localeCompare(b.id, undefined, { numeric: true }));
    return `<div class="qgroup"><div class="qhead"><strong>${esc(owner)} · ${qs.length}</strong>
      <button data-copy-owner="${esc(owner)}">Copy for Slack / email</button></div>
      ${qs.map((q) => `<div class="qitem"><span class="ref ref-q">${esc(q.id)}</span> <span class="tag ${esc(q.kind)}">${esc(q.kind || '')}</span> ${rich(q.question)}
        <div class="qmeta">${q.unblocks.length ? `<span class="unblocks">unblocks ${q.unblocks.map((x) => `<span class="ref ref-s">${x}</span>`).join(' ')}</span> · ` : ''}${filled(q.blocks) ? `blocks ${rich(q.blocks)}` : ''}${q.status ? ` · ${esc(q.status)}` : ''}</div></div>`).join('')}</div>`;
  }).join('');
}
export function coverage(md) {
  const elements = parseTable(sectionOf(md, 'Elements')).filter((r) => !isOut(r));
  const events = elements.filter((r) => /^(domain )?event$/i.test(r.block || ''));
  const commands = elements.filter((r) => /^command$/i.test(r.block || ''));
  const aggregates = parseTable(sectionOf(md, 'Aggregates')).filter((r) => !isOut(r));
  const slices = parseSlices(md);
  const rules = slices.flatMap((x) => x.rules);
  const questions = parseTable(sectionOf(md, 'Open questions')).filter((r) => r.id);
  return [
    ['Events with a trigger', events.filter((r) => filled(r['trigger → outcome'])).length, events.length],
    ['Commands with an actor or policy', commands.filter((r) => /\b(ACT|POL)\d+/.test(r['trigger → outcome'] || '')).length, commands.length],
    ['Aggregates with an invariant', aggregates.filter((r) => filled(r.invariants) && !/^out\b/i.test(r.invariants)).length, aggregates.length],
    ['Rules with ✅ and ❌ examples', rules.filter((r) => r.examples.some((x) => x.mark === '✅') && r.examples.some((x) => x.mark === '❌')).length, rules.length],
    ['Slices ready or handed off', slices.filter((x) => ['ready', 'handed'].includes(statusClass(x.status))).length, slices.length],
    ['Questions answered', questions.filter((r) => /^ANSWERED/i.test(r.status || '')).length, questions.length],
  ].filter(([, , total]) => total > 0);
}

export function parseGlossary(md) {
  return md.replace(/<!--[\s\S]*?-->/g, '').split(/^## /m).slice(1).map((chunk) => {
    const [name, ...lines] = chunk.split('\n');
    const ctx = { name: name.trim(), about: '', terms: [] };
    let term = null;
    for (const line of lines) {
      const t = line.match(/^\*\*(.+?)\*\*:\s*(.*)$/);
      const f = line.match(/^_(Avoid|Code|Source)_:\s*(.*)$/);
      if (t) ctx.terms.push((term = { term: t[1], def: t[2] ? [t[2]] : [], avoid: '', code: '', source: '' }));
      else if (f && term) term[f[1].toLowerCase()] = f[2];
      else if (line.trim()) term ? term.def.push(line.trim()) : (ctx.about += `${ctx.about ? ' ' : ''}${line.trim()}`);
    }
    return ctx;
  }).filter((c) => c.terms.length);
}
export function renderGlossary() {
  const contexts = parseGlossary(state.data?.glossaryMd || '');
  const q = $('#glossarySearch').value.trim().toLowerCase();
  const n = contexts.reduce((a, c) => a + c.terms.length, 0);
  $('#glossaryCount').textContent = n ? String(n) : '';
  const html = contexts.map((c) => {
    const terms = c.terms.filter((t) => !q || `${t.term} ${t.def.join(' ')} ${t.avoid}`.toLowerCase().includes(q));
    if (!terms.length) return '';
    return `<h3>${esc(c.name)} <span class="muted small">${terms.length}</span></h3>${c.about ? `<p class="muted small">${rich(c.about)}</p>` : ''}
      ${terms.map((t) => `<div class="term"><div class="tname">${esc(t.term)}${t.source.includes(`(${state.slug})`) ? '<span class="here">this feature</span>' : ''}</div>
        <div>${rich(t.def.join(' '))}</div>
        ${t.avoid ? `<div class="small muted">Avoid: ${esc(t.avoid)}</div>` : ''}
        ${t.code ? `<details><summary>In code</summary><div class="small">${rich(t.code)}</div></details>` : ''}
        ${t.source ? `<div class="small muted">Source: ${rich(t.source)}</div>` : ''}</div>`).join('')}`;
  }).join('');
  $('#glossary').innerHTML = html || `<p class="muted">${n ? 'No term matches.' : 'No terms yet.'}</p>`;
}
export function renderLog(log) {
  const runs = parseRuns(log);
  const decisions = parseDecisions(log);
  const counted = runs.filter((r) => r.tokens !== null);
  const total = counted.reduce((a, r) => a + r.tokens, 0);
  $('#logCount').textContent = total ? `${fmtTokens(total)} tok` : `${runs.length} runs`;
  const byAgent = Object.entries(counted.reduce((acc, r) => ((acc[r.agent] = (acc[r.agent] || 0) + r.tokens), acc), {})).sort((a, b) => b[1] - a[1]);
  const q = ($('#decisionSearch')?.value || '').trim().toLowerCase();
  const shown = decisions.filter((d) => !q || `${d.id} ${d.step} ${d.text}`.toLowerCase().includes(q)).reverse();
  $('#log').innerHTML = `
    <h3 style="margin-top:0">Agent runs</h3>
    ${total ? `<div class="meters">${byAgent.map(([agent, n]) => `<div class="meter"><div class="mlabel"><span>${esc(agent)}</span><span>${fmtTokens(n)} · ${Math.round((100 * n) / total)}%</span></div>
      <div class="mbar"><div style="width:${(100 * n) / total}%"></div></div></div>`).join('')}</div>
      <p class="small muted">Agent tokens only; the orchestrating session's own tokens are not logged.${counted.length < runs.length ? ` ${runs.length - counted.length} older runs have no count.` : ''}</p>`
      : '<p class="small muted">Token counts appear for runs logged by plugin 0.3 and later.</p>'}
    <div class="tablewrap" style="margin-top:8px"><table class="runs"><thead><tr><th>Run</th><th>Agent / step</th><th class="num">Tokens</th><th>Result</th></tr></thead><tbody>
      ${runs.slice().reverse().map((r) => `<tr><td>${esc(r.id)}<div class="small muted">${esc(r.date)}</div></td><td>${esc(r.what)}</td>
        <td class="num">${r.tokens === null ? '–' : fmtTokens(r.tokens)}</td><td>${rich(r.text)}</td></tr>`).join('')}</tbody></table></div>
    <h3>Decisions · ${decisions.length}</h3>
    <div class="tools"><input type="search" id="decisionSearch" placeholder="Search decisions…" value="${esc(q)}"></div>
    ${shown.map((d) => `<div class="dec"><span class="ref ref-d">${d.id}</span> <span class="muted small">[${esc(d.step)}] ${esc(d.date)}</span> ${rich(d.text)}</div>`).join('') || '<p class="muted">No decision matches.</p>'}`;
  const input = $('#decisionSearch');
  input.addEventListener('input', () => {
    const pos = input.selectionStart;
    renderLog(log);
    const again = $('#decisionSearch');
    again.focus();
    again.setSelectionRange(pos, pos);
  });
}

export const sliceDeps = (s) => [...new Set((s.fields['depends on'] || '').replace(/\([^)]*\)/g, '').match(/\bS\d+\b/g) || [])];
export function sliceGraphCode(slices) {
  const ids = new Set(slices.map((x) => x.id));
  const label = (x) => {
    const t = x.title.replace(/\s*\(.*$/, '').replace(/["#\[\]{}<>|]/g, '');
    return `${x.id} · ${t.length > 46 ? `${t.slice(0, 45)}…` : t}`;
  };
  return ['flowchart LR',
    'classDef ready fill:#9be7b4,stroke:#1e8a4c,color:#000',
    'classDef notready fill:#ffd99a,stroke:#b7791f,color:#000',
    'classDef blocked fill:#ffb0b6,stroke:#b3262f,color:#000',
    'classDef handed fill:#b4ceff,stroke:#2f6fde,color:#000',
    'classDef other fill:#e2dfd8,stroke:#8a8780,color:#000',
    ...slices.map((x) => `  ${x.id}["${label(x)}"]:::${statusClass(x.status) || 'other'}`),
    ...slices.flatMap((x) => sliceDeps(x).filter((d) => ids.has(d) && d !== x.id).map((d) => `  ${d} --> ${x.id}`)),
  ].join('\n');
}
export let graphKey = null;
export async function renderSliceGraph(force = false) {
  const box = $('#sliceGraph');
  if (box.hidden) return;
  const slices = parseSlices(state.data?.board || '');
  const code = sliceGraphCode(slices);
  if (!force && code === graphKey) return;
  graphKey = code;
  if (!slices.length) { box.innerHTML = '<p class="muted">No slices yet.</p>'; return; }
  const mm = await getMermaid();
  try {
    if (!mm) throw new Error('offline');
    box.innerHTML = `<div class="diagram zoomable-graph"><button class="expand" style="border:0;cursor:pointer">⤢ Expand</button>${(await renderMermaid(`sg-${Date.now()}`, code)).svg}</div>`;
    box.querySelectorAll('g.node').forEach((node) => {
      const id = node.id.match(/flowchart-(S\d+)-/)?.[1];
      if (id) node.addEventListener('click', () => openRef(id));
    });
    box.querySelector('.expand').addEventListener('click', () => openViewer('Slice dependencies', box.querySelector('svg').outerHTML));
  } catch {
    box.innerHTML = `<pre>${esc(code)}</pre>`;
  }
}
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  $('#questions').addEventListener('click', (e) => {
    const owner = e.target.closest('button')?.dataset.copyOwner;
    if (owner) copyText(slackText(`${boardTitle()}: open questions for ${owner}`, state.questionGroups[owner]), e.target.closest('button'));
  });

  $('#glossarySearch').addEventListener('input', renderGlossary);

  $('#sliceStatuses').addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]')?.dataset.filter;
    if (!f) return;
    state.sliceFilter = state.sliceFilter === f ? null : f;
    renderSlices(state.data?.board || '');
  });
  $('#graphToggle').addEventListener('click', () => {
    const box = $('#sliceGraph');
    box.hidden = !box.hidden;
    $('#graphToggle').textContent = box.hidden ? 'Show dependency graph' : 'Hide dependency graph';
    renderSliceGraph(true);
  });

}
