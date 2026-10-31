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
  const box = $('#timeline');
  box.innerHTML = '';
  if (!blocks.length) return;
  await getMermaid();
  for (const [i, { title, code }] of blocks.entries()) {
    const div = document.createElement('div');
    div.className = 'diagram';
    const heading = title ? `<h3>${esc(title)}</h3>` : '';
    try {
      div.innerHTML = heading + (await renderMermaid(`mm-${Date.now()}-${i}`, code)).svg + '<span class="expand">⤢ Expand</span>';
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
