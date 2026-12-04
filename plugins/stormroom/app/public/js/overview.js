import { $, esc, state } from './core.js';
import { sectionOf } from './board.js';
import { inlineMd } from './markdown.js';
import { coverage } from './views.js';

export const REF = /\b(EV|CMD|ACT|POL|RM|EXT|AGG|S|D|Q|F|R)(\d+)(\.E\d+)?\b/g;


export const NOTE_RE = /^\*\*(Risks and notes|Notes?):\*\*\s*([\s\S]*)$/i;
export const rich = (text) => state.plainMode ? inlineMd(text) : inlineMd(text).replace(REF, (m, kind) => `<span class="ref ref-${kind.toLowerCase()}">${m}</span>`)
  .replace(/\(to verify\)/gi, '<mark class="verify">to verify</mark>');
export const sentences = (text) => text.split(/(?<=[.;])\s+(?=[A-Z(])/).map((x) => x.trim()).filter(Boolean);
export const list = (items) => `<ul>${items.map((x) => `<li>${rich(x)}</li>`).join('')}</ul>`;
export const prose = (text) => (text.length > 150 && sentences(text).length > 1 ? list(sentences(text)) : `<p>${rich(text)}</p>`);

export function bullets(body) {
  const items = [];
  const notes = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^- \*\*(.+?):\*\*\s*(.*)$/);
    const sub = line.match(/^\s+[-*] (.*)$/);
    if (m) items.push({ label: m[1], key: m[1].toLowerCase(), value: m[2].trim(), sub: [] });
    else if (sub && items.length) items.at(-1).sub.push(sub[1].trim());
    else if (line.trim() && !/^\s*\|/.test(line)) notes.push(line.trim());
  }
  return { items, notes };
}

