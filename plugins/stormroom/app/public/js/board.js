import { $, esc, state } from './core.js';
import { planTracking, trackerLink } from './doc.js';
import { rich } from './overview.js';

export function sectionOf(md, title) {
  const start = md.search(new RegExp(`^## ${title}\\b`, 'm'));
  if (start < 0) return '';
  const rest = md.slice(start).split('\n').slice(1).join('\n');
  const end = rest.search(/^## /m);
  return (end < 0 ? rest : rest.slice(0, end)).replace(/<!--[\s\S]*?-->/g, '');
}

export const SLICE_FIELDS = ['path', 'repos', 'client', 'depends on', 'status'];
export function parseSlices(md) {
  return sectionOf(md, 'Slices').split(/^### /m).slice(1).map((chunk) => {
    const [head, ...lines] = chunk.split('\n');
    const m = head.match(/^(S\d+)\s*[:·–-]\s*(.*)$/);
    const slice = { id: m?.[1], title: m?.[2] || head, fields: {}, rules: [], handoff: '' };
    for (const line of lines) {
      let r;
      if ((r = line.match(/^- (R\d+)\s*:\s*(.*)$/))) slice.rules.push({ id: r[1], text: r[2], examples: [] });
      else if ((r = line.match(/^\s+- (R\d+\.E\d+)\s*(✅|❌)?\s*(.*)$/)) && slice.rules.length) {
        slice.rules.at(-1).examples.push({ id: r[1], mark: r[2] || '', text: r[3] });
      } else if ((r = line.match(/^- Hand-off\s*:\s*(.*)$/i))) slice.handoff = r[1];
      else if (line.startsWith('- ')) {
        let key = null;
        for (const part of line.slice(2).split(' · ')) {
          const i = part.indexOf(':');
          const k = i > 0 ? part.slice(0, i).trim().toLowerCase() : '';
          if (SLICE_FIELDS.includes(k)) { key = k; slice.fields[k] = part.slice(i + 1).trim(); }
          else if (key) slice.fields[key] += ` · ${part}`;
        }
      }
    }
    const status = (slice.fields.status || 'UNKNOWN').trim();
    const sm = status.match(/^(NOT READY|READY|BLOCKED|HANDED OFF|SEEDED|SPECS CHECKED|SPECS GAPS|DRAFT|DONE)\b\s*(.*)$/i);
    slice.status = (sm?.[1] || status.split(/[\s(]/)[0] || 'UNKNOWN').toUpperCase();
    slice.reason = (sm ? sm[2] : status.slice(slice.status.length)).trim().replace(/^\((.*)\)$/s, '$1').replace(/^[·,;:–-]\s*/, '');
    return slice;
  }).filter((s) => s.id);
}

export function statusClass(status) {
  if (status.startsWith('READY')) return 'ready';
  if (status.startsWith('NOT READY')) return 'notready';
  if (status.startsWith('BLOCKED')) return 'blocked';
  if (/HANDED|SPECS|SEEDED/.test(status)) return 'handed';
  return '';
}

export function renderSlices(md) {
  const slices = parseSlices(md);
  const tracking = planTracking(state.data?.plan);
  const open = new Set([...document.querySelectorAll('.slice[open]')].map((d) => d.dataset.id));
  const counts = slices.reduce((acc, s) => ((acc[s.status] = (acc[s.status] || 0) + 1), acc), {});
  $('#sliceCount').textContent = slices.length ? `${slices.length}` : 'none yet';
  $('#sliceStatuses').innerHTML = Object.entries(counts)
    .map(([status, n]) => `<span class="status ${statusClass(status)}">${esc(status)} ${n}</span>`).join('');
  $('#slices').innerHTML = slices.map((s) => {
    const repos = (s.fields.repos || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const depends = (s.fields['depends on'] || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const meta = [repos, `${s.rules.length} rule${s.rules.length === 1 ? '' : 's'}`,
      depends && !/^none\b/i.test(depends) ? `after ${depends}` : '', s.reason.length > 90 ? `${s.reason.slice(0, 88)}…` : s.reason].filter(Boolean).join(' · ');
    const track = tracking.get(s.id) || {};
    const keys = `${(track.items || []).map((i) => ` ${trackerLink(i)}`).join('')}${track.openspec ? ` <span class="muted small">OpenSpec: ${esc(track.openspec)}</span>` : ''}`;
    return `<details class="slice" data-id="${esc(s.id)}" ${open.has(s.id) ? 'open' : ''}>
      <summary><span class="sid">${esc(s.id)}</span><span class="status ${statusClass(s.status)}">${esc(s.status)}</span>
        <span class="stitle">${rich(s.title)}${keys}</span><span class="smeta">${rich(meta)}</span></summary>
      <div class="sbody">
        ${s.reason ? `<p><strong>Status:</strong> ${esc(s.status)} · ${rich(s.reason)}</p>` : ''}
        ${['path', 'repos', 'client'].filter((k) => s.fields[k]).map((k) => `<p><strong>${k[0].toUpperCase() + k.slice(1)}:</strong> ${rich(s.fields[k])}</p>`).join('')}
        <ol>${s.rules.map((r) => `<li><strong>${esc(r.id)}</strong> ${rich(r.text)}
          <ul>${r.examples.map((e) => `<li>${e.mark} <strong>${esc(e.id)}</strong> ${rich(e.text)}</li>`).join('')}</ul></li>`).join('')}</ol>
        ${s.handoff ? `<p class="hint">Hand-off: ${rich(s.handoff)}</p>` : ''}
      </div></details>`;
  }).join('');
}

export function timelineDiagrams(md) {
  const timeline = sectionOf(md, 'Timeline') || md;
  const out = [];
  timeline.split(/^### /m).forEach((part, i) => {
    const title = i === 0 ? '' : part.split('\n')[0].trim();
    for (const m of part.matchAll(/```mermaid\n([\s\S]*?)```/g)) out.push({ title, code: m[1] });
  });
  return out;
}
