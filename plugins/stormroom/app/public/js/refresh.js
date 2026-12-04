import { $, api, esc, parseHash, showView, state } from './core.js';
import { loadFeatures, select } from './gate.js';
import { renderSlices, timelineDiagrams } from './board.js';
import { renderPlan } from './plan.js';
import { renderOverview } from './overview.js';
import { renderGlossary, renderLog, renderQuestions, renderSliceGraph } from './views.js';
import { view } from './viewer.js';
import { diagramError, getMermaid, renderMermaid } from './mermaid.js';

export let lastKey = null;
export let lastBoard = null;
const LEGEND = { event: 'Event', command: 'Command', actor: 'Actor', policy: 'Policy', readmodel: 'Read model', external: 'External system', aggregate: 'Aggregate', hotspot: 'Hot spot' };
function legendHtml(blocks) {
  const seen = new Map();
  for (const { code } of blocks) {
    for (const m of code.matchAll(/classDef (\w+) fill:(#[0-9a-f]{3,8}),stroke:(#[0-9a-f]{3,8})/gi)) if (!seen.has(m[1])) seen.set(m[1], m);
  }
  return [...seen.values()].map(([, name, fill, stroke]) => `<span><i style="background:${fill};border-color:${stroke}"></i>${esc(LEGEND[name.toLowerCase()] || name)}</span>`).join('');
}
export async function renderBoard() {
  const d = state.data;
  if (!d) return;
  const key = `${d.board}\u0000${d.log}\u0000${d.glossaryMd}\u0000${d.plan}`;
  if (key === lastKey) return;
  lastKey = key;
  const md = d.board || '';
  renderOverview(md);
  renderPlan();
  renderQuestions(md);
  renderSlices(md);
  renderGlossary();
  renderLog(d.log || '');
  renderSliceGraph();
  if (md === lastBoard) return;
  lastBoard = md;
  const blocks = timelineDiagrams(md);
  $('#boardCount').textContent = blocks.length ? String(blocks.length) : '';
  $('#legend').innerHTML = legendHtml(blocks);
  const box = $('#timeline');
  box.innerHTML = '';
  if (!blocks.length) return;
  await getMermaid();
  for (const [i, { title, code }] of blocks.entries()) {
    const div = document.createElement('div');
    div.className = 'diagram';
    const heading = title ? `<h3>${esc(title)}</h3>` : '';
    try {
      div.innerHTML = `${heading}<div class="dscroll">${(await renderMermaid(`mm-${Date.now()}-${i}`, code)).svg}</div><span class="expand">⤢ Expand</span>`;
      // Long segments scroll sideways instead of shrinking below a readable size.
      const svg = div.querySelector('svg');
      const natural = svg?.viewBox?.baseVal?.width;
      if (natural) svg.style.minWidth = `${Math.round(natural * 0.6)}px`;
      div.classList.add('zoomable');
      div.dataset.title = title;
    } catch (err) {
      div.innerHTML = heading + diagramError(err, code);
    }
    box.append(div);
  }
}

export let refreshTimer;
// Listeners and timers, started by main.js once every module is loaded.
export function init() {
  new EventSource('/api/events').onmessage = (e) => {
    const { files } = JSON.parse(e.data);
    if (!state.slug || !files.some((f) => f.startsWith(`${state.slug}/`) || f === 'glossary.md')) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      await select(state.slug);
      loadFeatures().then(() => ($('#feature').value = state.slug));
    }, 150);
  };

  addEventListener('hashchange', () => {
    const { slug, view } = parseHash();
    if (slug && slug !== state.slug) select(slug);
    if (view && view !== state.view) showView(view, false);
  });
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('.navi');
    if (b) showView(b.dataset.view);
  });

}