const itemHtml = ({ value, sub }) => `${value ? prose(value) : ''}${sub?.length ? list(sub) : ''}`;
export function factValue({ key, value, sub }) {
  if (key === 'prd') {
    const url = value.match(/https?:\/\/[^\s,)]+/)?.[0];
    const path = value.split(' (')[0];
    const name = path.split('/').pop().replace(/\.md$/i, '');
    const rest = value.slice(path.length).replace(/^\s*\(|\)\s*$/g, '').replace(url || '\u0000', '').replace(/^export of\s*,?\s*/i, '').replace(/^,\s*/, '');
    return `<strong>${esc(name)}</strong>${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">source ↗</a>` : ''}${rest ? ` <span class="muted">· ${esc(rest)}</span>` : ''}`;
  }
  if (key === 'repos') {
    return value.split(' · ').map((r) => {
      const name = r.split(' (')[0].trim();
      const detail = r.slice(name.length).trim().replace(/^\(|\)$/g, '');
      return `<div class="repo"><strong>${esc(name)}</strong> ${detail ? `<span class="muted">${rich(detail)}</span>` : ''}</div>`;
    }).join('');
  }
  if (key === 'pending decisions') return /^none$/i.test(value) ? '<span class="muted">none</span>' : `<span class="pending">${esc(value)}</span>`;
  if (key === 'gaps' && /^none\b/i.test(value)) return `<span class="good">none</span>${value.length > 4 ? ` <span class="muted">${rich(value.slice(4).trim().replace(/^\(|\)$/g, ''))}</span>` : ''}`;
  return itemHtml({ value, sub });
}

export function summaryCard({ label, key, value, sub }) {
  const body = value.includes(' → ')
    ? `<ol class="flow">${value.split(' → ').map((x) => `<li>${rich(x)}</li>`).join('')}</ol>`
    : itemHtml({ value, sub });
  return `<div class="ocard ${key === 'domain' || key === 'risks' ? 'wide' : ''}"><h4>${esc(label)}</h4>${body}</div>`;
}

export function scopeHtml({ items, notes }) {
  const get = (k) => items.find((i) => i.key === k);
  const used = new Set(['starts at', 'ends at', 'pivotal events', 'out of scope']);
  const event = (label, item) => item ? `<div class="sticky"><small>${label}</small>${rich(item.value)}</div>` : '';
  let html = '';
  if (get('starts at') || get('ends at')) html += `<div class="ends">${event('Starts at', get('starts at'))}<span class="arrow">→</span>${event('Ends at', get('ends at'))}</div>`;
  if (get('pivotal events')) html += `<div class="ocard" style="margin-top:10px"><h4>Pivotal events</h4><div class="pivots">${get('pivotal events').value.split(' · ').map((x) => `<span class="pivot">${rich(x)}</span>`).join('')}</div></div>`;
  for (const item of items.filter((i) => !used.has(i.key))) html += `<div class="ocard" style="margin-top:10px"><h4>${esc(item.label)}</h4>${itemHtml(item)}</div>`;
  const oosItem = get('out of scope');
  const oos = (oosItem?.sub.length ? oosItem.sub : oosItem?.value.split(' · ') || []).filter(Boolean);
  if (oos.length) {
    const li = (x) => `<li>${rich(x)}</li>`;
    html += `<div class="ocard" style="margin-top:10px"><h4>Out of scope · ${oos.length}</h4><ul class="oos">${oos.slice(0, 8).map(li).join('')}</ul>
      ${oos.length > 8 ? `<details class="more"><summary>Show ${oos.length - 8} more</summary><ul class="oos">${oos.slice(8).map(li).join('')}</ul></details>` : ''}</div>`;
  }
  if (notes.length) html += `<details class="note"${state.notesOpen ? ' open' : ''}><summary>Notes</summary><div class="notes">${notes.map((n) => `<p>${rich(n)}</p>`).join('')}</div></details>`;
  return html;
}

export function renderOverview(md) {
  const status = sectionOf(md, 'Status');
  const steps = [...status.matchAll(/^\|\s*(\d+)\s+([^|]+?)\s*\|\s*([A-Z ]+?)\s*\|/gm)].map((m) => ({ n: m[1], name: m[2], state: m[3] }));
  const done = steps.filter((x) => x.state === 'DONE').length;
  $('#overviewCount').textContent = steps.length ? `${done}/${steps.length}` : '';
  $('#navSteps').innerHTML = steps.map((x) => `<span class="${x.state === 'DONE' ? 'done' : x.state.startsWith('AWAITING') ? 'waiting' : ''}" title="${esc(x.name)}: ${esc(x.state)}"></span>`).join('');
  const facts = bullets(status);
  const summary = bullets(sectionOf(md, 'Summary'));
  const scope = bullets(sectionOf(md, 'Scope'));
  const summaryNotes = summary.notes.filter((n) => !n.startsWith('<!--'));
  let html = '';
  if (steps.length) {
    html += `<h3>Progress</h3><div class="stepper">${steps.map((x) => `<div class="step ${x.state === 'DONE' ? 'done' : x.state.startsWith('AWAITING') ? 'waiting' : ''}">
      <span class="num">${x.state === 'DONE' ? '✓' : esc(x.n)}</span><span><div class="label">${esc(x.name)}</div><div class="state">${esc(x.state.toLowerCase())}</div></span></div>`).join('')}</div>`;
  }
  const meters = coverage(md);
  if (meters.length) {
    html += `<h3>Coverage</h3><div class="meters">${meters.map(([label, n, total]) => {
      const pct = Math.round((100 * n) / total);
      return `<div class="meter ${pct >= 90 ? '' : pct >= 60 ? 'mid' : 'low'}"><div class="mlabel"><span>${label}</span><span>${n}/${total} · ${pct}%</span></div>
        <div class="mbar"><div style="width:${pct}%"></div></div></div>`;
    }).join('')}</div>`;
  }
  if (facts.items.length) html += `<dl class="facts">${facts.items.map((f) => `<dt>${esc(f.label)}</dt><dd>${factValue(f)}</dd>`).join('')}</dl>`;
  if (summary.items.length || summaryNotes.length) {
    html += `<h3>Summary</h3>${summary.items.length ? `<div class="cards">${summary.items.map(summaryCard).join('')}</div>` : ''}
      ${summaryNotes.length ? `<ul class="summary-list">${summaryNotes.map((n) => `<li>${rich(n.replace(/^[-*] /, ''))}</li>`).join('')}</ul>` : ''}`;
  }
  if (scope.items.length || scope.notes.length) html += `<h3>Scope</h3>${scopeHtml(scope)}`;
  $('#overview').innerHTML = html || '<p class="hint">Nothing yet.</p>';
}

export function parseTable(body) {
  const rows = body.split('\n').filter((l) => /^\s*\|/.test(l));
  if (rows.length < 2) return [];
  const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const head = cells(rows[0]).map((h) => h.toLowerCase());
  return rows.slice(1).filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r))
    .map((r) => Object.fromEntries(cells(r).map((c, i) => [head[i] ?? String(i), c])));
}
export const isOut = (row) => Object.values(row).some((v) => /\*\*Out\b/.test(v));
export const filled = (v) => !!v && v !== '-' && !/^none\b/i.test(v);
export const boardTitle = () => (state.data?.board.match(/^# (.+)$/m)?.[1] || state.slug).trim();

export function parseDecisions(log) {
  return [...log.matchAll(/^- (\d{4}-\d{2}-\d{2}) (D\d+) \[([^\]]*)\] (.*)$/gm)].map((m) => ({ date: m[1], id: m[2], step: m[3], text: m[4] }));
}
export function parseRuns(log) {
  return [...log.matchAll(/^- (\d{4}-\d{2}-\d{2}) (R\d+) ([^:]+?)(?: · ([\d.]+)(k)? tok)?: (.*)$/gm)].map((m) => ({
    date: m[1], id: m[2], what: m[3].trim(), agent: m[3].trim().split('/')[0],
    tokens: m[4] ? Math.round(Number(m[4]) * (m[5] ? 1000 : 1)) : null, text: m[6] }));
}
export const fmtTokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));

export const KINDS = { EV: 'Event', CMD: 'Command', ACT: 'Actor', POL: 'Policy', RM: 'Read model', EXT: 'External system',
  AGG: 'Aggregate', Q: 'Question', D: 'Decision', S: 'Slice', R: 'Rule', F: 'Finding' };
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  try { state.notesOpen = localStorage.getItem('es:state.notesOpen') === '1'; } catch {}
}
